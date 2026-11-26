import {
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { KycProviderRouterService } from '../src/modules/providers/routing/kyc-provider-router.service';
import { KycService } from '../src/modules/kyc/kyc.service';
import {
  normalizeKycProviderDecision,
} from '../src/modules/kyc/kyc.types';

type QueryResultMock = { rows: Array<Record<string, unknown>> };
type QueryFunction = (
  query: string,
  values?: unknown[],
) => Promise<QueryResultMock>;

const pendingRecord = (overrides: Record<string, unknown> = {}) => ({
  id: 'kyc-id',
  seller_id: 'seller-id',
  user_id: 'user-id',
  status: 'PENDING',
  provider_reference: null,
  submitted_at: null,
  verified_at: null,
  reviewer_note: null,
  created_at: new Date('2026-10-03T10:00:00.000Z'),
  updated_at: new Date('2026-10-03T10:00:00.000Z'),
  ...overrides,
});

describe('KycService', () => {
  const client = {
    query: jest.fn<ReturnType<QueryFunction>, Parameters<QueryFunction>>(),
  };
  const database = {
    query: jest.fn<ReturnType<QueryFunction>, Parameters<QueryFunction>>(),
    withTransaction: jest.fn((work: (value: typeof client) => unknown) =>
      work(client),
    ),
  };
  const audit = {
    record: jest.fn<Promise<void>, [Record<string, unknown>, typeof client?]>(),
  };
  const service = new KycService(database as never, audit as never);

  beforeEach(() => {
    jest.clearAllMocks();
    database.withTransaction.mockImplementation(
      (work: (value: typeof client) => unknown) => work(client),
    );
    client.query.mockResolvedValue({ rows: [] });
    database.query.mockResolvedValue({ rows: [] });
    audit.record.mockResolvedValue(undefined);
  });

  it('creates a pending record only for an approved seller application', async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          user_id: 'user-id',
          onboarding_status: 'APPROVED',
        }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [pendingRecord()] });

    const result = await service.startForApprovedSeller('user-id');

    expect(result.status).toBe('PENDING');
    expect(result).not.toHaveProperty('providerConfigurationId');
    expect(result).not.toHaveProperty('secretRef');
    expect(result).not.toHaveProperty('rawPayload');
    expect(String(client.query.mock.calls[2]?.[0])).toContain(
      "'PENDING', $3",
    );
    expect(client.query.mock.calls[2]?.[1]).toEqual([
      'seller-id',
      'user-id',
      null,
    ]);
    expect(database.query).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'KYC_VERIFICATION_STARTED',
        resourceType: 'KYC_VERIFICATION',
        afterData: { status: 'PENDING' },
      }),
      client,
    );
  });

  it('does not start KYC for a non-approved seller application', async () => {
    client.query.mockResolvedValueOnce({
      rows: [{
        id: 'seller-id',
        user_id: 'user-id',
        onboarding_status: 'UNDER_REVIEW',
      }],
    });

    await expect(
      service.startForApprovedSeller('user-id'),
    ).rejects.toThrow(ForbiddenException);

    expect(client.query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('does not change status to VERIFIED when provider communication succeeds without a decision', async () => {
    database.query.mockResolvedValueOnce({ rows: [pendingRecord()] });

    const result = await service.recordVerificationResult('kyc-id', {
      communicationSucceeded: true,
      providerReference: 'external-reference',
    });

    expect(result.status).toBe('PENDING');
    expect(client.query).not.toHaveBeenCalled();
    expect(database.query.mock.calls[0]?.[0]).toContain(
      'FROM kyc_verifications',
    );
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('does not change status when provider status communication fails', async () => {
    await expect(
      service.recordVerificationResult('kyc-id', {
        communicationSucceeded: false,
        providerReference: 'external-reference',
        decision: 'CONFIRMED',
      }),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(database.withTransaction).not.toHaveBeenCalled();
  });

  it('does not treat an unapproved seller as KYC VERIFIED', async () => {
    client.query
      .mockResolvedValueOnce({ rows: [pendingRecord()] })
      .mockResolvedValueOnce({ rows: [{ onboarding_status: 'REJECTED' }] });

    await expect(
      service.recordVerificationResult('kyc-id', {
        communicationSucceeded: true,
        providerReference: 'external-reference',
        decision: 'CONFIRMED',
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(client.query).toHaveBeenCalledTimes(2);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('only lets an administrator verify a submitted KYC file with accepted required documents', async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [pendingRecord({ status: 'IN_REVIEW' })],
      })
      .mockResolvedValueOnce({ rows: [{ onboarding_status: 'APPROVED' }] })
      .mockResolvedValueOnce({
        rows: [{
          business_registration_status: 'UNREGISTERED',
          has_details: true,
          has_identity: true,
          has_address: true,
          has_cac: false,
        }],
      })
      .mockResolvedValueOnce({
        rows: [pendingRecord({ status: 'VERIFIED', verified_at: new Date() })],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ id: 'seller-role-id', code: 'SELLER' }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const result = await service.setAdminReviewStatus(
      'kyc-id',
      'VERIFIED',
      'admin-id',
    );

    expect(result.status).toBe('VERIFIED');
    expect(client.query).toHaveBeenCalledTimes(7);
    expect(String(client.query.mock.calls[6]?.[0])).toContain('INSERT INTO user_roles');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin-id',
        action: 'KYC_VERIFICATION_STATUS_CHANGED',
        afterData: {
          status: 'VERIFIED',
          source: 'ADMIN_REVIEW',
          reasonCode: 'ADMIN_REVIEW',
        },
      }),
      client,
    );
  });

  it('rejects administrator verification until accepted documents are complete', async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [pendingRecord({ status: 'IN_REVIEW' })],
      })
      .mockResolvedValueOnce({ rows: [{ onboarding_status: 'APPROVED' }] })
      .mockResolvedValueOnce({
        rows: [{
          business_registration_status: 'REGISTERED',
          has_details: true,
          has_identity: true,
          has_address: true,
          has_cac: false,
        }],
      });

    await expect(
      service.setAdminReviewStatus('kyc-id', 'VERIFIED', 'admin-id'),
    ).rejects.toThrow('required documents must be accepted');
    expect(client.query).toHaveBeenCalledTimes(3);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('normalizes a generic provider decision into a platform KYC status', () => {
    expect(normalizeKycProviderDecision('REVIEW_REQUIRED')).toBe('IN_REVIEW');
    expect(normalizeKycProviderDecision('INFORMATION_REQUIRED')).toBe(
      'MORE_INFORMATION_REQUIRED',
    );
    expect(normalizeKycProviderDecision('CONFIRMED')).toBe('VERIFIED');
  });

  it.each([
    ['PENDING', 'IN_REVIEW'],
    ['IN_REVIEW', 'MORE_INFORMATION_REQUIRED'],
    ['MORE_INFORMATION_REQUIRED', 'IN_REVIEW'],
    ['PENDING', 'REJECTED'],
  ] as const)(
    'applies the explicit normalized transition %s to %s',
    async (previousStatus, nextStatus) => {
      client.query
        .mockResolvedValueOnce({
          rows: [pendingRecord({ status: previousStatus })],
        })
        .mockResolvedValueOnce({
          rows: [pendingRecord({ status: nextStatus })],
        });

      const result = await service.applyNormalizedResult('kyc-id', {
        status: nextStatus,
        source: 'PROVIDER',
        reasonCode: 'NORMALIZED_RESULT',
      });

      expect(result.status).toBe(nextStatus);
      expect(String(client.query.mock.calls[1]?.[0])).toContain(
        'UPDATE kyc_verifications',
      );

      const expectedSellerStatus =
        nextStatus === 'MORE_INFORMATION_REQUIRED'
          ? 'IN_REVIEW'
          : nextStatus;

      expect(String(client.query.mock.calls[2]?.[0])).toContain(
        'UPDATE marketplace_sellers',
      );
      expect(client.query.mock.calls[2]?.[1]).toEqual([
        expectedSellerStatus,
        'seller-id',
      ]);

      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          beforeData: { status: previousStatus },
          afterData: {
            status: nextStatus,
            source: 'PROVIDER',
            reasonCode: 'NORMALIZED_RESULT',
          },
        }),
        client,
      );
    },
  );

  it('does not audit a KYC result when seller KYC synchronization fails', async () => {
    const syncError = new Error('Seller KYC synchronization failed');

    client.query
      .mockResolvedValueOnce({ rows: [pendingRecord()] })
      .mockResolvedValueOnce({
        rows: [pendingRecord({ status: 'IN_REVIEW' })],
      })
      .mockRejectedValueOnce(syncError);

    await expect(
      service.applyNormalizedResult('kyc-id', {
        status: 'IN_REVIEW',
        source: 'PROVIDER',
      }),
    ).rejects.toThrow('Seller KYC synchronization failed');

    expect(client.query).toHaveBeenCalledTimes(3);
    expect(String(client.query.mock.calls[2]?.[0])).toContain(
      'UPDATE marketplace_sellers',
    );
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('rejects invalid transitions and does not audit them', async () => {
    client.query.mockResolvedValueOnce({
      rows: [pendingRecord({ status: 'VERIFIED' })],
    });

    await expect(
      service.applyNormalizedResult('kyc-id', {
        status: 'PENDING',
        source: 'PROVIDER',
      }),
    ).rejects.toThrow('Invalid KYC status transition from VERIFIED to PENDING');

    expect(client.query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('rejects unsafe reason codes in normalized results', async () => {
    await expect(
      service.applyNormalizedResult('kyc-id', {
        status: 'REJECTED',
        source: 'PROVIDER',
        reasonCode: 'sensitive identity information',
      }),
    ).rejects.toThrow('Invalid normalized KYC reason code');

    expect(database.withTransaction).not.toHaveBeenCalled();
  });

  it('stores provider references only through the internal normalized result path', async () => {
    client.query
      .mockResolvedValueOnce({ rows: [pendingRecord()] })
      .mockResolvedValueOnce({
        rows: [pendingRecord({
          status: 'IN_REVIEW',
          provider_reference: 'opaque-provider-reference',
        })],
      });

    const result = await service.applyNormalizedResult('kyc-id', {
      status: 'IN_REVIEW',
      providerReference: 'opaque-provider-reference',
      source: 'PROVIDER',
    });

    expect(result.providerReference).toBe('opaque-provider-reference');
    expect(client.query.mock.calls[1]?.[1]).toEqual([
      'IN_REVIEW',
      'opaque-provider-reference',
      false,
      'kyc-id',
      false,
      null,
      false,
    ]);
  });

  it('audits KYC state changes without persisting credentials or raw provider data', async () => {
    const verifiedAt = new Date('2026-10-03T11:00:00.000Z');
    client.query
      .mockResolvedValueOnce({ rows: [pendingRecord()] })
      .mockResolvedValueOnce({ rows: [{ onboarding_status: 'APPROVED' }] })
      .mockResolvedValueOnce({
        rows: [pendingRecord({
          status: 'VERIFIED',
          provider_reference: 'external-reference',
          verified_at: verifiedAt,
        })],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ id: 'seller-role-id', code: 'SELLER' }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const result = await service.recordVerificationResult('kyc-id', {
      communicationSucceeded: true,
      providerReference: 'external-reference',
      decision: 'CONFIRMED',
    });

    expect(result.status).toBe('VERIFIED');
    expect(result.verifiedAt).toBe(verifiedAt);
    expect(String(client.query.mock.calls[2]?.[0])).not.toMatch(
      /secret|credential|raw_payload|response_payload/i,
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'KYC_VERIFICATION_STATUS_CHANGED',
        resourceType: 'KYC_VERIFICATION',
        resourceId: 'kyc-id',
        beforeData: { status: 'PENDING' },
        afterData: { status: 'VERIFIED', source: 'PROVIDER' },
      }),
      client,
    );
    expect(JSON.stringify(audit.record.mock.calls[0]?.[0])).not.toMatch(
      /secret|credential|rawPayload/i,
    );
  });

  it('returns existing pending verification instead of creating another record', async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          user_id: 'user-id',
          onboarding_status: 'APPROVED',
        }],
      })
      .mockResolvedValueOnce({ rows: [pendingRecord()] });

    const result = await service.startForApprovedSeller('user-id');

    expect(result.status).toBe('PENDING');
    expect(client.query).toHaveBeenCalledTimes(2);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('creates KYC without resolving or requiring a provider', async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          user_id: 'user-id',
          onboarding_status: 'APPROVED',
        }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [pendingRecord()] });

    await service.startForApprovedSeller('user-id');

    expect(client.query.mock.calls[2]?.[1]).toEqual([
      'seller-id',
      'user-id',
      null,
    ]);
  });

  it('submits individual seller KYC for internal review without requiring CAC', async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'kyc-id',
          seller_id: 'seller-id',
          user_id: 'user-id',
          status: 'PENDING',
          business_registration_status: 'UNREGISTERED',
          has_details: true,
          has_identity: true,
          has_address: true,
          has_cac: false,
        }],
      })
      .mockResolvedValueOnce({ rows: [pendingRecord({ status: 'IN_REVIEW' })] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await service.submitForReview('user-id');

    expect(result.status).toBe('IN_REVIEW');
    expect(client.query).toHaveBeenCalledTimes(4);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'KYC_SUBMITTED_FOR_REVIEW',
        afterData: { status: 'IN_REVIEW' },
      }),
      client,
    );
  });

  it('requires CAC for registered businesses when submitting KYC for review', async () => {
    client.query.mockResolvedValueOnce({
      rows: [{
        id: 'kyc-id',
        seller_id: 'seller-id',
        user_id: 'user-id',
        status: 'PENDING',
        business_registration_status: 'REGISTERED',
        has_details: true,
        has_identity: true,
        has_address: true,
        has_cac: false,
      }],
    });

    await expect(service.submitForReview('user-id')).rejects.toThrow(
      'Registered businesses must provide a CAC certificate',
    );
    expect(client.query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('saves identity and address details without recording their values in audit data', async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [{ id: 'kyc-id', status: 'PENDING' }],
      })
      .mockResolvedValueOnce({
        rows: [{
          legal_name: 'Seller Example',
          identity_document_type: 'Passport',
          address_line: 'Example Street',
        }],
      });

    const result = await service.saveDetailsForAuthenticatedUser('user-id', {
      legalName: 'Seller Example',
      identityDocumentType: 'Passport',
      addressLine: 'Example Street',
      city: 'Lagos',
      stateProvince: 'Lagos',
      countryCode: 'NG',
    });

    expect(result).toHaveProperty('legal_name', 'Seller Example');
    expect(client.query.mock.calls[1]?.[1]).toEqual([
      'kyc-id',
      'Seller Example',
      'Passport',
      'Example Street',
      'Lagos',
      'Lagos',
      null,
      'NG',
    ]);
    expect(JSON.stringify(audit.record.mock.calls[0]?.[0])).not.toContain(
      'Seller Example',
    );
    expect(JSON.stringify(audit.record.mock.calls[0]?.[0])).not.toMatch(
      /bvn|bank account|address_line/i,
    );
  });

  it('records approval state without leaking personal or document data in audit', async () => {
    client.query.mockResolvedValueOnce({
      rows: [{
        id: 'seller-id',
        user_id: 'user-id',
        onboarding_status: 'APPROVED',
      }],
    }).mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
      rows: [pendingRecord()],
    });

    await service.startForApprovedSeller('user-id');

    const auditPayload = JSON.stringify(audit.record.mock.calls[0]?.[0]);
    expect(auditPayload).not.toMatch(/bvn|bank|storage_key|document contents/i);
  });

  it('returns KYC status only for the authenticated user account', async () => {
    database.query.mockResolvedValueOnce({ rows: [pendingRecord()] });

    const result = await service.getForAuthenticatedUser('user-id');

    expect(result.status).toBe('PENDING');
    expect(database.query.mock.calls[0]?.[0]).toContain(
      'WHERE seller.user_id = $1',
    );
    expect(database.query.mock.calls[0]?.[1]).toEqual(['user-id']);
  });

  it('does not reveal another user KYC record', async () => {
    database.query.mockResolvedValueOnce({ rows: [] });

    await expect(
      service.getForAuthenticatedUser('other-user-id'),
    ).rejects.toThrow('KYC verification not found');

    expect(database.query.mock.calls[0]?.[1]).toEqual(['other-user-id']);
  });

  it('rejects provider communication failure without changing KYC state', async () => {
    await expect(
      service.recordSubmissionResult('kyc-id', {
        communicationSucceeded: false,
      }),
    ).rejects.toThrow(ServiceUnavailableException);

    expect(database.withTransaction).not.toHaveBeenCalled();
  });
});

describe('KycProviderRouterService', () => {
  it('selects an available adapter through the enabled KYC service configuration', async () => {
    const provider = {
      name: 'configured-adapter',
      submitVerification: jest.fn(),
      getVerificationStatus: jest.fn(),
      isAvailable: jest.fn().mockResolvedValue(true),
    };
    const registry = {
      findEnabledServiceId: jest.fn().mockResolvedValue('kyc-service-id'),
      findRegistrations: jest.fn().mockResolvedValue([{
        provider: {
          id: 'provider-id',
          name: 'Configured provider',
          adapterKey: 'configured-adapter-key',
          status: 'ACTIVE',
          capabilities: { kyc: true },
        },
        configuration: {
          id: 'provider-config-id',
          enabled: true,
          isPrimary: true,
          isBackup: false,
          priority: 1,
        },
      }]),
    };
    const adapters = {
      resolve: jest.fn().mockReturnValue(provider),
    };
    const router = new KycProviderRouterService(
      registry as never,
      adapters as never,
    );

    const selected = await router.getProvider();

    expect(registry.findEnabledServiceId).toHaveBeenCalledWith('KYC');
    expect(registry.findRegistrations).toHaveBeenCalledWith('kyc-service-id');
    expect(adapters.resolve).toHaveBeenCalledWith('configured-adapter-key');
    expect(selected).toMatchObject({
      providerId: 'provider-id',
      providerConfigurationId: 'provider-config-id',
    });
  });

  it('fails safely when KYC service configuration is disabled', async () => {
    const registry = {
      findEnabledServiceId: jest.fn().mockResolvedValue(null),
      findRegistrations: jest.fn(),
    };
    const adapters = { resolve: jest.fn() };
    const router = new KycProviderRouterService(
      registry as never,
      adapters as never,
    );

    await expect(router.getProvider()).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(registry.findRegistrations).not.toHaveBeenCalled();
    expect(adapters.resolve).not.toHaveBeenCalled();
  });

  it('fails safely when no configured provider or adapter is available', async () => {
    const registry = {
      findEnabledServiceId: jest.fn().mockResolvedValue('kyc-service-id'),
      findRegistrations: jest.fn().mockResolvedValue([]),
    };
    const adapters = { resolve: jest.fn() };
    const router = new KycProviderRouterService(
      registry as never,
      adapters as never,
    );

    await expect(router.getProvider()).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(adapters.resolve).not.toHaveBeenCalled();
  });
});
