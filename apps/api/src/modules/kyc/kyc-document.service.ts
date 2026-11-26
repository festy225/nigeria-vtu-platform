import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { AuditService } from '../audit/audit.service';
import type { KycDocumentType } from './kyc.dto';

interface KycDocumentRow {
  id: string;
  verification_id: string;
  document_type: KycDocumentType;
  original_filename: string;
  storage_key: string;
  mime_type: string;
  size_bytes: string;
  verification_status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  reviewer_note: string | null;
  reviewed_at: Date | null;
  uploaded_at: Date;
}

export interface KycDocumentResponseRow {
  id: string;
  document_type: KycDocumentType;
  original_filename: string;
  mime_type: string;
  size_bytes: string;
  verification_status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
  reviewer_note: string | null;
  reviewed_at: Date | null;
  uploaded_at: Date;
}

interface KycSellerRow {
  verification_id: string;
  seller_id: string;
  status: string;
  business_registration_status: string | null;
}

@Injectable()
export class KycDocumentService {
  private readonly maxFileSize = 10 * 1024 * 1024;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  private storageRoot(): string {
    return resolve(
      this.config.get<string>('KYC_DOCUMENT_STORAGE_ROOT') ||
        'storage/private-kyc-documents',
    );
  }

  private detectType(buffer: Buffer): { mime: string; extension: string } | null {
    if (buffer.length >= 5 && buffer.subarray(0, 5).toString() === '%PDF-') {
      return { mime: 'application/pdf', extension: '.pdf' };
    }
    if (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    ) {
      return { mime: 'image/jpeg', extension: '.jpg' };
    }
    if (
      buffer.length >= 8 &&
      buffer
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ) {
      return { mime: 'image/png', extension: '.png' };
    }
    return null;
  }

  private async assertApprovedSeller(
    client: PoolClient,
    userId: string,
  ): Promise<{
    verification_id: string;
    seller_id: string;
    status: string;
    business_registration_status: string | null;
  }> {
    const result = await client.query<KycSellerRow>(
      `SELECT verification.id AS verification_id, seller.id AS seller_id,
              verification.status, seller.business_registration_status
       FROM marketplace_sellers seller
       JOIN kyc_verifications verification
         ON verification.seller_id = seller.id
        AND verification.user_id = seller.user_id
       WHERE seller.user_id = $1 AND seller.onboarding_status = 'APPROVED'
       FOR UPDATE OF seller, verification`,
      [userId],
    );
    const record = result.rows[0];
    if (!record) {
      throw new ForbiddenException(
        'An approved seller application with an active KYC record is required.',
      );
    }
    if (!['PENDING', 'MORE_INFORMATION_REQUIRED'].includes(record.status)) {
      throw new ConflictException(
        'KYC documents cannot be changed in the current status.',
      );
    }
    return record;
  }

  async listForUser(userId: string) {
    const result = await this.database.query<KycDocumentResponseRow>(
      `SELECT document.id, document.document_type, document.original_filename,
              document.mime_type, document.size_bytes,
              document.verification_status, document.reviewer_note,
              document.reviewed_at, document.uploaded_at
       FROM kyc_verification_documents document
       JOIN kyc_verifications verification
         ON verification.id = document.verification_id
       JOIN marketplace_sellers seller
         ON seller.id = verification.seller_id
       WHERE seller.user_id = $1 AND verification.user_id = $1
         AND seller.onboarding_status = 'APPROVED'
       ORDER BY document.uploaded_at DESC`,
      [userId],
    );
    return result.rows;
  }

  async upload(
    userId: string,
    documentType: KycDocumentType,
    file: Express.Multer.File | undefined,
    requestInfo: { ipAddress?: string; userAgent?: string },
  ) {
    const allowed: KycDocumentType[] = [
      'IDENTITY_DOCUMENT',
      'ADDRESS_PROOF',
      'BUSINESS_PROOF',
      'CAC_CERTIFICATE',
    ];
    if (!allowed.includes(documentType)) {
      throw new BadRequestException('Invalid KYC document type.');
    }
    if (!file?.buffer?.length) {
      throw new BadRequestException('Select a document.');
    }
    if (file.size > this.maxFileSize || file.buffer.length > this.maxFileSize) {
      throw new BadRequestException('Maximum document size is 10 MB.');
    }
    const detected = this.detectType(file.buffer);
    if (!detected || detected.mime !== file.mimetype) {
      throw new BadRequestException(
        'Only valid PDF, JPEG, and PNG documents are accepted.',
      );
    }

    const id = randomUUID();
    const storageKey = `${id}${detected.extension}`;
    const root = this.storageRoot();
    await mkdir(root, { recursive: true });
    const storedPath = join(root, storageKey);
    await writeFile(storedPath, file.buffer, { flag: 'wx' });

    try {
      return await this.database.withTransaction(async (client) => {
        const seller = await this.assertApprovedSeller(client, userId);
        if (
          documentType === 'CAC_CERTIFICATE' &&
          seller.business_registration_status !== 'REGISTERED'
        ) {
          throw new BadRequestException(
            'CAC certificates are only accepted for registered businesses.',
          );
        }
        const result = await client.query<KycDocumentResponseRow>(
          `INSERT INTO kyc_verification_documents (
             id, verification_id, document_type, original_filename,
             storage_key, mime_type, size_bytes
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           RETURNING id, document_type, original_filename, mime_type,
                     size_bytes, verification_status, reviewer_note,
                     reviewed_at, uploaded_at`,
          [
            id,
            seller.verification_id,
            documentType,
            basename(file.originalname.replace(/[\\/]/g, '/'))
              .replace(/[\u0000-\u001f\u007f]/g, '')
              .slice(0, 255),
            storageKey,
            detected.mime,
            file.buffer.length,
          ],
        );
        await this.audit.record(
          {
            actorId: userId,
            action: 'KYC_DOCUMENT_UPLOADED',
            resourceType: 'KYC_VERIFICATION_DOCUMENT',
            resourceId: id,
            afterData: {
              verificationId: seller.verification_id,
              documentType,
              mimeType: detected.mime,
              sizeBytes: file.buffer.length,
            },
            ...requestInfo,
          },
          client,
        );
        return result.rows[0];
      });
    } catch (error) {
      await unlink(storedPath).catch(() => undefined);
      throw error;
    }
  }

  async listForAdmin(verificationId: string) {
    const result = await this.database.query<KycDocumentResponseRow>(
      `SELECT id, document_type, original_filename, mime_type, size_bytes,
              verification_status, reviewer_note, reviewed_at, uploaded_at
       FROM kyc_verification_documents
       WHERE verification_id = $1
       ORDER BY uploaded_at DESC`,
      [verificationId],
    );
    return result.rows;
  }

  async downloadForAdmin(
    verificationId: string,
    documentId: string,
    actorId?: string,
    requestInfo: { ipAddress?: string; userAgent?: string } = {},
  ) {
    const result = await this.database.query<KycDocumentRow>(
      `SELECT document.id, document.verification_id, document.document_type,
              document.original_filename, document.storage_key,
              document.mime_type, document.size_bytes,
              document.verification_status, document.reviewer_note,
              document.reviewed_at, document.uploaded_at
       FROM kyc_verification_documents document
       JOIN kyc_verifications verification
         ON verification.id = document.verification_id
       WHERE document.id = $1 AND document.verification_id = $2
         AND verification.id = $2`,
      [documentId, verificationId],
    );
    const downloaded = await this.readDocument(result.rows[0]);
    await this.audit.record({
      actorId,
      action: 'KYC_DOCUMENT_DOWNLOADED',
      resourceType: 'KYC_VERIFICATION_DOCUMENT',
      resourceId: documentId,
      afterData: {
        verificationId,
        documentType: result.rows[0]?.document_type,
        mimeType: downloaded.mimeType,
      },
      ...requestInfo,
    });
    return downloaded;
  }

  private async readDocument(document: KycDocumentRow | undefined) {
    if (!document) {
      throw new NotFoundException('KYC document not found.');
    }
    const storageKey = document.storage_key;
    if (!storageKey || isAbsolute(storageKey)) {
      throw new ForbiddenException('Invalid document storage reference.');
    }
    const root = this.storageRoot();
    const path = resolve(root, storageKey);
    const rel = relative(root, path);
    if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
      throw new ForbiddenException('Invalid document storage reference.');
    }
    const bytes = await readFile(path).catch(() => {
      throw new NotFoundException('Stored KYC document not found.');
    });
    return {
      bytes,
      mimeType: document.mime_type,
      filename: document.original_filename,
    };
  }

  async review(
    verificationId: string,
    documentId: string,
    reviewerId: string,
    decision: 'ACCEPTED' | 'REJECTED',
    note?: string,
    requestInfo: { ipAddress?: string; userAgent?: string } = {},
  ) {
    return this.database.withTransaction(async (client) => {
      const current = await client.query<{
        id: string;
        document_type: KycDocumentType;
        verification_status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
        kyc_status: string;
      }>(
        `SELECT document.id, document.document_type,
                document.verification_status,
                verification.status AS kyc_status
         FROM kyc_verification_documents document
         JOIN kyc_verifications verification
           ON verification.id = document.verification_id
         WHERE document.id = $1 AND verification.id = $2
           AND verification.status NOT IN ('VERIFIED', 'REJECTED')
         FOR UPDATE OF document, verification`,
        [documentId, verificationId],
      );
      if (!current.rows[0]) {
        throw new NotFoundException('Reviewable KYC document not found.');
      }

      const result = await client.query<KycDocumentResponseRow>(
        `UPDATE kyc_verification_documents
         SET verification_status = $1, reviewer_note = $2,
             reviewed_by = $3, reviewed_at = now()
         WHERE id = $4 AND verification_id = $5
         RETURNING id, document_type, original_filename, mime_type,
                   size_bytes, verification_status, reviewer_note,
                   reviewed_at, uploaded_at`,
        [
          decision,
          note?.trim() || null,
          reviewerId,
          documentId,
          verificationId,
        ],
      );
      if (decision === 'REJECTED') {
        const status = await client.query<{
          seller_id: string;
          status: string;
        }>(
          `UPDATE kyc_verifications
           SET status = 'MORE_INFORMATION_REQUIRED',
               reviewer_note = $1, updated_at = now()
           WHERE id = $2
           RETURNING seller_id, status`,
          [note?.trim() || 'A KYC document was rejected.', verificationId],
        );
        await client.query(
          `UPDATE marketplace_sellers
           SET kyc_status = 'IN_REVIEW', updated_at = now()
           WHERE id = $1`,
          [status.rows[0].seller_id],
        );
      }
      await this.audit.record(
        {
          actorId: reviewerId,
          action: 'KYC_DOCUMENT_REVIEWED',
          resourceType: 'KYC_VERIFICATION_DOCUMENT',
          resourceId: documentId,
          beforeData: { status: current.rows[0].verification_status },
          afterData: { status: decision, documentType: current.rows[0].document_type },
          ...requestInfo,
        },
        client,
      );
      if (decision === 'REJECTED') {
        await this.audit.record(
          {
            actorId: reviewerId,
            action: 'KYC_VERIFICATION_STATUS_CHANGED',
            resourceType: 'KYC_VERIFICATION',
            resourceId: verificationId,
            beforeData: { status: current.rows[0].kyc_status },
            afterData: { status: 'MORE_INFORMATION_REQUIRED', source: 'ADMIN_REVIEW' },
          },
          client,
        );
      }
      return result.rows[0];
    });
  }
}
