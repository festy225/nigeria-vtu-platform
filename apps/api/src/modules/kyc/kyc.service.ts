import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../../infrastructure/database/database.service';
import type {
  SubmitKycVerificationResponse,
  KycVerificationStatusResponse,
} from '../providers/interfaces/kyc-provider.interface';
import {
  normalizeKycProviderDecision,
  type NormalizedKycResult,
  type KycVerificationRecord,
  type KycVerificationStatus,
} from './kyc.types';

interface KycRecordRow {
  id: string;
  seller_id: string;
  user_id: string;
  status: KycVerificationStatus;
  provider_reference: string | null;
  submitted_at: Date | null;
  verified_at: Date | null;
  reviewer_note: string | null;
  created_at: Date;
  updated_at: Date;
}

interface SellerRow {
  id: string;
  user_id: string;
  onboarding_status: string;
}

export interface KycDetailsRow {
  legal_name: string;
  identity_document_type: string;
  address_line: string;
  city: string;
  state_province: string;
  postal_code: string | null;
  country_code: string;
  submitted_at: Date | null;
}

export interface KycAuditRow {
  id: string;
  actor_id: string | null;
  action: string;
  previous_status: string | null;
  next_status: string | null;
  created_at: Date;
}

export interface AdminKycSimulatorRow {
  id: string;
  seller_id: string;
  status: KycVerificationStatus;
  submitted_at: Date | null;
  verified_at: Date | null;
  created_at: Date;
  updated_at: Date;
  business_name: string;
  onboarding_status: string;
  kyc_status: string;
}

export interface AdminKycRow {
  id: string;
  seller_id: string;
  status: KycVerificationStatus;
  submitted_at: Date | null;
  verified_at: Date | null;
  reviewer_note: string | null;
  created_at: Date;
  updated_at: Date;
  business_name: string;
  business_registration_status: string | null;
  legal_name: string | null;
  identity_document_type: string | null;
  address_line: string | null;
  city: string | null;
  state_province: string | null;
  postal_code: string | null;
  country_code: string | null;
  details_submitted_at: Date | null;
}

@Injectable()
export class KycService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async startForApprovedSeller(
    userId: string,
  ): Promise<KycVerificationRecord> {
    return this.database.withTransaction(async (client) => {
      const lockedSellerResult = await client.query<SellerRow>(
        `SELECT id, user_id, onboarding_status
         FROM marketplace_sellers
         WHERE user_id = $1
         FOR UPDATE`,
        [userId],
      );
      const lockedSeller = lockedSellerResult.rows[0];

      if (!lockedSeller) {
        throw new NotFoundException('Approved seller application not found');
      }

      if (lockedSeller.onboarding_status !== 'APPROVED') {
        throw new ForbiddenException(
          'Seller application must be approved before KYC can start',
        );
      }

      const existingResult = await client.query<KycRecordRow>(
        `SELECT id, seller_id, user_id, status, provider_reference,
                submitted_at, verified_at, reviewer_note,
                created_at, updated_at
         FROM kyc_verifications
         WHERE seller_id = $1 AND user_id = $2
         FOR UPDATE`,
        [lockedSeller.id, userId],
      );
      if (existingResult.rows[0]) {
        return this.mapRecord(existingResult.rows[0]);
      }

      const insertResult = await client.query<KycRecordRow>(
        `INSERT INTO kyc_verifications (
           seller_id,
           user_id,
           status,
           provider_configuration_id
         )
         VALUES ($1, $2, 'PENDING', $3)
         ON CONFLICT (seller_id) DO NOTHING
         RETURNING id, seller_id, user_id, status, provider_reference,
                   submitted_at, verified_at, reviewer_note,
                   created_at, updated_at`,
        [lockedSeller.id, lockedSeller.user_id, null],
      );
      let record = insertResult.rows[0];

      if (!record) {
        const concurrentResult = await client.query<KycRecordRow>(
          `SELECT id, seller_id, user_id, status, provider_reference,
                  submitted_at, verified_at, reviewer_note,
                  created_at, updated_at
           FROM kyc_verifications
           WHERE seller_id = $1
           FOR UPDATE`,
          [lockedSeller.id],
        );
        record = concurrentResult.rows[0];
        if (!record) {
          throw new ConflictException(
            'KYC verification was started concurrently; retry the request',
          );
        }
        return this.mapRecord(record);
      }

      await this.audit.record(
        {
          actorId: userId,
          action: 'KYC_VERIFICATION_STARTED',
          resourceType: 'KYC_VERIFICATION',
          resourceId: record.id,
          afterData: { status: record.status },
        },
        client,
      );

      return this.mapRecord(record);
    });
  }

  async getForAuthenticatedUser(
    userId: string,
  ): Promise<KycVerificationRecord> {
    const result = await this.database.query<KycRecordRow>(
      `SELECT verification.id, verification.seller_id, verification.user_id,
              verification.status, verification.provider_reference,
              verification.submitted_at, verification.verified_at,
              verification.reviewer_note, verification.created_at,
              verification.updated_at
       FROM kyc_verifications verification
       JOIN marketplace_sellers seller
         ON seller.id = verification.seller_id
       WHERE seller.user_id = $1
         AND verification.user_id = $1
         AND seller.onboarding_status = 'APPROVED'`,
      [userId],
    );
    const record = result.rows[0];

    if (!record) {
      throw new NotFoundException('KYC verification not found');
    }

    return this.mapRecord(record);
  }

  async recordSubmissionResult(
    verificationId: string,
    result: SubmitKycVerificationResponse,
  ): Promise<KycVerificationRecord> {
    if (!result.communicationSucceeded || !result.providerReference) {
      throw new ServiceUnavailableException(
        'KYC provider did not confirm submission',
      );
    }

    return this.updateProviderState(
      verificationId,
      'PENDING',
      result.providerReference,
      true,
    );
  }

  async recordVerificationResult(
    verificationId: string,
    result: KycVerificationStatusResponse,
  ): Promise<KycVerificationRecord> {
    if (!result.communicationSucceeded) {
      throw new ServiceUnavailableException(
        'KYC provider status could not be verified',
      );
    }

    const nextStatus = result.decision
      ? normalizeKycProviderDecision(result.decision)
      : undefined;

    if (!nextStatus) {
      return this.findRecord(verificationId);
    }

    return this.applyNormalizedResult(verificationId, {
      status: nextStatus,
      providerReference: result.providerReference,
      source: 'PROVIDER',
    });
  }

  async applyNormalizedResult(
    verificationId: string,
    result: NormalizedKycResult,
  ): Promise<KycVerificationRecord> {
    const validStatuses: KycVerificationStatus[] = [
      'PENDING',
      'IN_REVIEW',
      'VERIFIED',
      'REJECTED',
      'MORE_INFORMATION_REQUIRED',
    ];
    if (!validStatuses.includes(result.status)) {
      throw new BadRequestException('Invalid normalized KYC status');
    }
    if (
      result.providerReference !== undefined &&
      (!result.providerReference.trim() ||
        result.providerReference.length > 180)
    ) {
      throw new BadRequestException('Invalid KYC provider reference');
    }
    if (
      result.reasonCode !== undefined &&
      !/^[A-Z0-9_.-]{1,100}$/.test(result.reasonCode)
    ) {
      throw new BadRequestException('Invalid normalized KYC reason code');
    }

    return this.updateProviderState(
      verificationId,
      result.status,
      result.providerReference,
      false,
      result.source,
      result.reasonCode,
    );
  }

  getTestSimulatorStatus() {
    const production = process.env.NODE_ENV === "production";
    const enabled =
      !production &&
      process.env.ENABLE_TEST_KYC_SIMULATOR === "true";
    return { enabled, production };
  }

  async listForAdminTesting() {
    const result = await this.database.query<AdminKycSimulatorRow>(
      `SELECT verification.id, verification.seller_id,
              verification.status,
              verification.submitted_at, verification.verified_at,
              verification.created_at, verification.updated_at,
              seller.business_name, seller.onboarding_status,
              seller.kyc_status
       FROM kyc_verifications verification
       JOIN marketplace_sellers seller
         ON seller.id = verification.seller_id
       ORDER BY verification.updated_at DESC
       LIMIT 200`,
    );
    return result.rows;
  }

  async listForAdmin() {
    const result = await this.database.query<AdminKycRow>(
      `SELECT verification.id, verification.seller_id, verification.status,
              verification.submitted_at, verification.verified_at,
              verification.reviewer_note, verification.created_at,
              verification.updated_at, seller.business_name,
              seller.business_registration_status,
              details.legal_name, details.identity_document_type,
              details.address_line, details.city, details.state_province,
              details.postal_code, details.country_code, details.submitted_at
                AS details_submitted_at
       FROM kyc_verifications verification
       JOIN marketplace_sellers seller
         ON seller.id = verification.seller_id
       LEFT JOIN kyc_verification_details details
         ON details.verification_id = verification.id
       ORDER BY verification.updated_at DESC, verification.id DESC
       LIMIT 500`,
    );
    return result.rows;
  }

  async getDetailsForAuthenticatedUser(userId: string) {
    const result = await this.database.query<KycDetailsRow>(
      `SELECT details.legal_name, details.identity_document_type,
              details.address_line, details.city, details.state_province,
              details.postal_code, details.country_code, details.submitted_at
       FROM kyc_verification_details details
       JOIN kyc_verifications verification
         ON verification.id = details.verification_id
       JOIN marketplace_sellers seller
         ON seller.id = verification.seller_id
       WHERE seller.user_id = $1 AND verification.user_id = $1
         AND seller.onboarding_status = 'APPROVED'`,
      [userId],
    );
    if (!result.rows[0]) {
      throw new NotFoundException('KYC details not found');
    }
    return result.rows[0];
  }

  async saveDetailsForAuthenticatedUser(
    userId: string,
    details: {
      legalName: string;
      identityDocumentType: string;
      addressLine: string;
      city: string;
      stateProvince: string;
      postalCode?: string;
      countryCode: string;
    },
  ) {
    return this.database.withTransaction(async (client) => {
      const verificationResult = await client.query<{
        id: string;
        status: KycVerificationStatus;
      }>(
        `SELECT verification.id, verification.status
         FROM kyc_verifications verification
         JOIN marketplace_sellers seller
           ON seller.id = verification.seller_id
         WHERE seller.user_id = $1 AND verification.user_id = $1
           AND seller.onboarding_status = 'APPROVED'
         FOR UPDATE OF verification`,
        [userId],
      );
      const verification = verificationResult.rows[0];
      if (!verification) {
        throw new NotFoundException('KYC verification not found');
      }
      if (!['PENDING', 'MORE_INFORMATION_REQUIRED'].includes(verification.status)) {
        throw new ConflictException('KYC details cannot be changed in the current status');
      }

      const result = await client.query<KycDetailsRow>(
        `INSERT INTO kyc_verification_details (
           verification_id, legal_name, identity_document_type,
           address_line, city, state_province, postal_code, country_code
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (verification_id) DO UPDATE SET
           legal_name = EXCLUDED.legal_name,
           identity_document_type = EXCLUDED.identity_document_type,
           address_line = EXCLUDED.address_line,
           city = EXCLUDED.city,
           state_province = EXCLUDED.state_province,
           postal_code = EXCLUDED.postal_code,
           country_code = EXCLUDED.country_code,
           updated_at = now()
         RETURNING legal_name, identity_document_type, address_line,
                   city, state_province, postal_code, country_code,
                   submitted_at`,
        [
          verification.id,
          details.legalName.trim(),
          details.identityDocumentType.trim(),
          details.addressLine.trim(),
          details.city.trim(),
          details.stateProvince.trim(),
          details.postalCode?.trim() || null,
          details.countryCode.trim().toUpperCase(),
        ],
      );
      await this.audit.record({
        actorId: userId,
        action: 'KYC_DETAILS_UPDATED',
        resourceType: 'KYC_VERIFICATION',
        resourceId: verification.id,
        afterData: {
          fieldsUpdated: [
            'legalName',
            'identityDocumentType',
            'addressLine',
            'city',
            'stateProvince',
            'postalCode',
            'countryCode',
          ],
        },
      }, client);
      return result.rows[0];
    });
  }

  async submitForReview(userId: string): Promise<KycVerificationRecord> {
    return this.database.withTransaction(async (client) => {
      const result = await client.query<{
        id: string;
        seller_id: string;
        user_id: string;
        status: KycVerificationStatus;
        business_registration_status: string | null;
        has_details: boolean;
        has_identity: boolean;
        has_address: boolean;
        has_cac: boolean;
      }>(
        `SELECT verification.id, verification.seller_id, verification.user_id,
                verification.status, seller.business_registration_status,
                (details.verification_id IS NOT NULL) AS has_details,
                EXISTS (
                  SELECT 1 FROM kyc_verification_documents document
                  WHERE document.verification_id = verification.id
                    AND document.document_type = 'IDENTITY_DOCUMENT'
                    AND document.verification_status <> 'REJECTED'
                ) AS has_identity,
                EXISTS (
                  SELECT 1 FROM kyc_verification_documents document
                  WHERE document.verification_id = verification.id
                    AND document.document_type = 'ADDRESS_PROOF'
                    AND document.verification_status <> 'REJECTED'
                ) AS has_address,
                EXISTS (
                  SELECT 1 FROM kyc_verification_documents document
                  WHERE document.verification_id = verification.id
                    AND document.document_type = 'CAC_CERTIFICATE'
                    AND document.verification_status <> 'REJECTED'
                ) AS has_cac
         FROM kyc_verifications verification
         JOIN marketplace_sellers seller
           ON seller.id = verification.seller_id
         LEFT JOIN kyc_verification_details details
           ON details.verification_id = verification.id
         WHERE seller.user_id = $1 AND verification.user_id = $1
           AND seller.onboarding_status = 'APPROVED'
         FOR UPDATE OF verification`,
        [userId],
      );
      const verification = result.rows[0];
      if (!verification) {
        throw new NotFoundException('KYC verification not found');
      }
      if (verification.status === 'IN_REVIEW') {
        return this.findRecord(verification.id);
      }
      if (!['PENDING', 'MORE_INFORMATION_REQUIRED'].includes(verification.status)) {
        throw new ConflictException('KYC cannot be submitted in the current status');
      }
      if (!verification.has_details || !verification.has_identity || !verification.has_address) {
        throw new BadRequestException(
          'Complete identity and address information and upload both supporting documents before submitting KYC.',
        );
      }
      if (
        verification.business_registration_status === 'REGISTERED' &&
        !verification.has_cac
      ) {
        throw new BadRequestException(
          'Registered businesses must provide a CAC certificate before KYC review.',
        );
      }

      const updated = await client.query<KycRecordRow>(
        `UPDATE kyc_verifications
         SET status = 'IN_REVIEW', reviewer_note = NULL, updated_at = now()
         WHERE id = $1
         RETURNING id, seller_id, user_id, status, provider_reference,
                   submitted_at, verified_at, reviewer_note,
                   created_at, updated_at`,
        [verification.id],
      );
      await client.query(
        `UPDATE marketplace_sellers
         SET kyc_status = 'IN_REVIEW', updated_at = now()
         WHERE id = $1`,
        [verification.seller_id],
      );
      await client.query(
        `UPDATE kyc_verification_details
         SET submitted_at = now(), updated_at = now()
         WHERE verification_id = $1`,
        [verification.id],
      );
      await this.audit.record({
        actorId: userId,
        action: 'KYC_SUBMITTED_FOR_REVIEW',
        resourceType: 'KYC_VERIFICATION',
        resourceId: verification.id,
        beforeData: { status: verification.status },
        afterData: { status: 'IN_REVIEW' },
      }, client);
      return this.mapRecord(updated.rows[0]);
    });
  }

  async setAdminReviewStatus(
    verificationId: string,
    status:
      | 'IN_REVIEW'
      | 'VERIFIED'
      | 'REJECTED'
      | 'MORE_INFORMATION_REQUIRED',
    reviewerId: string,
    note?: string,
  ): Promise<KycVerificationRecord> {
    if (
      ![
        'IN_REVIEW',
        'VERIFIED',
        'REJECTED',
        'MORE_INFORMATION_REQUIRED',
      ].includes(status)
    ) {
      throw new BadRequestException('Unsupported administrator KYC status');
    }
    return this.updateProviderState(
      verificationId,
      status,
      undefined,
      false,
      'ADMIN_REVIEW',
      'ADMIN_REVIEW',
      reviewerId,
      status === 'VERIFIED' ? undefined : note?.trim() || null,
    );
  }

  async getAdminAuditHistory(verificationId: string) {
    const result = await this.database.query<KycAuditRow>(
      `SELECT id, actor_id, action,
              before_data->>'status' AS previous_status,
              after_data->>'status' AS next_status, created_at
       FROM audit_logs
       WHERE resource_type = 'KYC_VERIFICATION' AND resource_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [verificationId],
    );
    return result.rows;
  }

  async simulateVerificationStatus(
    verificationId: string,
    status: "VERIFIED" | "REJECTED" | "MORE_INFORMATION_REQUIRED",
    actorId: string,
  ): Promise<KycVerificationRecord> {
    const { enabled } = this.getTestSimulatorStatus();
    if (!enabled) {
      throw new ForbiddenException("The test KYC simulator is disabled.");
    }
    if (!["VERIFIED", "REJECTED", "MORE_INFORMATION_REQUIRED"].includes(status)) {
      throw new BadRequestException("Unsupported test KYC outcome.");
    }
    return this.updateProviderState(
      verificationId,
      status,
      undefined,
      true,
      "TEST_SIMULATOR",
      "TEST_SIMULATOR",
      actorId,
    );
  }
  private async updateProviderState(
    verificationId: string,
    status: KycVerificationStatus,
    providerReference: string | undefined,
    submitted: boolean,
    source: 'PROVIDER' | 'SYSTEM' | 'TEST_SIMULATOR' | 'ADMIN_REVIEW' =
      'PROVIDER',
    reasonCode?: string,
    actorId?: string,
    reviewerNote?: string | null,
  ): Promise<KycVerificationRecord> {
    return this.database.withTransaction(async (client) => {
      const current = await this.findRecordForUpdate(client, verificationId);

      const allowedTransitions: Record<
        KycVerificationStatus,
        KycVerificationStatus[]
      > = {
        PENDING: [
          'PENDING',
          'IN_REVIEW',
          'VERIFIED',
          'REJECTED',
          'MORE_INFORMATION_REQUIRED',
        ],
        IN_REVIEW: [
          'IN_REVIEW',
          'VERIFIED',
          'REJECTED',
          'MORE_INFORMATION_REQUIRED',
        ],
        VERIFIED: ['VERIFIED'],
        REJECTED: ['REJECTED'],
        MORE_INFORMATION_REQUIRED: [
          'IN_REVIEW',
          'VERIFIED',
          'REJECTED',
          'MORE_INFORMATION_REQUIRED',
        ],
      };
      if (!allowedTransitions[current.status].includes(status)) {
        throw new ConflictException(
          `Invalid KYC status transition from ${current.status} to ${status}`,
        );
      }

      if (status === 'VERIFIED') {
        const sellerResult = await client.query<{ onboarding_status: string }>(
          `SELECT onboarding_status
           FROM marketplace_sellers
           WHERE id = $1
           FOR SHARE`,
          [current.seller_id],
        );
        if (sellerResult.rows[0]?.onboarding_status !== 'APPROVED') {
          throw new ForbiddenException(
            'Only an approved seller application can have verified KYC',
          );
        }
        if (source === 'ADMIN_REVIEW') {
          if (current.status !== 'IN_REVIEW') {
            throw new ConflictException(
              'KYC must be in review before an administrator can verify it',
            );
          }
          const reviewReadiness = await client.query<{
            business_registration_status: string | null;
            has_details: boolean;
            has_identity: boolean;
            has_address: boolean;
            has_cac: boolean;
          }>(
            `SELECT seller.business_registration_status,
                    details.submitted_at IS NOT NULL AS has_details,
                    EXISTS (
                      SELECT 1 FROM kyc_verification_documents document
                      WHERE document.verification_id = verification.id
                        AND document.document_type = 'IDENTITY_DOCUMENT'
                        AND document.verification_status = 'ACCEPTED'
                    ) AS has_identity,
                    EXISTS (
                      SELECT 1 FROM kyc_verification_documents document
                      WHERE document.verification_id = verification.id
                        AND document.document_type = 'ADDRESS_PROOF'
                        AND document.verification_status = 'ACCEPTED'
                    ) AS has_address,
                    EXISTS (
                      SELECT 1 FROM kyc_verification_documents document
                      WHERE document.verification_id = verification.id
                        AND document.document_type = 'CAC_CERTIFICATE'
                        AND document.verification_status = 'ACCEPTED'
                    ) AS has_cac
             FROM kyc_verifications verification
             JOIN marketplace_sellers seller
               ON seller.id = verification.seller_id
             LEFT JOIN kyc_verification_details details
               ON details.verification_id = verification.id
             WHERE verification.id = $1
             FOR SHARE OF seller`,
            [verificationId],
          );
          const readiness = reviewReadiness.rows[0];
          if (
            !readiness?.has_details ||
            !readiness.has_identity ||
            !readiness.has_address ||
            (readiness.business_registration_status === 'REGISTERED' &&
              !readiness.has_cac)
          ) {
            throw new ConflictException(
              'Identity and address information and required documents must be accepted before KYC can be verified',
            );
          }
        }
      }

      const updatedResult = await client.query<KycRecordRow>(
        `UPDATE kyc_verifications
         SET status = $1,
             provider_reference = COALESCE($2, provider_reference),
             reviewer_note = CASE WHEN $5::boolean THEN $6 ELSE reviewer_note END,
             submitted_at = CASE
               WHEN $3::boolean THEN COALESCE(submitted_at, now())
               ELSE submitted_at
             END,
             verified_at = CASE
               WHEN $7::boolean THEN COALESCE(verified_at, now())
               ELSE NULL
             END,
             updated_at = now()
         WHERE id = $4
         RETURNING id, seller_id, user_id, status, provider_reference,
                   submitted_at, verified_at, reviewer_note,
                   created_at, updated_at`,
        [
          status,
          providerReference ?? null,
          submitted,
          verificationId,
          reviewerNote !== undefined,
          reviewerNote ?? null,
          status === 'VERIFIED',
        ],
      );
      const record = updatedResult.rows[0];

      const sellerKycStatus =
        status === 'MORE_INFORMATION_REQUIRED' ? 'IN_REVIEW' : status;

      await client.query(
        `UPDATE marketplace_sellers
         SET kyc_status = $1,
             updated_at = now()
         WHERE id = $2`,
        [sellerKycStatus, current.seller_id],
      );

  if (sellerKycStatus === 'VERIFIED') {
    const roles = await client.query<{ id: string; code: string }>(
      `SELECT id, code::text AS code
       FROM roles
       WHERE code::text = ANY($1::text[])`,
      [['SELLER']],
    );

    if (!roles.rows.some((role) => role.code === 'SELLER')) {
      throw new ConflictException('SELLER role is not configured');
    }

    await client.query(
      `INSERT INTO user_roles (user_id, role_id)
       SELECT $1, role.role_id
       FROM unnest($2::uuid[]) AS role(role_id)
       ON CONFLICT (user_id, role_id) DO NOTHING`,
      [current.user_id, roles.rows.map((role) => role.id)],
    );
  }

      if (
        current.status !== record.status ||
        (providerReference !== undefined &&
          current.provider_reference !== record.provider_reference)
      ) {
        await this.audit.record(
          {
            ...(actorId ? { actorId } : {}),
            action: 'KYC_VERIFICATION_STATUS_CHANGED',
            resourceType: 'KYC_VERIFICATION',
            resourceId: record.id,
            beforeData: { status: current.status },
            afterData: {
              status: record.status,
              source,
              ...(reasonCode ? { reasonCode } : {}),
            },
          },
          client,
        );
      }

      return this.mapRecord(record);
    });
  }

  private async findRecord(
    verificationId: string,
  ): Promise<KycVerificationRecord> {
    const result = await this.database.query<KycRecordRow>(
      `SELECT id, seller_id, user_id, status, provider_reference,
              submitted_at, verified_at, reviewer_note,
              created_at, updated_at
       FROM kyc_verifications
       WHERE id = $1`,
      [verificationId],
    );
    const record = result.rows[0];

    if (!record) {
      throw new NotFoundException('KYC verification not found');
    }

    return this.mapRecord(record);
  }

  private async findRecordForUpdate(
    client: PoolClient,
    verificationId: string,
  ): Promise<KycRecordRow> {
    const result = await client.query<KycRecordRow>(
      `SELECT id, seller_id, user_id, status, provider_reference,
              submitted_at, verified_at, reviewer_note,
              created_at, updated_at
       FROM kyc_verifications
       WHERE id = $1
       FOR UPDATE`,
      [verificationId],
    );
    const record = result.rows[0];

    if (!record) {
      throw new NotFoundException('KYC verification not found');
    }

    return record;
  }

  private mapRecord(record: KycRecordRow): KycVerificationRecord {
    return {
      id: record.id,
      sellerId: record.seller_id,
      userId: record.user_id,
      status: record.status,
      providerReference: record.provider_reference,
      submittedAt: record.submitted_at,
      verifiedAt: record.verified_at,
      reviewerNote: record.reviewer_note,
      createdAt: record.created_at,
      updatedAt: record.updated_at,
    };
  }
}
