import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AUTH_REQUEST_TIMEOUT_MS, createApiClient } from './apiClient';
import { ApiError } from './apiError';

const BASE_URL = 'http://localhost:5000/api/v1';

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

function ok(data: unknown = {}): Response {
  return json(200, { success: true, data });
}

function fail(status: number, code: string, details?: unknown): Response {
  return json(status, {
    success: false,
    error: { code, message: 'Failed', ...(details ? { details } : {}) },
  });
}

function sentRequest(index = 0): { url: string; init: RequestInit; headers: Headers } {
  const call = fetchMock.mock.calls[index];
  if (!call) {
    throw new Error(`fetch call ${index} was not made`);
  }
  const [url, init] = call;
  return { url, init, headers: new Headers(init.headers) };
}

/** A fetch that only settles when its signal is aborted. */
function hang(_url: string, init: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
  });
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('request handling', () => {
  it('uses VITE_API_URL and returns the data of the envelope', async () => {
    fetchMock.mockResolvedValue(ok({ id: '1' }));

    await expect(createApiClient().get('/products')).resolves.toEqual({ id: '1' });

    expect(sentRequest().url).toBe(`${BASE_URL}/products`);
    expect(sentRequest().init.method).toBe('GET');
  });

  it('ignores a trailing slash on the base URL', async () => {
    fetchMock.mockResolvedValue(ok());

    await createApiClient({ baseUrl: `${BASE_URL}/` }).get('/products');

    expect(sentRequest().url).toBe(`${BASE_URL}/products`);
  });

  it('rejects a missing base URL', () => {
    expect(() => createApiClient({ baseUrl: '' })).toThrow('VITE_API_URL');
  });

  it('encodes query parameters and leaves out undefined ones', async () => {
    fetchMock.mockResolvedValue(ok());

    await createApiClient().get('/products', {
      query: { page: 2, search: 'a & b', categoryId: undefined },
    });

    expect(sentRequest().url).toBe(`${BASE_URL}/products?page=2&search=a+%26+b`);
  });

  it.each([
    ['post', 'POST'],
    ['patch', 'PATCH'],
  ] as const)('sends a JSON body with %s', async (call, method) => {
    fetchMock.mockResolvedValue(ok());

    await createApiClient()[call]('/products', { name: 'Bolt' });

    const { init, headers } = sentRequest();
    expect(init.method).toBe(method);
    expect(init.body).toBe('{"name":"Bolt"}');
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('sends no body or Content-Type when there is nothing to send', async () => {
    fetchMock.mockResolvedValue(ok());

    await createApiClient().delete('/products/1');

    const { init, headers } = sentRequest();
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
    expect(headers.has('Content-Type')).toBe(false);
    expect(headers.get('Accept')).toBe('application/json');
  });
});

describe('headers and credentials', () => {
  it('sends the current token as a Bearer header', async () => {
    fetchMock.mockImplementation(async () => ok());
    let token: string | null = 'first';
    const client = createApiClient({ getAccessToken: () => token });

    await client.get('/products');
    token = 'second';
    await client.get('/products');
    token = null;
    await client.get('/products');

    expect(sentRequest(0).headers.get('Authorization')).toBe('Bearer first');
    expect(sentRequest(1).headers.get('Authorization')).toBe('Bearer second');
    expect(sentRequest(2).headers.has('Authorization')).toBe(false);
  });

  it.each(['/auth/login', '/auth/refresh'] as const)(
    'sends no token to %s',
    async (path) => {
      fetchMock.mockResolvedValue(ok());

      await createApiClient({ getAccessToken: () => 'token' }).post(path);

      expect(sentRequest().headers.has('Authorization')).toBe(false);
    },
  );

  it('includes credentials for /auth requests only', async () => {
    fetchMock.mockImplementation(async () => ok());
    const client = createApiClient();

    await client.get('/auth/me');
    await client.get('/products');

    expect(sentRequest(0).init.credentials).toBe('include');
    expect(sentRequest(1).init.credentials).toBeUndefined();
  });
});

describe('errors', () => {
  it('reports status, code and validation details', async () => {
    const details = [{ field: 'quantity', message: 'Must be positive' }];
    fetchMock.mockResolvedValue(fail(400, 'VALIDATION_ERROR', details));

    const request = createApiClient().post('/stock/in', { quantity: 0 });

    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      details,
    });
  });

  it('uses empty details when the server sends none', async () => {
    fetchMock.mockResolvedValue(fail(409, 'INSUFFICIENT_STOCK'));

    await expect(createApiClient().post('/stock/out')).rejects.toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_STOCK',
      details: [],
    });
  });

  it.each([
    ['an HTML error page', 502, '<html>Bad gateway</html>'],
    ['an empty error', 500, ''],
    ['a success without the envelope', 200, '{"id":"1"}'],
    ['a success that is not JSON', 200, 'OK'],
    ['a success without data', 200, '{"success":true}'],
  ])('reports %s as an invalid response', async (_case, status, body) => {
    fetchMock.mockResolvedValue(new Response(body, { status }));

    await expect(createApiClient().get('/products')).rejects.toMatchObject({
      status,
      code: 'INVALID_RESPONSE',
    });
  });

  it('reports a failed connection as a network error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(createApiClient().get('/products')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });

  it('passes a cancellation through unchanged', async () => {
    fetchMock.mockImplementation(hang);
    const controller = new AbortController();

    const request = createApiClient().get('/products', { signal: controller.signal });
    controller.abort();

    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('does not send a request that is already cancelled', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      createApiClient().get('/products', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('times out an /auth request', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(hang);

    const assertion = expect(
      createApiClient().post('/auth/refresh'),
    ).rejects.toMatchObject({ status: 0, code: 'TIMEOUT' });
    await vi.advanceTimersByTimeAsync(AUTH_REQUEST_TIMEOUT_MS);

    await assertion;
  });

  it('times out an /auth response whose body never arrives', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(async (_url, init) => {
      const body = new ReadableStream({
        start(controller) {
          init.signal?.addEventListener('abort', () =>
            controller.error(init.signal?.reason),
          );
        },
      });
      return new Response(body);
    });

    const assertion = expect(createApiClient().get('/auth/me')).rejects.toMatchObject({
      status: 0,
      code: 'TIMEOUT',
    });
    await vi.advanceTimersByTimeAsync(AUTH_REQUEST_TIMEOUT_MS);

    await assertion;
  });
});

describe('unauthorized handler', () => {
  it('replays the request once with the new token', async () => {
    fetchMock.mockResolvedValueOnce(fail(401, 'UNAUTHORIZED'));
    fetchMock.mockResolvedValueOnce(ok('done'));
    let token = 'old';
    const onUnauthorized = vi.fn(async () => {
      token = 'new';
      return true;
    });
    const client = createApiClient({ getAccessToken: () => token, onUnauthorized });

    await expect(client.post('/stock/in', { quantity: 1 })).resolves.toBe('done');

    expect(onUnauthorized).toHaveBeenCalledExactlyOnceWith({ accessToken: 'old' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentRequest(1).headers.get('Authorization')).toBe('Bearer new');
    expect(sentRequest(1).init.body).toBe(sentRequest(0).init.body);
  });

  it('does not replay a second time', async () => {
    fetchMock.mockImplementation(async () => fail(401, 'UNAUTHORIZED'));
    const onUnauthorized = vi.fn(async () => true);

    await expect(
      createApiClient({ onUnauthorized }).get('/products'),
    ).rejects.toMatchObject({ status: 401 });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fails with the original error when the handler declines', async () => {
    fetchMock.mockResolvedValue(fail(401, 'UNAUTHORIZED'));
    const client = createApiClient({ onUnauthorized: async () => false });

    await expect(client.get('/products')).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('passes on a rejection of the handler', async () => {
    fetchMock.mockResolvedValue(fail(401, 'UNAUTHORIZED'));
    const failure = new ApiError(429, 'TOO_MANY_REQUESTS', 'Slow down');
    const client = createApiClient({ onUnauthorized: () => Promise.reject(failure) });

    await expect(client.get('/products')).rejects.toBe(failure);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(['/auth/login', '/auth/refresh'] as const)(
    'is not used for %s',
    async (path) => {
      fetchMock.mockResolvedValue(fail(401, 'UNAUTHORIZED'));
      const onUnauthorized = vi.fn(async () => true);
      const client = createApiClient({ onUnauthorized });

      await expect(
        client.post(path, undefined, { onUnauthorized }),
      ).rejects.toMatchObject({
        status: 401,
      });

      expect(onUnauthorized).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it('is not used for other statuses', async () => {
    fetchMock.mockResolvedValue(fail(403, 'FORBIDDEN'));
    const onUnauthorized = vi.fn(async () => true);

    await expect(createApiClient({ onUnauthorized }).get('/users')).rejects.toMatchObject(
      { status: 403 },
    );

    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('can be replaced or disabled for one request', async () => {
    fetchMock.mockImplementation(async () => fail(401, 'UNAUTHORIZED'));
    const shared = vi.fn(async () => true);
    const own = vi.fn(async () => false);
    const client = createApiClient({ onUnauthorized: shared });

    await expect(
      client.post('/auth/logout', undefined, { onUnauthorized: own }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(client.get('/products', { onUnauthorized: null })).rejects.toMatchObject(
      { status: 401 },
    );

    expect(own).toHaveBeenCalledTimes(1);
    expect(shared).not.toHaveBeenCalled();
  });

  it('replays logout after its own refresh', async () => {
    fetchMock.mockResolvedValueOnce(fail(401, 'UNAUTHORIZED'));
    fetchMock.mockResolvedValueOnce(ok());
    let token = 'expired';
    const shared = vi.fn(async () => true);
    const client = createApiClient({
      getAccessToken: () => token,
      onUnauthorized: shared,
    });

    await client.post('/auth/logout', undefined, {
      onUnauthorized: async () => {
        token = 'new';
        return true;
      },
    });

    expect(shared).not.toHaveBeenCalled();
    expect(sentRequest(1).url).toBe(`${BASE_URL}/auth/logout`);
    expect(sentRequest(1).headers.get('Authorization')).toBe('Bearer new');
    expect(sentRequest(1).init.credentials).toBe('include');
  });

  it('does not replay a request cancelled during the refresh', async () => {
    fetchMock.mockResolvedValue(fail(401, 'UNAUTHORIZED'));
    const controller = new AbortController();
    const client = createApiClient({
      onUnauthorized: async () => {
        controller.abort();
        return true;
      },
    });

    await expect(
      client.get('/products', { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('error observer', () => {
  it('is told about every failed attempt and its token', async () => {
    fetchMock.mockResolvedValueOnce(fail(401, 'UNAUTHORIZED'));
    fetchMock.mockResolvedValueOnce(fail(403, 'FORBIDDEN'));
    let token = 'old';
    const onError = vi.fn();
    const client = createApiClient({
      getAccessToken: () => token,
      onUnauthorized: async () => {
        token = 'new';
        return true;
      },
      onError,
    });

    await expect(client.get('/users')).rejects.toMatchObject({ status: 403 });

    expect(onError.mock.calls).toEqual([
      [expect.objectContaining({ status: 401 }), { path: '/users', accessToken: 'old' }],
      [expect.objectContaining({ status: 403 }), { path: '/users', accessToken: 'new' }],
    ]);
  });
});
