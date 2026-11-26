import {
  ForbiddenException,
  RequestMethod,
  UnauthorizedException,
} from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { validate } from 'class-validator';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from '../src/common/auth/jwt-auth.guard';
import {
  IS_PUBLIC_KEY,
  ROLES_KEY,
} from '../src/common/auth/auth.decorators';
import { FEATURE_KEY } from '../src/common/features/feature.decorator';
import { RolesGuard } from '../src/common/auth/roles.guard';
import { SellerController } from '../src/modules/sellers/seller.controller';
import { FindAdminProductsDto } from '../src/modules/sellers/dto/find-admin-products.dto';
import { ReviewSellerApplicationDto } from '../src/modules/sellers/seller.dtos';
import { ReviewMarketplaceProductDto } from '../src/modules/sellers/dto/review-marketplace-product.dto';

describe('Seller application review endpoint', () => {
  const reviewApplication = SellerController.prototype.reviewApplication;

  it('requires JWT authentication, SUPER_ADMIN, and the seller-stores feature', () => {
    const reflector = new Reflector();
    expect(reflector.get(IS_PUBLIC_KEY, reviewApplication)).toBeUndefined();
    expect(reflector.get(ROLES_KEY, reviewApplication)).toEqual([
      'SUPER_ADMIN',
    ]);
    expect(reflector.get(FEATURE_KEY, reviewApplication)).toBe(
      'SELLER_STORES_ENABLED',
    );
  });

  describe('Super Admin product verification endpoints', () => {
    it('restricts moderation and the verification queue to Super Admins', () => {
      const reflector = new Reflector();
      expect(reflector.get(ROLES_KEY, SellerController.prototype.moderateProduct))
        .toEqual(['SUPER_ADMIN']);
      expect(reflector.get(ROLES_KEY, SellerController.prototype.listAdminProducts))
        .toEqual(['SUPER_ADMIN']);
      expect(reflector.get(FEATURE_KEY, SellerController.prototype.moderateProduct))
        .toBe('MARKETPLACE_ENABLED');
    });

    it('registers the admin product queue as a Super Admin GET endpoint', () => {
      const handler = SellerController.prototype.listAdminProducts;
      const reflector = new Reflector();

      expect(reflector.get(PATH_METADATA, handler)).toBe('admin/products');
      expect(reflector.get(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
      expect(reflector.get(PATH_METADATA, SellerController)).toBe('sellers');
      expect(reflector.get(ROLES_KEY, handler)).toEqual(['SUPER_ADMIN']);
      expect(reflector.get(FEATURE_KEY, handler)).toBe('MARKETPLACE_ENABLED');
    });

    it('denies SELLER and CUSTOMER roles and allows SUPER_ADMIN on the product queue', () => {
      const guard = new RolesGuard(new Reflector());
      const handler = SellerController.prototype.listAdminProducts;
      const contextFor = (roles: string[]) =>
        ({
          getHandler: () => handler,
          getClass: () => SellerController,
          switchToHttp: () => ({
            getRequest: () => ({ user: { roles } }),
          }),
        }) as never;

      expect(() => guard.canActivate(contextFor(['SELLER']))).toThrow(
        ForbiddenException,
      );
      expect(() => guard.canActivate(contextFor(['CUSTOMER']))).toThrow(
        ForbiddenException,
      );
      expect(guard.canActivate(contextFor(['SUPER_ADMIN']))).toBe(true);
    });

    it('returns the paginated service result from the admin product endpoint', async () => {
      const result = { items: [], total: 0, page: 1, limit: 20 };
      const sellers = {
        listAdminProducts: jest.fn().mockResolvedValue(result),
      };
      const controller = new SellerController(sellers as never, {} as never);
      const dto = Object.assign(new FindAdminProductsDto(), {
        page: 1,
        limit: 20,
      });

      await expect(controller.listAdminProducts(dto)).resolves.toBe(result);
      expect(sellers.listAdminProducts).toHaveBeenCalledWith(dto);
    });

    it('requires a non-empty reason when rejecting a product', async () => {
      const missing = Object.assign(new ReviewMarketplaceProductDto(), {
        decision: 'REJECT',
      });
      const whitespace = Object.assign(new ReviewMarketplaceProductDto(), {
        decision: 'REJECT',
        reviewNote: '   ',
      });
      const valid = Object.assign(new ReviewMarketplaceProductDto(), {
        decision: 'REJECT',
        reviewNote: 'Image does not match product',
      });
      expect(await validate(missing)).toEqual(expect.arrayContaining([
        expect.objectContaining({ property: 'reviewNote' }),
      ]));
      expect(await validate(whitespace)).toEqual(expect.arrayContaining([
        expect.objectContaining({ property: 'reviewNote' }),
      ]));
      expect(await validate(valid)).toHaveLength(0);
    });
  });

  it('keeps unauthenticated review requests blocked by the existing JWT guard', async () => {
    const guard = new JwtAuthGuard(
      new Reflector(),
      { verifyAsync: jest.fn() } as never,
      { getOrThrow: jest.fn() } as never,
    );
    const context = {
      getHandler: () => reviewApplication,
      getClass: () => SellerController,
      switchToHttp: () => ({
        getRequest: () => ({ headers: {} }),
      }),
    } as never;

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('allows only SUPER_ADMIN through the existing roles guard', () => {
    const reflector = new Reflector();
    const guard = new RolesGuard(reflector);
    const contextFor = (roles: string[]) =>
      ({
        getHandler: () => reviewApplication,
        getClass: () => SellerController,
        switchToHttp: () => ({
          getRequest: () => ({ user: { roles } }),
        }),
      }) as never;

    expect(() => guard.canActivate(contextFor(['CUSTOMER']))).toThrow(
      'Insufficient permissions',
    );
    expect(guard.canActivate(contextFor(['SUPER_ADMIN']))).toBe(true);
  });

  it('passes reviewer identity from authenticated context, not request properties', async () => {
    const sellers = {
      reviewApplication: jest.fn().mockResolvedValue({ id: 'application-id' }),
    };
    const controller = new SellerController(sellers as never, {} as never);
    const dto = Object.assign(new ReviewSellerApplicationDto(), {
      decision: 'APPROVE' as const,
      reviewerId: 'attacker-controlled-id',
      reviewedAt: '2000-01-01T00:00:00.000Z',
      kycStatus: 'VERIFIED',
      sellerType: 'DISTRIBUTOR',
      role: 'SUPER_ADMIN',
      entitlementStatus: 'ACTIVE',
    });

    await controller.reviewApplication(
      'application-id',
      {
        id: 'authenticated-super-admin',
        email: null,
        phone: null,
        roles: ['SUPER_ADMIN'],
      },
      dto,
    );

    expect(sellers.reviewApplication).toHaveBeenCalledWith(
      'application-id',
      'authenticated-super-admin',
      dto,
    );
  });

  it('rejects client attempts to provide reviewer, timestamp, KYC, seller type, role, or entitlement fields', async () => {
    const request = Object.assign(new ReviewSellerApplicationDto(), {
      decision: 'APPROVE',
      reviewerId: 'client-reviewer',
      reviewedAt: '2000-01-01T00:00:00.000Z',
      kycStatus: 'VERIFIED',
      sellerType: 'DISTRIBUTOR',
      role: 'SUPER_ADMIN',
      entitlementStatus: 'ACTIVE',
    });

    const errors = await validate(request, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining([
        'reviewerId',
        'reviewedAt',
        'kycStatus',
        'sellerType',
        'role',
        'entitlementStatus',
      ]),
    );
  });
});
