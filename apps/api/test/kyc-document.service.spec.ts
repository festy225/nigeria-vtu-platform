import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KycDocumentService } from '../src/modules/kyc/kyc-document.service';

type QueryFunction = (
  query: string,
  values?: unknown[],
) => Promise<{ rows: Array<Record<string, unknown>> }>;

describe('KycDocumentService', () => {
  let root: string;
  const client = {
    query: jest.fn<ReturnType<QueryFunction>, Parameters<QueryFunction>>(),
  };
  const database = {
    query: jest.fn<ReturnType<QueryFunction>, Parameters<QueryFunction>>(),
    withTransaction: jest.fn((work: (c: typeof client) => unknown) => work(client)),
  };
  const config = { get: jest.fn(() => root) };
  const audit = {
    record: jest.fn<Promise<void>, [Record<string, unknown>, typeof client?]>()
      .mockResolvedValue(undefined),
  };
  let service: KycDocumentService;

  const pdf = Buffer.from('%PDF-1.7 safe sample');
  const file = (
    buffer = pdf,
    mimetype = 'application/pdf',
  ) =>
    ({
      buffer,
      mimetype,
      size: buffer.length,
      originalname: '../../identity.pdf',
    }) as Express.Multer.File;

  beforeEach(async () => {
    jest.clearAllMocks();
    root = await mkdtemp(join(tmpdir(), 'chimzo-kyc-docs-'));
    config.get.mockReturnValue(root);
    database.withTransaction.mockImplementation(
      (work: (c: typeof client) => unknown) => work(client),
    );
    client.query.mockResolvedValue({
      rows: [{
        verification_id: 'verification-1',
        seller_id: 'seller-1',
        status: 'PENDING',
        business_registration_status: 'UNREGISTERED',
      }],
    });
    audit.record.mockResolvedValue(undefined);
    service = new KycDocumentService(
      database as never,
      config as never,
      audit as never,
    );
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('requires an approved seller with an active KYC record', async () => {
    client.query.mockResolvedValueOnce({ rows: [] });
    await expect(
      service.upload('unapproved-user', 'IDENTITY_DOCUMENT', file(), {}),
    ).rejects.toThrow(ForbiddenException);
    expect(await readdir(root)).toHaveLength(0);
  });

  it('rejects MIME type that does not match the detected file content', async () => {
    await expect(
      service.upload('seller-user', 'IDENTITY_DOCUMENT', file(pdf, 'image/png'), {}),
    ).rejects.toThrow(BadRequestException);
    expect(database.withTransaction).not.toHaveBeenCalled();
  });

  it('rejects oversized files before creating a document record', async () => {
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 1, 0x41);
    await expect(
      service.upload('seller-user', 'ADDRESS_PROOF', file(oversized), {}),
    ).rejects.toThrow(BadRequestException);
    expect(database.withTransaction).not.toHaveBeenCalled();
  });

  it('only accepts CAC certificates when the approved business is registered', async () => {
    await expect(
      service.upload('seller-user', 'CAC_CERTIFICATE', file(), {}),
    ).rejects.toThrow(BadRequestException);
    expect(await readdir(root)).toHaveLength(0);

    client.query
      .mockResolvedValueOnce({
        rows: [{
          verification_id: 'verification-1',
          seller_id: 'seller-1',
          status: 'PENDING',
          business_registration_status: 'REGISTERED',
        }],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 'document-1', document_type: 'CAC_CERTIFICATE' }],
      });
    await expect(
      service.upload('seller-user', 'CAC_CERTIFICATE', file(), {}),
    ).resolves.toMatchObject({ id: 'document-1' });
  });

  it('does not expose storage keys or document bytes in upload or audit results', async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [{
          verification_id: 'verification-1',
          seller_id: 'seller-1',
          status: 'PENDING',
          business_registration_status: 'UNREGISTERED',
        }],
      })
      .mockResolvedValueOnce({
        rows: [{
          id: 'document-1',
          document_type: 'IDENTITY_DOCUMENT',
          original_filename: 'identity.pdf',
          mime_type: 'application/pdf',
          size_bytes: String(pdf.length),
          verification_status: 'PENDING',
        }],
      });

    const result = await service.upload(
      'seller-user',
      'IDENTITY_DOCUMENT',
      file(),
      {},
    );

    expect(result).not.toHaveProperty('storage_key');
    expect(JSON.stringify(audit.record.mock.calls[0]?.[0])).not.toContain(
      pdf.toString(),
    );
    expect(JSON.stringify(audit.record.mock.calls[0]?.[0])).not.toMatch(
      /storage_key|storage path/i,
    );
  });

  it('does not allow admin download when document and application do not match', async () => {
    database.query.mockResolvedValueOnce({ rows: [] });
    await expect(
      service.downloadForAdmin('unrelated-app', 'document-id'),
    ).rejects.toThrow(NotFoundException);
    expect(database.query.mock.calls[0]?.[1]).toEqual([
      'document-id',
      'unrelated-app',
    ]);
  });

  it('allows SUPER_ADMIN download only after the application/document pair exists', async () => {
    await writeFile(join(root, 'document-1.pdf'), pdf);
    database.query.mockResolvedValueOnce({
      rows: [{
        id: 'document-1',
        verification_id: 'verification-1',
        document_type: 'IDENTITY_DOCUMENT',
        original_filename: 'identity.pdf',
        storage_key: 'document-1.pdf',
        mime_type: 'application/pdf',
        size_bytes: String(pdf.length),
        verification_status: 'PENDING',
        reviewer_note: null,
        reviewed_at: null,
        uploaded_at: new Date(),
      }],
    });

    await expect(
      service.downloadForAdmin(
        'verification-1',
        'document-1',
        'super-admin-user',
        { ipAddress: '127.0.0.1' },
      ),
    ).resolves.toMatchObject({
      mimeType: 'application/pdf',
      filename: 'identity.pdf',
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'super-admin-user',
        action: 'KYC_DOCUMENT_DOWNLOADED',
        resourceId: 'document-1',
      }),
    );
  });
});
