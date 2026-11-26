import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { AuthService } from '../src/modules/auth/auth.service';

describe('AuthService', () => {
  const db = { withTransaction: jest.fn(), query: jest.fn() };
  const jwt = { signAsync: jest.fn().mockResolvedValue('access-token') };
  const config = { getOrThrow: jest.fn().mockReturnValue('test-secret'), get: jest.fn((key: string, fallback: string) => fallback) };
  beforeEach(() => jest.clearAllMocks());

  it('issues access and refresh tokens for a valid session', async () => {
    db.query.mockResolvedValue({ rows: [] });
    const service = new AuthService(db as never, jwt as never, config as never);
    const result = await service.issueSession({ id: 'u1', email: 'a@example.com', phone: null, roles: ['CUSTOMER'] }, { headers: {}, ip: '127.0.0.1' } as never);
    expect(result.accessToken).toBe('access-token');
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(db.query).toHaveBeenCalled();
  });
  it('loads current seller roles from the database for authenticated users', async () => {
    db.query.mockResolvedValue({
      rows: [{
        id: 'u1',
        email: 'seller@example.com',
        phone: null,
        status: 'ACTIVE',
        roles: ['CUSTOMER', 'SELLER'],
      }],
    });

    const service = new AuthService(db as never, jwt as never, config as never);

    await expect(service.currentUser('u1')).resolves.toEqual({
      id: 'u1',
      email: 'seller@example.com',
      phone: null,
      roles: ['CUSTOMER', 'SELLER'],
    });
  });
  it('preserves customer-only roles when loading the current user', async () => {
    db.query.mockResolvedValue({
      rows: [{
        id: 'u2',
        email: 'customer@example.com',
        phone: null,
        status: 'ACTIVE',
        roles: ['CUSTOMER'],
      }],
    });

    const service = new AuthService(db as never, jwt as never, config as never);

    await expect(service.currentUser('u2')).resolves.toEqual({
      id: 'u2',
      email: 'customer@example.com',
      phone: null,
      roles: ['CUSTOMER'],
    });
  });
  it('refreshes the session with the user current database roles', async () => {
    db.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'old-session',
          user_id: 'u1',
          refresh_token_hash: 'stored-hash',
          expires_at: new Date(Date.now() + 60_000),
          revoked_at: null,
          email: 'a@example.com',
          phone: null,
          roles: ['CUSTOMER', 'SELLER'],
        }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const service = new AuthService(db as never, jwt as never, config as never);
    const request = { headers: {}, ip: '127.0.0.1' } as never;

    const result = await service.refresh('old-refresh-token', request);

    expect(result.user.roles).toEqual(['CUSTOMER', 'SELLER']);
    expect(result.accessToken).toBe('access-token');
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(jwt.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        sub: 'u1',
        roles: ['CUSTOMER', 'SELLER'],
      }),
      expect.any(Object),
    );
    expect(db.query).toHaveBeenCalledTimes(3);
    expect(db.query.mock.calls[1][0]).toContain('revoked_at');
  });

  it('restores both CUSTOMER and SELLER roles when the user logs in again', async () => {
    db.query
      .mockResolvedValueOnce({
        rows: [{
          id: 'seller-user',
          email: 'seller@example.com',
          phone: null,
          password_hash: await bcrypt.hash('correct-password', 4),
          status: 'ACTIVE',
          roles: ['CUSTOMER', 'SELLER'],
        }],
      })
      .mockResolvedValueOnce({ rows: [] });

    const service = new AuthService(db as never, jwt as never, config as never);
    const result = await service.login(
      'seller@example.com',
      'correct-password',
      { headers: {}, ip: '127.0.0.1' } as never,
    );

    expect(result.user.roles).toEqual(['CUSTOMER', 'SELLER']);
    expect(jwt.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({ roles: ['CUSTOMER', 'SELLER'] }),
      expect.any(Object),
    );
  });
});
