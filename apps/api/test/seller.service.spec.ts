import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { SellerService } from '../src/modules/sellers/seller.service';
import type { ReviewSellerApplicationDto } from '../src/modules/sellers/seller.dtos';

type QueryFunction = (
  query: string,
  values?: unknown[],
) => Promise<{
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}>;

describe('SellerService membership eligibility', () => {
  const transactionClient = {
    query: jest.fn<ReturnType<QueryFunction>, Parameters<QueryFunction>>(),
  };
  const database = {
    query: jest.fn<ReturnType<QueryFunction>, Parameters<QueryFunction>>(),
    withTransaction: jest.fn((work: (client: typeof transactionClient) => unknown) =>
      work(transactionClient),
    ),
  };
  const audit = { record: jest.fn() };
  const service = new SellerService(
    database as never,
    audit as never,
    { requireReverification: jest.fn().mockResolvedValue(false) } as never,
  );
  const sellerApplication = {
    sellerType: 'RETAILER' as const,
    businessName: 'Example Business',
    storeName: 'Example Store',
    storeSlug: 'example-store',
    businessDescription: 'A retail business selling everyday products.',
    businessRegistrationStatus: 'UNREGISTERED' as const,
    businessPhone: '+2348012345678',
    businessAddress: '10 Market Road, Lagos, Nigeria',
    productsServicesDescription: 'Retail sale of everyday consumer products.',
    productCategories: ['Electronics'],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    transactionClient.query.mockReset();
    database.query.mockReset();
    database.query.mockResolvedValue({ rows: [], rowCount: 0 });
    database.withTransaction.mockImplementation(
      (work: (client: typeof transactionClient) => unknown) =>
        work(transactionClient),
    );
    transactionClient.query.mockResolvedValue({ rows: [], rowCount: 0 });
    audit.record.mockResolvedValue(undefined);
  });

  it('blocks seller workspace access unless application and KYC are verified', async () => {
    database.query.mockResolvedValueOnce({
      rows: [{
        id: 'seller-id',
        onboarding_status: 'APPROVED',
        kyc_status: 'IN_REVIEW',
      }],
      rowCount: 1,
    });

    await expect(service.getSellerIdByUserId('user-id')).rejects.toThrow(
      ForbiddenException,
    );
    expect(database.query.mock.calls[0]?.[0]).toContain('WHERE user_id = $1');
  });

  it('allows seller workspace access after approved KYC verification', async () => {
    database.query.mockResolvedValueOnce({
      rows: [{
        id: 'seller-id',
        onboarding_status: 'APPROVED',
        kyc_status: 'VERIFIED',
      }],
      rowCount: 1,
    });

    await expect(service.getSellerIdByUserId('user-id')).resolves.toBe('seller-id');
  });

  it('requires a successful started SELLER membership payment and current terms', async () => {
    database.query.mockResolvedValueOnce({
      rows: [{ eligible: true }],
      rowCount: 1,
    });

    await expect(
      service.isSellerApplicationEligible('user-id'),
    ).resolves.toBe(true);

    const eligibilityQuery = database.query.mock.calls[0]?.[0] as string;
    expect(eligibilityQuery).toContain('JOIN payments payment');
    expect(eligibilityQuery).toContain("payment.purpose = 'BUSINESS_MEMBERSHIP'");
    expect(eligibilityQuery).toContain("payment.state = 'SUCCESSFUL'");
    expect(eligibilityQuery).toContain('entitlement.starts_at <= now()');
    expect(eligibilityQuery).toContain('acceptance.terms_version = program.terms_version');
  });

  const setEligibility = (eligible: boolean) => {
    database.query.mockResolvedValueOnce({
      rows: [{ eligible }],
      rowCount: 1,
    });
  };

  it('unlocks seller application eligibility without granting the SELLER role', async () => {
    transactionClient.query
      .mockResolvedValueOnce({ rows: [{ payment_id: 'seller-membership-payment' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: 'seller-role-id', code: 'SELLER' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await expect(
      service.activateSellerMembership('user-id'),
    ).resolves.toEqual({ active: true, sellerType: 'SELLER' });
    expect(transactionClient.query.mock.calls[0]?.[0]).toContain("payment.state = 'SUCCESSFUL'");
    expect(transactionClient.query).toHaveBeenCalledTimes(1);
    expect(transactionClient.query.mock.calls[0]?.[0]).toContain(
      "payment.state = 'SUCCESSFUL'",
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SELLER_MEMBERSHIP_ACTIVATED' }),
      transactionClient,
    );
  });

  it('does not activate a wholesaler upgrade before seller approval and verified KYC', async () => {
    transactionClient.query.mockResolvedValueOnce({
      rows: [{
        id: 'seller-id',
        seller_type: 'RETAILER',
        onboarding_status: 'UNDER_REVIEW',
        kyc_status: 'VERIFIED',
      }],
      rowCount: 1,
    });

    await expect(
      service.activateWholesalerUpgrade('user-id'),
    ).rejects.toThrow(ForbiddenException);

    expect(transactionClient.query).toHaveBeenCalledTimes(1);
    expect(transactionClient.query.mock.calls[0]?.[0]).toContain('FOR UPDATE');
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('does not grant a role when a successful current WHOLESALER entitlement is missing', async () => {
    transactionClient.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          seller_type: 'RETAILER',
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{ payment_id: 'seller-membership-payment' }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    await expect(
      service.activateWholesalerUpgrade('user-id'),
    ).rejects.toThrow(ForbiddenException);

    const entitlementQuery = transactionClient.query.mock.calls[2]?.[0] ?? '';
    expect(entitlementQuery).toContain('WHERE program.program_code = $2');
    expect(transactionClient.query.mock.calls[2]?.[1]).toEqual([
      'user-id',
      'WHOLESALER',
    ]);
    expect(entitlementQuery).toContain("payment.state = 'SUCCESSFUL'");
    expect(entitlementQuery).toContain('acceptance.terms_version = program.terms_version');
    expect(transactionClient.query).toHaveBeenCalledTimes(3);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('grants the role and updates seller type only after a verified WHOLESALER payment', async () => {
    transactionClient.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          seller_type: 'RETAILER',
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{ payment_id: 'seller-membership-payment' }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{ id: 'entitlement-id', payment_id: 'payment-id' }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{ id: 'seller-role-id', code: 'SELLER' }, { id: 'wholesaler-role-id', code: 'WHOLESALER' }],
        rowCount: 2,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await expect(
      service.activateWholesalerUpgrade('user-id'),
    ).resolves.toEqual({ active: true, sellerType: 'WHOLESALER' });

    expect(transactionClient.query.mock.calls[4]?.[0]).toContain('INSERT INTO user_roles');
    expect(transactionClient.query.mock.calls[5]?.[0]).toContain('UPDATE marketplace_sellers');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-id',
        action: 'WHOLESALER_UPGRADE_ACTIVATED',
        resourceId: 'seller-id',
      }),
      transactionClient,
    );
  });

  it('keeps repeated verified activations idempotent through the user-role constraint', async () => {
    const approvedSeller = {
      id: 'seller-id',
      seller_type: 'RETAILER',
      onboarding_status: 'APPROVED',
      kyc_status: 'VERIFIED',
    };
    for (const seller of [approvedSeller, { ...approvedSeller, seller_type: 'WHOLESALER' }]) {
      transactionClient.query
        .mockResolvedValueOnce({ rows: [seller], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ payment_id: 'seller-membership-payment' }], rowCount: 1 })
        .mockResolvedValueOnce({
          rows: [{ id: 'entitlement-id', payment_id: 'payment-id' }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({
          rows: [{ id: 'seller-role-id', code: 'SELLER' }, { id: 'wholesaler-role-id', code: 'WHOLESALER' }],
          rowCount: 2,
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 0 })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 });
    }

    await expect(service.activateWholesalerUpgrade('user-id')).resolves.toMatchObject({ active: true });
    await expect(service.activateWholesalerUpgrade('user-id')).resolves.toMatchObject({ active: true });

    const roleInserts = transactionClient.query.mock.calls.filter(([query]) =>
      query.includes('INSERT INTO user_roles'),
    );
    expect(roleInserts).toHaveLength(2);
    expect(roleInserts.every(([query]) =>
      query.includes('ON CONFLICT (user_id, role_id) DO NOTHING'),
    )).toBe(true);
  });

  it('does not grant Distributor access without a verified paid Distributor entitlement', async () => {
    transactionClient.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          seller_type: 'WHOLESALER',
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [{ payment_id: 'seller-payment' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ payment_id: 'wholesaler-payment' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    await expect(
      service.activateDistributorUpgrade('user-id'),
    ).rejects.toThrow(ForbiddenException);

    expect(transactionClient.query.mock.calls[3]?.[0]).toContain("payment.state = 'SUCCESSFUL'");
    expect(transactionClient.query.mock.calls[3]?.[0]).toContain('acceptance.terms_version = program.terms_version');
    expect(transactionClient.query).toHaveBeenCalledTimes(4);
    expect(transactionClient.query.mock.calls.some(([query]) =>
      String(query).includes('INSERT INTO user_roles'),
    )).toBe(false);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it.each(['PENDING', 'FAILED'])(
    'does not activate a Distributor entitlement for a %s payment',
    async () => {
      transactionClient.query
        .mockResolvedValueOnce({
          rows: [{
            id: 'seller-id',
            seller_type: 'WHOLESALER',
            onboarding_status: 'APPROVED',
            kyc_status: 'VERIFIED',
          }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({ rows: [{ payment_id: 'seller-payment' }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ payment_id: 'wholesaler-payment' }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 0 });

      await expect(
        service.activateDistributorUpgrade('user-id'),
      ).rejects.toThrow(ForbiddenException);
      expect(transactionClient.query.mock.calls[3]?.[0]).toContain(
        "payment.state = 'SUCCESSFUL'",
      );
      expect(transactionClient.query.mock.calls.some(([query]) =>
        String(query).includes('INSERT INTO user_roles'),
      )).toBe(false);
    },
  );

  it('activates Distributor only for an approved Wholesaler with verified membership payments', async () => {
    transactionClient.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          seller_type: 'WHOLESALER',
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [{ payment_id: 'seller-payment' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ payment_id: 'wholesaler-payment' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ payment_id: 'distributor-payment' }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [
          { id: 'seller-role-id', code: 'SELLER' },
          { id: 'wholesaler-role-id', code: 'WHOLESALER' },
          { id: 'distributor-role-id', code: 'DISTRIBUTOR' },
        ],
        rowCount: 3,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 3 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await expect(
      service.activateDistributorUpgrade('user-id'),
    ).resolves.toEqual({ active: true, sellerType: 'DISTRIBUTOR' });

    expect(transactionClient.query.mock.calls[5]?.[0]).toContain('ON CONFLICT (user_id, role_id) DO NOTHING');
    expect(transactionClient.query.mock.calls[6]?.[0]).toContain('seller_type = $2');
    expect(transactionClient.query.mock.calls[6]?.[1]).toEqual(['seller-id', 'DISTRIBUTOR']);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-id',
        action: 'DISTRIBUTOR_UPGRADE_ACTIVATED',
        afterData: { sellerType: 'DISTRIBUTOR', membershipPaymentId: 'distributor-payment' },
      }),
      transactionClient,
    );
  });

  it('keeps repeated Distributor activation requests idempotent', async () => {
    const activeRoles = [
      { id: 'seller-role-id', code: 'SELLER' },
      { id: 'wholesaler-role-id', code: 'WHOLESALER' },
      { id: 'distributor-role-id', code: 'DISTRIBUTOR' },
    ];
    for (const sellerType of ['WHOLESALER', 'DISTRIBUTOR']) {
      transactionClient.query
        .mockResolvedValueOnce({
          rows: [{
            id: 'seller-id',
            seller_type: sellerType,
            onboarding_status: 'APPROVED',
            kyc_status: 'VERIFIED',
          }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({ rows: [{ payment_id: 'seller-payment' }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ payment_id: 'wholesaler-payment' }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ payment_id: 'distributor-payment' }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: activeRoles, rowCount: 3 })
        .mockResolvedValueOnce({ rows: [], rowCount: sellerType === 'WHOLESALER' ? 3 : 0 });
      if (sellerType === 'WHOLESALER') {
        transactionClient.query.mockResolvedValueOnce({ rows: [], rowCount: 1 });
      }
    }

    await expect(
      service.activateDistributorUpgrade('user-id'),
    ).resolves.toMatchObject({ active: true, sellerType: 'DISTRIBUTOR' });
    await expect(
      service.activateDistributorUpgrade('user-id'),
    ).resolves.toMatchObject({ active: true, sellerType: 'DISTRIBUTOR' });

    const roleInserts = transactionClient.query.mock.calls.filter(([query]) =>
      query.includes('INSERT INTO user_roles'),
    );
    expect(roleInserts).toHaveLength(2);
    expect(roleInserts.every(([query]) =>
      query.includes('ON CONFLICT (user_id, role_id) DO NOTHING'),
    )).toBe(true);
  });

  it('rejects Distributor upgrades for accounts without an approved Wholesaler application', async () => {
    transactionClient.query.mockResolvedValueOnce({
      rows: [{
        id: 'seller-id',
        seller_type: 'RETAILER',
        onboarding_status: 'APPROVED',
        kyc_status: 'VERIFIED',
      }],
      rowCount: 1,
    });

    await expect(
      service.activateDistributorUpgrade('user-id'),
    ).rejects.toThrow(ForbiddenException);

    expect(transactionClient.query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('allows an active, unexpired SELLER entitlement with current terms acceptance', async () => {
    setEligibility(true);

    await expect(
      service.isSellerApplicationEligible('user-id'),
    ).resolves.toBe(true);

    const [query, values] = database.query.mock.calls[0]!;
    expect(query).toContain("program.program_code = 'SELLER'");
    expect(query).toContain('program.enabled = true');
    expect(query).toContain("entitlement.status = 'ACTIVE'");
    expect(query).toMatch(
      /entitlement\.expires_at IS NULL\s+OR entitlement\.expires_at > now\(\)/,
    );
    expect(query).toContain(
      'acceptance.terms_version = program.terms_version',
    );
    expect(values).toEqual(['user-id']);
  });

  it.each([
    ['no entitlement', false],
    ['a non-active entitlement', false],
    ['an expired entitlement', false],
    ['acceptance of an old terms version only', false],
    ['a disabled SELLER program', false],
    ['a WHOLESALER entitlement only', false],
    ['a DISTRIBUTOR entitlement only', false],
  ])('rejects eligibility when there is %s', async (_description, eligible) => {
    setEligibility(eligible);

    await expect(
      service.isSellerApplicationEligible('user-id'),
    ).resolves.toBe(false);

    expect(database.query.mock.calls[0]?.[0]).toContain(
      "program.program_code = 'SELLER'",
    );
    expect(database.query.mock.calls[0]?.[1]).toEqual(['user-id']);
  });

  it('allows a non-expiring active entitlement with current terms', async () => {
    setEligibility(true);

    await expect(
      service.isSellerApplicationEligible('user-id'),
    ).resolves.toBe(true);
    expect(database.query.mock.calls[0]?.[0]).toContain(
      'entitlement.expires_at IS NULL',
    );
  });

  it('blocks application submission before querying or changing application records when ineligible', async () => {
    setEligibility(false);

    await expect(
      service.createApplication('authenticated-user-id', sellerApplication),
    ).rejects.toThrow(ForbiddenException);

    expect(database.query).toHaveBeenCalledTimes(1);
    expect(database.query.mock.calls[0]?.[1]).toEqual([
      'authenticated-user-id',
    ]);
    expect(database.query.mock.calls[0]?.[0]).toContain(
      'business_membership_entitlements',
    );
  });

  it('creates a draft application when eligible', async () => {
    setEligibility(true);
    database.query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          user_id: 'authenticated-user-id',
          onboarding_status: 'DRAFT',
          kyc_status: 'PENDING',
        }],
        rowCount: 1,
      });

    const result = await service.createApplication(
      'authenticated-user-id',
      {
        ...sellerApplication,
        businessName: '  Example Business  ',
        storeName: '  Example Store  ',
        storeSlug: '  Example-Store  ',
      },
    );

    expect(result).toMatchObject({
      id: 'seller-id',
      user_id: 'authenticated-user-id',
      onboarding_status: 'DRAFT',
      kyc_status: 'PENDING',
    });
    expect(database.query).toHaveBeenCalledTimes(4);

    const insert = database.query.mock.calls[3]?.[0] ?? '';
    expect(insert).toContain('INSERT INTO marketplace_sellers');
    const insertColumns = insert.match(
      /INSERT INTO marketplace_sellers\s*\(([\s\S]*?)\)\s*VALUES/i,
    )?.[1] ?? '';
    expect(insertColumns.match(/\bstore_slug\b/g)).toHaveLength(1);
    expect(insert).not.toMatch(/roles|user_roles|business_membership_entitlements/i);
    expect(database.query.mock.calls[3]?.[1]).toEqual([
      'authenticated-user-id',
      'RETAILER',
      'Example Business',
      'Example Store',
      'example-store',
      sellerApplication.businessDescription,
      'UNREGISTERED',
      null,
      null,
      sellerApplication.businessPhone,
      sellerApplication.businessAddress,
      sellerApplication.productsServicesDescription,
      ['Electronics'],
    ]);
  });

  it('returns ConflictException when another request creates the same user application', async () => {
    setEligibility(true);
    database.query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockRejectedValueOnce({ code: '23505' })
      .mockResolvedValueOnce({
        rows: [{ id: 'existing-seller-id' }],
        rowCount: 1,
      });

    await expect(
      service.createApplication('authenticated-user-id', sellerApplication),
    ).rejects.toThrow(
      'A marketplace seller application already exists for this account',
    );
  });

  it('returns ConflictException when another request claims the same store slug', async () => {
    setEligibility(true);
    database.query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockRejectedValueOnce({ code: '23505' })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({
        rows: [{ id: 'existing-slug-id' }],
        rowCount: 1,
      });

    await expect(
      service.createApplication('authenticated-user-id', sellerApplication),
    ).rejects.toThrow('That store slug is already in use');
  });


  it("returns the authenticated user's existing seller application", async () => {
    const application = {
      id: 'seller-id',
      user_id: 'authenticated-user-id',
      store_name: 'Example Store',
      onboarding_status: 'DRAFT',
      kyc_status: 'PENDING',
    };

    database.query.mockResolvedValueOnce({
      rows: [application],
      rowCount: 1,
    }).mockResolvedValueOnce({ rows: [], rowCount: 0 });

    await expect(
      service.getApplication('authenticated-user-id'),
    ).resolves.toEqual({ ...application, documents: [] });

    expect(database.query).toHaveBeenCalledTimes(2);
    expect(database.query.mock.calls[0]?.[1]).toEqual([
      'authenticated-user-id',
    ]);
    expect(database.query.mock.calls[0]?.[0]).toContain(
      'WHERE user_id = $1',
    );
  });

  it('throws NotFoundException when the authenticated user has no seller application', async () => {
    database.query.mockResolvedValueOnce({
      rows: [],
      rowCount: 0,
    });

    await expect(
      service.getApplication('authenticated-user-id'),
    ).rejects.toThrow(NotFoundException);

    expect(database.query).toHaveBeenCalledTimes(1);
    expect(database.query.mock.calls[0]?.[1]).toEqual([
      'authenticated-user-id',
    ]);
  });
  it('does not inspect or update roles, seller type, KYC, or approval state for eligibility', async () => {
    setEligibility(true);

    await service.isSellerApplicationEligible('authenticated-user-id');

    const query = database.query.mock.calls[0]?.[0] ?? '';
    expect(query).not.toMatch(
      /roles|user_roles|seller_type|kyc_status|onboarding_status|reviewed_by/i,
    );
  });

  it.each([
    ['APPROVE', 'SUBMITTED', 'APPROVED'],
    ['REJECT', 'SUBMITTED', 'REJECTED'],
    ['MORE_INFORMATION_REQUIRED', 'SUBMITTED', 'MORE_INFORMATION_REQUIRED'],
    ['START_REVIEW', 'SUBMITTED', 'UNDER_REVIEW'],
    ['APPROVE', 'UNDER_REVIEW', 'APPROVED'],
    ['REJECT', 'MORE_INFORMATION_REQUIRED', 'REJECTED'],
  ] as const)(
    'applies %s from %s and stores %s using the existing review fields',
    async (decision, currentStatus, nextStatus) => {
      const dto: ReviewSellerApplicationDto = {
        decision,
        reviewNote: 'Review note',
      };
      const reviewedAt = new Date('2026-10-03T11:00:00.000Z');
      transactionClient.query
        .mockResolvedValueOnce({
          rows: [{
            id: 'application-id',
            user_id: 'applicant-id',
            onboarding_status: currentStatus,
            business_registration_status: 'UNREGISTERED',
          }],
        });
      if (decision === 'APPROVE') {
        transactionClient.query.mockResolvedValueOnce({
          rows: [
            { document_type: 'IDENTITY_DOCUMENT' },
            { document_type: 'ADDRESS_PROOF' },
          ],
        });
      }
      transactionClient.query.mockResolvedValueOnce({
          rows: [{
            id: 'application-id',
            user_id: 'applicant-id',
            onboarding_status: nextStatus,
            reviewed_by: 'super-admin-id',
            reviewed_at: reviewedAt,
          }],
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 });

      const result = await service.reviewApplication(
        'application-id',
        'super-admin-id',
        dto,
      );

      expect(result).toMatchObject({
        id: 'application-id',
        onboarding_status: nextStatus,
        reviewed_by: 'super-admin-id',
        reviewed_at: reviewedAt,
      });
      const update = transactionClient.query.mock.calls.find(([sql]) =>
        String(sql).includes('UPDATE marketplace_sellers'),
      );
      expect(update?.[0]).toContain('reviewed_by = $2');
      expect(update?.[0]).toContain('reviewed_at = now()');
      expect(update?.[0]).not.toMatch(/kyc_status|seller_type|role|entitlement/i);
      expect(update?.[1]).toEqual([
        nextStatus,
        'super-admin-id',
        'application-id',
        currentStatus,
      ]);

      const historyInsert = transactionClient.query.mock.calls.find(([sql]) =>
        String(sql).includes('INSERT INTO seller_application_reviews'),
      );
      expect(historyInsert?.[0]).toContain(
        'INSERT INTO seller_application_reviews',
      );
      expect(historyInsert?.[1]).toEqual([
        'application-id',
        'super-admin-id',
        decision,
        'Review note',
      ]);

      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: 'super-admin-id',
          action: 'SELLER_APPLICATION_REVIEWED',
          resourceType: 'MARKETPLACE_SELLER_APPLICATION',
          resourceId: 'application-id',
          beforeData: { onboardingStatus: currentStatus },
          afterData: expect.objectContaining({
            onboardingStatus: nextStatus,
            reviewedBy: 'super-admin-id',
            decision,
          }),
          reason: 'Review note',
        }),
        transactionClient,
      );
    },
  );

  it.each([
    {
      registrationStatus: 'UNREGISTERED',
      acceptedTypes: ['IDENTITY_DOCUMENT'],
      missingType: 'ADDRESS_PROOF',
    },
    {
      registrationStatus: 'UNREGISTERED',
      acceptedTypes: ['ADDRESS_PROOF'],
      missingType: 'IDENTITY_DOCUMENT',
    },
    {
      registrationStatus: 'REGISTERED',
      acceptedTypes: ['IDENTITY_DOCUMENT', 'ADDRESS_PROOF'],
      missingType: 'CAC_CERTIFICATE',
    },
  ])(
    'blocks approval when required document $missingType is not accepted',
    async ({ registrationStatus, acceptedTypes, missingType }) => {
      transactionClient.query
        .mockResolvedValueOnce({
          rows: [{
            id: 'application-id',
            user_id: 'applicant-id',
            onboarding_status: 'SUBMITTED',
            business_registration_status: registrationStatus,
          }],
        })
        .mockResolvedValueOnce({
          rows: acceptedTypes.map((document_type) => ({ document_type })),
        });

      await expect(
        service.reviewApplication('application-id', 'super-admin-id', {
          decision: 'APPROVE',
        }),
      ).rejects.toThrow(
        `Cannot approve seller application until required documents are accepted: ${missingType}`,
      );

      expect(transactionClient.query).toHaveBeenCalledTimes(2);
      expect(audit.record).not.toHaveBeenCalled();
    },
  );

  it('does not audit or commit a review when history persistence fails', async () => {
    transactionClient.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'application-id',
          user_id: 'applicant-id',
          onboarding_status: 'SUBMITTED',
          business_registration_status: 'UNREGISTERED',
        }],
      })
      .mockResolvedValueOnce({
        rows: [
          { document_type: 'IDENTITY_DOCUMENT' },
          { document_type: 'ADDRESS_PROOF' },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{
          id: 'application-id',
          user_id: 'applicant-id',
          onboarding_status: 'APPROVED',
          reviewed_by: 'super-admin-id',
          reviewed_at: new Date('2026-10-03T11:00:00.000Z'),
        }],
      })
      .mockRejectedValueOnce(new Error('Review history insert failed'));

    await expect(
      service.reviewApplication('application-id', 'super-admin-id', {
        decision: 'APPROVE',
        reviewNote: 'Approved',
      }),
    ).rejects.toThrow('Review history insert failed');

    expect(transactionClient.query).toHaveBeenCalledTimes(4);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('does not review a nonexistent application', async () => {
    transactionClient.query.mockResolvedValueOnce({ rows: [] });

    await expect(
      service.reviewApplication('missing-id', 'super-admin-id', {
        decision: 'APPROVE',
      }),
    ).rejects.toThrow('Seller application not found');

    expect(transactionClient.query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it.each(['DRAFT', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const)(
    'rejects reviewing an application in terminal or non-reviewable %s status',
    async (status) => {
      transactionClient.query.mockResolvedValueOnce({
        rows: [{
          id: 'application-id',
          user_id: 'applicant-id',
          onboarding_status: status,
        }],
      });

      await expect(
        service.reviewApplication('application-id', 'super-admin-id', {
          decision: 'APPROVE',
        }),
      ).rejects.toThrow('Cannot apply decision');

      expect(transactionClient.query).toHaveBeenCalledTimes(1);
      expect(audit.record).not.toHaveBeenCalled();
    },
  );

  it('prevents stale concurrent review updates and audits only successful changes', async () => {
    transactionClient.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'application-id',
          user_id: 'applicant-id',
          onboarding_status: 'SUBMITTED',
          business_registration_status: 'UNREGISTERED',
        }],
      })
      .mockResolvedValueOnce({
        rows: [
          { document_type: 'IDENTITY_DOCUMENT' },
          { document_type: 'ADDRESS_PROOF' },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      service.reviewApplication('application-id', 'super-admin-id', {
        decision: 'APPROVE',
      }),
    ).rejects.toThrow('Seller application changed while it was being reviewed');

    expect(audit.record).not.toHaveBeenCalled();
  });

  it('creates a seller location using the authenticated seller identity', async () => {
    database.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{
          id: 'location-id',
          seller_id: 'seller-id',
          location_name: 'Main Warehouse',
          contact_name: 'Seller Contact',
          contact_phone: '+2348012345678',
          address_line1: '10 Market Road',
          address_line2: null,
          city: 'Lagos',
          state_province: 'Lagos',
          postal_code: '100001',
          country_code: 'NG',
          latitude: 6.5244,
          longitude: 3.3792,
          is_default: true,
          enabled: true,
        }],
        rowCount: 1,
      });

    const result = await service.createSellerLocation('user-id', {
      locationName: 'Main Warehouse',
      contactName: 'Seller Contact',
      contactPhone: '+2348012345678',
      addressLine1: '10 Market Road',
      city: 'Lagos',
      stateProvince: 'Lagos',
      postalCode: '100001',
      countryCode: 'NG',
      latitude: 6.5244,
      longitude: 3.3792,
      isDefault: true,
    });

    expect(result).toMatchObject({
      id: 'location-id',
      seller_id: 'seller-id',
      location_name: 'Main Warehouse',
      country_code: 'NG',
      is_default: true,
      enabled: true,
    });

    expect(database.query).toHaveBeenCalledTimes(2);
    expect(database.query.mock.calls[0]?.[1]).toEqual(['user-id']);

    const insert = database.query.mock.calls[1]?.[0] ?? '';
    expect(insert).toContain(
      'INSERT INTO marketplace_seller_locations',
    );
    expect(database.query.mock.calls[1]?.[1]).toEqual([
      'seller-id',
      'Main Warehouse',
      'Seller Contact',
      '+2348012345678',
      '10 Market Road',
      null,
      'Lagos',
      'Lagos',
      '100001',
      'NG',
      6.5244,
      3.3792,
      true,
    ]);
  });

  it('lists only enabled locations belonging to the authenticated seller', async () => {
    database.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{
          id: 'location-id',
          seller_id: 'seller-id',
          location_name: 'Main Warehouse',
          city: 'Lagos',
          country_code: 'NG',
          is_default: true,
          enabled: true,
        }],
        rowCount: 1,
      });

    const result = await service.listSellerLocations('user-id');

    expect(result).toEqual([
      expect.objectContaining({
        id: 'location-id',
        seller_id: 'seller-id',
        location_name: 'Main Warehouse',
        is_default: true,
        enabled: true,
      }),
    ]);

    expect(database.query).toHaveBeenCalledTimes(2);
    expect(database.query.mock.calls[0]?.[1]).toEqual(['user-id']);

    const listQuery = database.query.mock.calls[1]?.[0] ?? '';
    expect(listQuery).toContain(
      'FROM marketplace_seller_locations',
    );
    expect(listQuery).toContain('WHERE seller_id = $1');
    expect(listQuery).toContain('AND enabled = true');
    expect(listQuery).toContain(
      'ORDER BY is_default DESC, created_at DESC, id',
    );
    expect(database.query.mock.calls[1]?.[1]).toEqual(['seller-id']);
  });


  it("retrieves order details and only the authenticated seller's items", async () => {
    database.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{
          id: 'order-id',
          order_number: '1001',
          status: 'PLACED',
          currency: 'NGN',
          subtotal_minor: '150000',
          delivery_fee_minor: '0',
          total_minor: '150000',
          item_count: '1',
          seller_total_minor: '125000',
          seller_delivery_fee_minor: '0',
          created_at: new Date('2026-10-08T10:00:00.000Z'),
          updated_at: new Date('2026-10-08T10:05:00.000Z'),
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{
          id: 'item-id',
          product_id: 'product-id',
          variant_id: 'variant-id',
          quantity: 2,
          unit_price_minor: '62500',
          line_total_minor: '125000',
          currency: 'NGN',
          product_name_snapshot: 'Example Shoes',
          product_description_snapshot: 'Black running shoes',
          seller_name_snapshot: 'Example Store',
          sku_snapshot: 'SHOE-BLK-42',
          variant_description_snapshot: [{ name: 'Size', value: '42' }],
        }],
        rowCount: 1,
      });

    const result = await service.getSellerOrder('user-id', 'order-id');

    expect(result).toEqual(expect.objectContaining({
      id: 'order-id',
      orderNumber: '1001',
      status: 'PLACED',
      itemCount: 1,
      sellerTotalMinor: 125000,
      items: [expect.objectContaining({
        id: 'item-id',
        productId: 'product-id',
        variantId: 'variant-id',
        productName: 'Example Shoes',
        productDescription: 'Black running shoes',
        sellerName: 'Example Store',
        sku: 'SHOE-BLK-42',
        variantDescription: [{ name: 'Size', value: '42' }],
        quantity: 2,
        unitPriceMinor: 62500,
        lineTotalMinor: 125000,
        currency: 'NGN',
      })],
    }));

    expect(database.query).toHaveBeenCalledTimes(3);
    expect(database.query.mock.calls[0]?.[1]).toEqual(['user-id']);
    expect(database.query.mock.calls[1]?.[1]).toEqual(['seller-id', 'order-id']);

    const itemsQuery = database.query.mock.calls[2]?.[0] ?? '';
    expect(itemsQuery).toContain('FROM marketplace_order_items');
    expect(itemsQuery).toContain('WHERE order_id = $1');
    expect(itemsQuery).toContain('AND seller_id = $2');
    expect(database.query.mock.calls[2]?.[1]).toEqual(['order-id', 'seller-id']);
  });

  it('does not retrieve items when the order does not belong to the seller', async () => {
    database.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [],
        rowCount: 0,
      });

    await expect(
      service.getSellerOrder('user-id', 'another-order-id'),
    ).rejects.toThrow('Seller order not found');

    expect(database.query).toHaveBeenCalledTimes(2);
    expect(database.query.mock.calls[1]?.[1]).toEqual([
      'seller-id',
      'another-order-id',
    ]);
  });

  it('lists orders containing the authenticated seller items', async () => {
    database.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-id',
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{
          id: 'order-id',
          order_number: '1001',
          status: 'PLACED',
          currency: 'NGN',
          subtotal_minor: '150000',
          delivery_fee_minor: '0',
          total_minor: '150000',
          item_count: '2',
          seller_total_minor: '125000',
          seller_delivery_fee_minor: '0',
          created_at: new Date('2026-10-08T10:00:00.000Z'),
          updated_at: new Date('2026-10-08T10:05:00.000Z'),
        }],
        rowCount: 1,
      });

    const result = await service.listSellerOrders('user-id');

    expect(result).toEqual([
      expect.objectContaining({
        id: 'order-id',
        orderNumber: '1001',
        status: 'PLACED',
        currency: 'NGN',
        subtotalMinor: 150000,
        totalMinor: 150000,
        itemCount: 2,
        sellerTotalMinor: 125000,
      }),
    ]);

    expect(result[0]).not.toHaveProperty('customerId');
    expect(database.query).toHaveBeenCalledTimes(2);
    expect(database.query.mock.calls[0]?.[1]).toEqual(['user-id']);

    const listQuery = database.query.mock.calls[1]?.[0] ?? '';
    expect(listQuery).toContain('FROM marketplace_orders o');
    expect(listQuery).toContain('AS seller_total_minor');
    expect(listQuery).toContain('JOIN marketplace_order_items item');
    expect(listQuery).toContain('item.seller_id = $1');
    expect(database.query.mock.calls[1]?.[1]).toEqual(['seller-id']);
  });

  it('retrieves an application and its document metadata by ID', async () => {
    const application = { id: 'application-id', business_name: 'Example Business' };
    const document = { id: 'document-id', document_type: 'IDENTITY_DOCUMENT' };

    database.query
      .mockResolvedValueOnce({ rows: [application], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [document], rowCount: 1 });

    await expect(service.getApplicationById('application-id')).resolves.toEqual({
      ...application,
      documents: [document],
    });

    expect(database.query).toHaveBeenCalledTimes(2);
    expect(database.query.mock.calls[0]?.[1]).toEqual(['application-id']);
    expect(database.query.mock.calls[1]?.[1]).toEqual(['application-id']);
    expect(database.query.mock.calls[1]?.[0]).not.toContain('storage_key');
  });

  it('returns not found for an unknown application ID', async () => {
    await expect(
      service.getApplicationById('missing-id'),
    ).rejects.toThrow(NotFoundException);

    expect(database.query).toHaveBeenCalledTimes(1);
  });

  it('lists seller products with category, stock, and variant summary data', async () => {
    const product = {
      id: 'product-id',
      category_name: 'Electronics',
      on_hand_quantity: '8',
      reserved_quantity: '2',
      variant_count: '3',
      variant_price_ranges: [{
        currency: 'NGN',
        minPriceMinor: '10000',
        maxPriceMinor: '25000',
      }],
    };
    database.query.mockResolvedValueOnce({ rows: [product], rowCount: 1 });

    await expect(service.listSellerProducts('user-id')).resolves.toEqual([product]);

    const query = String(database.query.mock.calls[0]?.[0]);
    expect(query).toContain('category.name AS category_name');
    expect(query).toContain('on_hand_quantity');
    expect(query).toContain('reserved_quantity');
    expect(query).toContain('variant_count');
    expect(query).toContain('variant_price_ranges');
    expect(query).toContain('MIN(price_minor)');
    expect(database.query.mock.calls[0]?.[1]).toEqual(['user-id']);
  });

  it('includes variant specifications and stock in Super Admin product listings', async () => {
    const product = {
      id: 'product-id',
      name: 'Variant product',
      variants: [{
        sku: 'SKU-SIZE-42',
        priceMinor: '25000',
        currency: 'NGN',
        enabled: true,
        onHandQuantity: 4,
        attributeValues: [{ attributeName: 'Size', value: '42' }],
      }],
    };
    database.query
      .mockResolvedValueOnce({ rows: [{ total: '1' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [product], rowCount: 1 });

    await expect(
      service.listAdminProducts({ page: 2, limit: 10, status: 'PENDING' }),
    ).resolves.toMatchObject({
      items: [product],
      total: 1,
      page: 2,
      limit: 10,
    });

    const query = String(database.query.mock.calls[1]?.[0]);
    expect(query).toContain("'sku', variant.sku");
    expect(query).toContain("'onHandQuantity'");
    expect(query).toContain("'attributeName', attribute.name");
    expect(database.query.mock.calls[1]?.[1]).toEqual([
      'PENDING',
      null,
      null,
      10,
      10,
    ]);
  });

  it('submits an eligible seller product to moderation without publishing it', async () => {
    transactionClient.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'product-id',
          category_id: 'category-id',
          status: 'DRAFT',
          enabled: false,
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
          risk_status: 'NORMAL',
          category_enabled: true,
          has_base_price: true,
          has_valid_variant_price: false,
        }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ id: 'product-id', status: 'SUBMITTED', enabled: false }],
      });

    await expect(
      service.submitSellerProductForReview('user-id', 'product-id'),
    ).resolves.toEqual({
      id: 'product-id',
      status: 'SUBMITTED',
      enabled: false,
    });

    expect(String(transactionClient.query.mock.calls[2]?.[0])).toContain(
      "SET status = 'SUBMITTED'",
    );
    expect(String(transactionClient.query.mock.calls[2]?.[0])).toContain(
      'review_note = NULL',
    );
    const attributeValidationQuery = String(
      transactionClient.query.mock.calls[1]?.[0],
    );
    expect(attributeValidationQuery).toContain("WHEN 'TEXT' THEN");
    expect(attributeValidationQuery).not.toContain('allowed_value');
    expect(attributeValidationQuery).not.toContain('matching_count');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'MARKETPLACE_PRODUCT_SUBMITTED' }),
      transactionClient,
    );
  });

  it('prevents submission until required attributes are completed', async () => {
    transactionClient.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'product-id',
          category_id: 'category-id',
          status: 'DRAFT',
          enabled: false,
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
          risk_status: 'NORMAL',
          category_enabled: true,
          has_base_price: true,
          has_valid_variant_price: false,
        }],
      })
      .mockResolvedValueOnce({ rows: [{ name: 'Color' }] });

    await expect(
      service.submitSellerProductForReview('user-id', 'product-id'),
    ).rejects.toThrow('Complete or correct these product attributes before review: Color');
    expect(transactionClient.query).toHaveBeenCalledTimes(2);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('prevents submitting enabled variants without defining attributes or inventory', async () => {
    transactionClient.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'product-id',
          category_id: 'category-id',
          status: 'DRAFT',
          enabled: false,
          onboarding_status: 'APPROVED',
          kyc_status: 'VERIFIED',
          risk_status: 'NORMAL',
          category_enabled: true,
          has_base_price: false,
          has_valid_variant_price: true,
          has_variants: true,
        }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ sku: 'SKU-INCOMPLETE' }] });

    await expect(
      service.submitSellerProductForReview('user-id', 'product-id'),
    ).rejects.toThrow('SKU-INCOMPLETE');
    expect(transactionClient.query.mock.calls[2]?.[0]).toContain(
      'attribute.variant_defining = true',
    );
    expect(transactionClient.query.mock.calls[2]?.[0]).toContain(
      'marketplace_product_inventory',
    );
    expect(transactionClient.query).toHaveBeenCalledTimes(3);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it.each([
    [{ onboarding_status: 'UNDER_REVIEW' }, ForbiddenException],
    [{ kyc_status: 'PENDING' }, ForbiddenException],
    [{ risk_status: 'RESTRICTED' }, ForbiddenException],
    [{ status: 'LIVE' }, ConflictException],
    [{ category_enabled: false }, ConflictException],
    [{ has_base_price: false }, ConflictException],
  ])('blocks product submission when seller or product gates fail', async (changes, exception) => {
    transactionClient.query.mockResolvedValueOnce({
      rows: [{
        id: 'product-id',
        status: 'DRAFT',
        enabled: false,
        onboarding_status: 'APPROVED',
        kyc_status: 'VERIFIED',
        risk_status: 'NORMAL',
        category_enabled: true,
        has_base_price: true,
        has_valid_variant_price: false,
        ...changes,
      }],
    });

    await expect(
      service.submitSellerProductForReview('user-id', 'product-id'),
    ).rejects.toThrow(exception);
    expect(transactionClient.query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

});
