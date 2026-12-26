import { z } from 'zod';

import { ApiError } from './apiError';

export const AUTH_REQUEST_TIMEOUT_MS = 15_000;

// A 401 from these is the answer itself, so they carry no token and are never replayed.
const CREDENTIAL_PATHS: ReadonlySet<string> = new Set(['/auth/login', '/auth/refresh']);

export type ApiPath = `/${string}`;

export interface UnauthorizedContext {
  /**
   * The token the rejected request was sent with. A different current token means there
   * is nothing to refresh, but it can belong to another user. The handler must ask for a
   * replay only if the user is still the one who made the request.
   */
  accessToken: string | null;
}

/**
 * Called after a `401`. Resolve `true` to replay the request once with the current token,
 * or `false` to fail with the original error. A rejection is passed on to the caller.
 */
export type UnauthorizedHandler = (context: UnauthorizedContext) => Promise<boolean>;

export interface ApiErrorContext {
  path: ApiPath;
  /** The token the failed request was sent with. */
  accessToken: string | null;
}

export interface ApiClientOptions {
  baseUrl?: string;
  getAccessToken?: () => string | null;
  onUnauthorized?: UnauthorizedHandler;
  /** Told about every failed attempt, including one that is then replayed. */
  onError?: (error: ApiError, context: ApiErrorContext) => void;
}

export interface RequestOptions {
  /** Parameters that are `undefined` are left out. */
  query?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
  /**
   * Replaces the client's handler for this request; `null` disables the replay.
   * Logout needs this, because it already holds the session lock when it refreshes.
   */
  onUnauthorized?: UnauthorizedHandler | null;
}

export interface ApiClient {
  get<T>(path: ApiPath, options?: RequestOptions): Promise<T>;
  post<T>(path: ApiPath, body?: unknown, options?: RequestOptions): Promise<T>;
  patch<T>(path: ApiPath, body?: unknown, options?: RequestOptions): Promise<T>;
  delete<T>(path: ApiPath, options?: RequestOptions): Promise<T>;
}

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

const successSchema = z.object({ success: z.literal(true), data: z.unknown() });

const errorSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(z.object({ field: z.string(), message: z.string() })).optional(),
  }),
});

function buildUrl(
  baseUrl: string,
  path: ApiPath,
  query: RequestOptions['query'],
): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) {
      params.set(key, String(value));
    }
  }

  const search = params.toString();
  return `${baseUrl}${path}${search ? `?${search}` : ''}`;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Reads the response envelope: returns `data` or throws the error it describes. */
function unwrap(status: number, ok: boolean, text: string): unknown {
  const body = parseJson(text);

  if (ok) {
    const success = successSchema.safeParse(body);
    if (success.success) {
      return success.data.data;
    }
  } else {
    const failure = errorSchema.safeParse(body);
    if (failure.success) {
      const { code, message, details } = failure.data.error;
      throw new ApiError(status, code, message, details);
    }
  }

  // For example an HTML error page from a proxy.
  throw new ApiError(status, 'INVALID_RESPONSE', 'Unexpected response from the server.');
}

/** One attempt: sends the request and reads the whole response. */
async function send(
  url: string,
  init: RequestInit,
  signal: AbortSignal | undefined,
  timeoutMs: number | undefined,
): Promise<unknown> {
  signal?.throwIfAborted();

  const controller = new AbortController();
  const abort = (): void => controller.abort(signal?.reason);
  signal?.addEventListener('abort', abort);

  let timedOut = false;
  const timer =
    timeoutMs === undefined
      ? undefined
      : setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs);

  let response: Response;
  let text: string;

  try {
    response = await fetch(url, { ...init, signal: controller.signal });
    text = await response.text();
  } catch (error) {
    if (timedOut) {
      throw new ApiError(0, 'TIMEOUT', 'The request timed out.');
    }
    // Cancellation by the caller is not a failure of the API.
    if (signal?.aborted) {
      throw error;
    }
    throw new ApiError(0, 'NETWORK_ERROR', 'The server could not be reached.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }

  return unwrap(response.status, response.ok, text);
}

export function createApiClient({
  baseUrl = import.meta.env.VITE_API_URL,
  getAccessToken = () => null,
  onUnauthorized,
  onError,
}: ApiClientOptions = {}): ApiClient {
  if (!baseUrl) {
    throw new Error('VITE_API_URL is not set');
  }

  const root = baseUrl.replace(/\/+$/, '');

  async function request<T>(
    method: HttpMethod,
    path: ApiPath,
    body: unknown,
    options: RequestOptions = {},
  ): Promise<T> {
    const url = buildUrl(root, path, options.query);
    const isAuthPath = path.startsWith('/auth/');
    const isCredentialPath = CREDENTIAL_PATHS.has(path);

    const attempt = async (accessToken: string | null): Promise<T> => {
      const headers = new Headers({ Accept: 'application/json' });
      const init: RequestInit = { method, headers };

      if (body !== undefined) {
        headers.set('Content-Type', 'application/json');
        init.body = JSON.stringify(body);
      }
      if (accessToken) {
        headers.set('Authorization', `Bearer ${accessToken}`);
      }
      // The refresh token cookie only belongs to the auth endpoints.
      if (isAuthPath) {
        init.credentials = 'include';
      }

      try {
        const data = await send(
          url,
          init,
          options.signal,
          isAuthPath ? AUTH_REQUEST_TIMEOUT_MS : undefined,
        );
        // The shape of `data` is defined by the API specification, not checked here.
        return data as T;
      } catch (error) {
        if (error instanceof ApiError) {
          onError?.(error, { path, accessToken });
        }
        throw error;
      }
    };

    const currentToken = (): string | null =>
      isCredentialPath ? null : getAccessToken();

    const sentToken = currentToken();

    try {
      return await attempt(sentToken);
    } catch (error) {
      const handler =
        options.onUnauthorized === undefined ? onUnauthorized : options.onUnauthorized;

      if (
        !(error instanceof ApiError) ||
        error.status !== 401 ||
        isCredentialPath ||
        !handler ||
        !(await handler({ accessToken: sentToken }))
      ) {
        throw error;
      }

      return attempt(currentToken());
    }
  }

  return {
    get: (path, options) => request('GET', path, undefined, options),
    post: (path, body, options) => request('POST', path, body, options),
    patch: (path, body, options) => request('PATCH', path, body, options),
    delete: (path, options) => request('DELETE', path, undefined, options),
  };
}
