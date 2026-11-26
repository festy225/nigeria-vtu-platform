import { api, ApiError } from '../../web/src/lib/api';

type MockResponseBody = {
  success: boolean;
  data?: unknown;
  message?: string;
  errors?: string[];
};

function response(status: number, body: MockResponseBody): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('authenticated API POST retry', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
  let fetchSpy: jest.SpyInstance;
  let windowDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    values.clear();
    values.set('vtu_access_token', 'expired-access-token');
    values.set('vtu_refresh_token', 'valid-refresh-token');
    values.set(
      'vtu_user',
      JSON.stringify({ id: 'admin-id', roles: ['SUPER_ADMIN'] }),
    );
    windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { sessionStorage: storage },
    });
    fetchSpy = jest.spyOn(globalThis, 'fetch');

    let attributeRequests = 0;
    fetchSpy.mockImplementation(async (input: RequestInfo | URL) => {
      const pathname = new URL(String(input)).pathname;
      if (pathname.endsWith('/auth/refresh')) {
        return response(200, {
          success: true,
          data: {
            accessToken: 'fresh-access-token',
            refreshToken: 'rotated-refresh-token',
            user: { id: 'admin-id', roles: ['SUPER_ADMIN'] },
          },
        });
      }
      if (pathname.endsWith('/admin/marketplace/categories/category-id/attributes')) {
        attributeRequests += 1;
        if (attributeRequests === 1) {
          return response(401, {
            success: false,
            message: 'Unauthorized',
          });
        }
        return response(400, {
          success: false,
          message: 'Request validation failed',
          errors: [
            'code must be longer than or equal to 1 characters',
            'name must be longer than or equal to 1 characters',
          ],
        });
      }
      throw new Error(`Unexpected request path: ${pathname}`);
    });
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    if (windowDescriptor) {
      Object.defineProperty(globalThis, 'window', windowDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  });

  it('retries the original attribute POST once and preserves validation errors after refresh', async () => {
    const url = '/admin/marketplace/categories/category-id/attributes';
    const payload = {
      code: '',
      name: '',
      description: null,
      attributeType: 'SELECT' as const,
      required: false,
      variantDefining: true,
      sortOrder: 0,
    };

    let caught: unknown;
    try {
      await api.createMarketplaceAttribute('category-id', payload);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect(caught).toMatchObject({
      status: 400,
      message: 'code must be longer than or equal to 1 characters; name must be longer than or equal to 1 characters',
      errors: [
        'code must be longer than or equal to 1 characters',
        'name must be longer than or equal to 1 characters',
      ],
    });
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    const attributeRequests = fetchSpy.mock.calls.filter(([input]) =>
      new URL(String(input)).pathname.endsWith(url),
    );
    expect(attributeRequests).toHaveLength(2);
    expect(attributeRequests[0]?.[1]?.method).toBe('POST');
    expect(attributeRequests[1]?.[1]?.method).toBe('POST');
    expect(attributeRequests[0]?.[1]?.body).toBe(JSON.stringify(payload));
    expect(attributeRequests[1]?.[1]?.body).toBe(JSON.stringify(payload));
    expect(values.get('vtu_access_token')).toBe('fresh-access-token');
    expect(values.get('vtu_refresh_token')).toBe('rotated-refresh-token');
  });
});
