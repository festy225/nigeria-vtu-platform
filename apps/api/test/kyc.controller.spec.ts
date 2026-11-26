import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from '../src/common/auth/jwt-auth.guard';
import { IS_PUBLIC_KEY, ROLES_KEY } from '../src/common/auth/auth.decorators';
import { RolesGuard } from '../src/common/auth/roles.guard';
import { KycController } from '../src/modules/kyc/kyc.controller';
import { KycAdminController, KycSellerDocumentsController } from '../src/modules/kyc/kyc-documents.controller';
import { KycDetailsDto } from '../src/modules/kyc/kyc.dto';
import { validate } from 'class-validator';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

describe('KycController', () => {
  const initiateHandler = KycController.prototype.initiate.bind(KycController.prototype);
  const statusHandler = KycController.prototype.getStatus.bind(KycController.prototype);

  it('keeps seller KYC endpoints behind the global JWT guard', () => {
    const reflector = new Reflector();
    expect(reflector.get(IS_PUBLIC_KEY, initiateHandler)).toBeUndefined();
    expect(reflector.get(IS_PUBLIC_KEY, statusHandler)).toBeUndefined();
  });

  it('allows authenticated approved sellers into onboarding without requiring the SELLER role', () => {
    const reflector = new Reflector();
    expect(reflector.get(ROLES_KEY, KycController)).toBeUndefined();
    expect(reflector.get(ROLES_KEY, KycSellerDocumentsController)).toBeUndefined();
    expect(reflector.get(IS_PUBLIC_KEY, KycSellerDocumentsController)).toBeUndefined();
    expect(reflector.get(ROLES_KEY, KycAdminController)).toEqual(['SUPER_ADMIN']);
  });

  it('accepts basic identity and address information without a BVN field', async () => {
    const dto = Object.assign(new KycDetailsDto(), {
      legalName: 'Seller Example',
      identityDocumentType: 'Passport',
      addressLine: '10 Market Street',
      city: 'Lagos',
      stateProvince: 'Lagos',
      countryCode: 'NG',
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto).not.toHaveProperty('bvn');
  });

  it('blocks unauthenticated KYC initiation with the existing JWT guard', async () => {
    const guard = new JwtAuthGuard(
      new Reflector(),
      { verifyAsync: jest.fn() } as never,
      { getOrThrow: jest.fn() } as never,
    );
    const context = {
      getHandler: () => initiateHandler,
      getClass: () => KycController,
      switchToHttp: () => ({
        getRequest: () => ({ headers: {} }),
      }),
    } as never;

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('does not accept seller or user IDs and returns no provider reference', async () => {
    const kyc = {
      startForApprovedSeller: jest.fn().mockResolvedValue({
        id: 'verification-id',
        userId: 'authenticated-user',
        sellerId: 'seller-id',
        status: 'PENDING',
        providerReference: 'internal-provider-reference',
        submittedAt: null,
        verifiedAt: null,
        createdAt: new Date('2026-10-03T10:00:00.000Z'),
        updatedAt: new Date('2026-10-03T10:00:00.000Z'),
      }),
    };
    const controller = new KycController(kyc as never);

    const result = await controller.initiate({
      id: 'authenticated-user',
      email: null,
      phone: null,
      roles: ['CUSTOMER'],
    });

    expect(kyc.startForApprovedSeller).toHaveBeenCalledWith(
      'authenticated-user',
    );
    expect(result).toMatchObject({
      id: 'verification-id',
      status: 'PENDING',
    });
    expect(result).not.toHaveProperty('userId');
    expect(result).not.toHaveProperty('sellerId');
    expect(result).not.toHaveProperty('providerReference');
  });

  it('scopes KYC status lookup to the authenticated account', async () => {
    const kyc = {
      getForAuthenticatedUser: jest.fn().mockResolvedValue({
        id: 'verification-id',
        userId: 'authenticated-user',
        sellerId: 'seller-id',
        status: 'IN_REVIEW',
        providerReference: 'internal-provider-reference',
        submittedAt: new Date('2026-10-03T10:00:00.000Z'),
        verifiedAt: null,
        createdAt: new Date('2026-10-03T10:00:00.000Z'),
        updatedAt: new Date('2026-10-03T10:00:00.000Z'),
      }),
    };
    const controller = new KycController(kyc as never);

    const result = await controller.getStatus({
      id: 'authenticated-user',
      email: null,
      phone: null,
      roles: ['CUSTOMER'],
    });

    expect(kyc.getForAuthenticatedUser).toHaveBeenCalledWith(
      'authenticated-user',
    );
    expect(result.status).toBe('IN_REVIEW');
    expect(result).not.toHaveProperty('providerReference');
  });

  it('requires SUPER_ADMIN to use the admin KYC document download workflow', () => {
    const reflector = new Reflector();
    const guard = new RolesGuard(reflector);
    const contextFor = (roles: string[]) =>
      ({
        getHandler: () => KycAdminController.prototype.downloadDocument,
        getClass: () => KycAdminController,
        switchToHttp: () => ({
          getRequest: () => ({ user: { id: 'user-1', roles } }),
        }),
      }) as unknown as ExecutionContext;

    for (const roleSet of [['SELLER'], ['CUSTOMER'], ['ADMIN']]) {
      expect(() => guard.canActivate(contextFor(roleSet))).toThrow(
        ForbiddenException,
      );
    }
    expect(guard.canActivate(contextFor(['SUPER_ADMIN']))).toBe(true);
  });

  it('keeps seller-facing KYC upload and status without a download control', async () => {
    const page = await readFile(
      join(__dirname, '../../web/src/app/dashboard/business/seller/kyc/page.tsx'),
      'utf8',
    );
    expect(page).not.toMatch(/>\s*Download\s*<|downloadDocument|downloadSellerKycDocument/i);
    expect(page).toContain('uploadSellerKycDocument');
    expect(page).toContain('original_filename');
    expect(page).toContain('verification_status');
  });

  it('refreshes seller access before navigating to the actual Seller Dashboard route', async () => {
    const page = await readFile(
      join(__dirname, '../../web/src/app/dashboard/business/seller/kyc/page.tsx'),
      'utf8',
    );
    const applicationPage = await readFile(
      join(__dirname, '../../web/src/app/dashboard/business/seller/page.tsx'),
      'utf8',
    );
    const guard = await readFile(
      join(__dirname, '../../web/src/components/protected-route.tsx'),
      'utf8',
    );

    expect(page).toMatch(
      /await refreshUser\(\);\s*router\.push\('\/dashboard\/business\/seller\/dashboard'\)/,
    );
    expect(applicationPage).toMatch(
      /await refreshUser\(\);\s*router\.push\('\/dashboard\/business\/seller\/dashboard'\)/,
    );
    expect(guard).toContain("roles.includes('SELLER')");
    expect(guard).toContain("'/dashboard/business/seller'");
    expect(guard).toContain('hasRole(...roles)');
  });
});
