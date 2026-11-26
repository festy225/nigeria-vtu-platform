import {
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { SellerService } from '../src/modules/sellers/seller.service';
import type { ReviewMarketplaceProductDto } from '../src/modules/sellers/dto/review-marketplace-product.dto';

type QueryResult = {
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
};

type QueryFunction = (
  query: string,
  values?: unknown[],
) => Promise<QueryResult>;

describe('SellerService marketplace product moderation', () => {
  const transactionClient = {
    query: jest.fn<ReturnType<QueryFunction>, Parameters<QueryFunction>>(),
  };

  const database = {
    withTransaction: jest.fn(
      (work: (client: typeof transactionClient) => unknown) =>
        work(transactionClient),
    ),
  };

  const audit = { record: jest.fn() };
  const verification = { requireReverification: jest.fn() };
  const service = new SellerService(
    database as never,
    audit as never,
    verification as never,
  );

  const product = (overrides: Record<string, unknown> = {}) => ({
    id: 'product-id',
    category_id: 'category-id',
    status: 'SUBMITTED',
    enabled: false,
    onboarding_status: 'APPROVED',
    kyc_status: 'VERIFIED',
    risk_status: 'NORMAL',
    category_enabled: true,
    has_base_price: true,
    has_valid_variant_price: false,
    reviewed_by: null,
    ...overrides,
  });

  const moderate = (
    decision: ReviewMarketplaceProductDto['decision'],
    reviewNote?: string,
  ) =>
    service.moderateProduct('product-id', 'admin-id', {
      decision,
      reviewNote,
    });

  beforeEach(() => {
    transactionClient.query.mockReset();
    database.withTransaction.mockReset().mockImplementation(
      (work: (client: typeof transactionClient) => unknown) =>
        work(transactionClient),
    );
    audit.record.mockReset().mockResolvedValue(undefined);
    verification.requireReverification.mockReset().mockResolvedValue(false);
  });

  it('moves a submitted product into review and records the audit event', async () => {
    transactionClient.query
      .mockResolvedValueOnce({ rows: [product()], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ id: 'product-id', status: 'UNDER_REVIEW', enabled: false }],
        rowCount: 1,
      });

    await expect(moderate('START_REVIEW', '  Check product details  ')).resolves.toEqual({
      id: 'product-id',
      status: 'UNDER_REVIEW',
      enabled: false,
    });

    expect(transactionClient.query).toHaveBeenCalledTimes(2);
    expect(transactionClient.query.mock.calls[1]?.[1]).toEqual([
      'UNDER_REVIEW', false, 'product-id', 'SUBMITTED', 'START_REVIEW',
      'Check product details', 'admin-id',
    ]);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin-id',
        action: 'MARKETPLACE_PRODUCT_MODERATED',
        resourceType: 'MARKETPLACE_PRODUCT',
        resourceId: 'product-id',
        reason: 'Check product details',
      }),
      transactionClient,
    );
  });

  it('publishes an approved product with valid variant pricing', async () => {
    transactionClient.query
      .mockResolvedValueOnce({
        rows: [product({
          status: 'APPROVED',
          has_base_price: false,
          has_valid_variant_price: true,
          reviewed_by: 'admin-id',
        })],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({
        rows: [{ id: 'product-id', status: 'LIVE', enabled: true }],
        rowCount: 1,
      });

    await expect(moderate('PUBLISH')).resolves.toEqual({
      id: 'product-id',
      status: 'LIVE',
      enabled: true,
    });

    expect(transactionClient.query.mock.calls[2]?.[1]).toEqual([
      'LIVE', true, 'product-id', 'APPROVED', 'PUBLISH', null, 'admin-id',
    ]);
    expect(audit.record).toHaveBeenCalledTimes(1);
  });

  it('rejects publication when seller eligibility requirements fail', async () => {
    transactionClient.query.mockResolvedValueOnce({
      rows: [product({ status: 'APPROVED', kyc_status: 'PENDING' })],
      rowCount: 1,
    });

    await expect(moderate('PUBLISH')).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(transactionClient.query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('approves a pending product, records the reviewer, and notifies its seller', async () => {
    transactionClient.query
      .mockResolvedValueOnce({ rows: [product()], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({
        rows: [{ id: 'product-id', status: 'APPROVED', enabled: false }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [{ user_id: 'seller-user-id' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await expect(moderate('APPROVE')).resolves.toEqual({
      id: 'product-id',
      status: 'APPROVED',
      enabled: false,
    });

    expect(transactionClient.query.mock.calls[2]?.[1]).toEqual([
      'APPROVED', false, 'product-id', 'SUBMITTED', 'APPROVE', null, 'admin-id',
    ]);
    expect(transactionClient.query.mock.calls[4]?.[1]).toEqual([
      'seller-user-id',
      'Product approved',
      'Your product passed Super Admin verification.',
      JSON.stringify({
        productId: 'product-id',
        status: 'APPROVED',
        rejectionReason: null,
      }),
    ]);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: 'admin-id' }),
      transactionClient,
    );
  });

  it('requires and persists a rejection reason and notifies the seller', async () => {
    await expect(moderate('REJECT', '  ')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(transactionClient.query).not.toHaveBeenCalled();

    transactionClient.query
      .mockResolvedValueOnce({ rows: [product()], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ id: 'product-id', status: 'REJECTED', enabled: false }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [{ user_id: 'seller-user-id' }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await expect(moderate('REJECT', '  Missing compliance label  ')).resolves.toMatchObject({
      status: 'REJECTED',
      enabled: false,
    });

    expect(transactionClient.query.mock.calls[1]?.[1]).toEqual([
      'REJECTED', false, 'product-id', 'SUBMITTED', 'REJECT',
      'Missing compliance label', 'admin-id',
    ]);
    expect(transactionClient.query.mock.calls[3]?.[1]?.[2]).toContain(
      'Missing compliance label',
    );
  });

  it('refuses approval until required product attributes are complete', async () => {
    transactionClient.query
      .mockResolvedValueOnce({ rows: [product()], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ name: 'Color' }], rowCount: 1 });

    await expect(moderate('APPROVE')).rejects.toThrow(
      'Complete or correct these product attributes before review: Color',
    );
    expect(transactionClient.query).toHaveBeenCalledTimes(2);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('prevents publishing products that do not have a recorded Super Admin approval', async () => {
    transactionClient.query.mockResolvedValueOnce({
      rows: [product({ status: 'APPROVED' })],
      rowCount: 1,
    });

    await expect(moderate('PUBLISH')).rejects.toBeInstanceOf(ConflictException);
    expect(transactionClient.query).toHaveBeenCalledTimes(1);
  });

  it('rejects a decision that is not allowed for the current status', async () => {
    transactionClient.query.mockResolvedValueOnce({
      rows: [product({ status: 'SUBMITTED' })],
      rowCount: 1,
    });

    await expect(moderate('PUBLISH')).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(transactionClient.query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('returns not found when the product does not exist', async () => {
    transactionClient.query.mockResolvedValueOnce({
      rows: [],
      rowCount: 0,
    });

    await expect(moderate('APPROVE')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    expect(transactionClient.query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('rejects publication when the category is disabled', async () => {
    transactionClient.query.mockResolvedValueOnce({
      rows: [product({ status: 'APPROVED', category_enabled: false })],
      rowCount: 1,
    });

    await expect(moderate('PUBLISH')).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(transactionClient.query).toHaveBeenCalledTimes(1);
    expect(audit.record).not.toHaveBeenCalled();
  });
});