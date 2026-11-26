import 'reflect-metadata';
import { validate } from 'class-validator';
import { FindAdminProductsDto } from '../src/modules/sellers/dto/find-admin-products.dto';
import { SellerService } from '../src/modules/sellers/seller.service';

describe('SellerService admin marketplace product listing', () => {
  const database = {
    query: jest.fn(),
  };
  const service = new SellerService(
    database as never,
    {} as never,
    {} as never,
  );
  const categoryId = '22222222-2222-4222-8222-222222222222';
  const item = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Example product',
    image_url: 'https://example.test/product.jpg',
    submitted_at: new Date('2026-11-25T10:00:00Z'),
    status: 'SUBMITTED',
    review_note: null,
    seller_store_name: 'Example store',
    category_name: 'Accessories',
    price_minor: '1200',
    on_hand_quantity: '4',
    reserved_quantity: '1',
  };

  beforeEach(() => {
    database.query.mockReset();
  });

  it('paginates the pending queue and returns review data and metadata', async () => {
    const dto = Object.assign(new FindAdminProductsDto(), {
      page: 2,
      limit: 10,
      status: 'PENDING' as const,
      search: '  example  ',
      categoryId,
    });
    database.query
      .mockResolvedValueOnce({ rows: [{ total: '11' }] })
      .mockResolvedValueOnce({ rows: [item] });

    await expect(service.listAdminProducts(dto)).resolves.toEqual({
      items: [item],
      total: 11,
      page: 2,
      limit: 10,
    });

    const [countQuery, countValues] = database.query.mock.calls[0];
    const [itemsQuery, itemsValues] = database.query.mock.calls[1];
    expect(countQuery).toContain('COUNT(*)::text AS total');
    expect(countValues).toEqual(['PENDING', '%example%', categoryId]);
    expect(itemsQuery).toContain(
      "product.status IN ('SUBMITTED', 'UNDER_REVIEW')",
    );
    expect(itemsQuery).toContain('LIMIT $4 OFFSET $5');
    expect(itemsValues).toEqual([
      'PENDING',
      '%example%',
      categoryId,
      10,
      10,
    ]);
    expect(itemsQuery).toContain('submission.submitted_at');
    expect(itemsQuery).toContain('audit_logs');
  });

  it('supports every persisted product status and the existing status groups', async () => {
    const statuses = [
      'PENDING',
      'VERIFIED',
      'DRAFT',
      'SUBMITTED',
      'UNDER_REVIEW',
      'APPROVED',
      'LIVE',
      'REJECTED',
      'SUSPENDED',
    ] as const;

    for (const status of statuses) {
      const dto = Object.assign(new FindAdminProductsDto(), { status });
      expect(await validate(dto)).toHaveLength(0);
      database.query
        .mockResolvedValueOnce({ rows: [{ total: '0' }] })
        .mockResolvedValueOnce({ rows: [] });

      await expect(service.listAdminProducts(dto)).resolves.toMatchObject({
        items: [],
        total: 0,
      });
      expect(database.query.mock.calls.at(-2)?.[1]?.[0]).toBe(status);
    }

    const filterSql = String(database.query.mock.calls[0]?.[0]);
    expect(filterSql).toContain(
      "product.status IN ('APPROVED', 'LIVE')",
    );
    expect(filterSql).toContain(
      "product.status = 'APPROVED'",
    );
    expect(filterSql).toContain(
      "product.status = 'UNDER_REVIEW'",
    );
    expect(filterSql).toContain(
      "product.status = 'SUSPENDED'",
    );
  });

  it('returns an empty page with pagination metadata when no products match', async () => {
    const dto = Object.assign(new FindAdminProductsDto(), {
      page: 3,
      limit: 20,
      status: 'ALL' as const,
    });
    database.query
      .mockResolvedValueOnce({ rows: [{ total: '0' }] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(service.listAdminProducts(dto)).resolves.toEqual({
      items: [],
      total: 0,
      page: 3,
      limit: 20,
    });
    expect(database.query.mock.calls[0]?.[1]).toEqual([null, null, null]);
    expect(database.query.mock.calls[1]?.[1]).toEqual([
      null,
      null,
      null,
      20,
      40,
    ]);
  });
});
