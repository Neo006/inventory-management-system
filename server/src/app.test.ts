import zlib from 'node:zlib';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { accessLog } from './middleware/accessLog';
import { errorHandler } from './middleware/errorHandler';

// The real Prisma client would load server/.env.
vi.mock('./lib/prisma', () => ({ default: {} }));

const SENSITIVE = 'S3cret-Passw0rd';

let errorLog: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
  // morgan writes the access log straight to stdout.
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
});

afterEach(() => vi.restoreAllMocks());

const logged = (): string => JSON.stringify(errorLog.mock.calls);

function failingApp(error: unknown) {
  const app = express();
  app.use(express.json());
  app.post('/fail', () => {
    throw error;
  });
  app.use(errorHandler);
  return app;
}

describe('createApp', () => {
  it('reports health', async () => {
    const res = await request(createApp()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: 'ok' } });
  });

  it('returns the documented 404 code', async () => {
    const res = await request(createApp()).get('/missing');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('RESOURCE_NOT_FOUND');
  });

  it('allows only the configured origin', async () => {
    const res = await request(createApp()).get('/health').set('Origin', 'https://evil.test');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('answers malformed JSON with 400 and logs nothing from the body', async () => {
    const res = await request(createApp())
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send(`{"password":"${SENSITIVE}",`);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid request' },
    });
    expect(errorLog).not.toHaveBeenCalled();
  });

  it.each(['gzip', 'br'])('answers a corrupt %s body with 400, not 500', async (encoding) => {
    const res = await request(createApp())
      .post('/health')
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', encoding)
      .send('not compressed');

    expect(res.status).toBe(400);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('keeps query strings and referrers out of the access log', async () => {
    const write = vi.mocked(process.stdout.write);
    await request(createApp()).get('/health?token=abc123').set('Referer', 'http://x.test/abc123');

    await vi.waitFor(() => expect(JSON.stringify(write.mock.calls)).toContain('/health'));
    expect(JSON.stringify(write.mock.calls)).not.toContain('abc123');
  });

  it('logs the full path of a mounted route without its query string', async () => {
    const write = vi.mocked(process.stdout.write);
    const app = express();
    app.use(accessLog);
    const router = express.Router();
    router.post('/login', (_req, res) => {
      res.end();
    });
    app.use('/api/v1/auth', router);

    await request(app).post('/api/v1/auth/login?token=abc123');

    await vi.waitFor(() =>
      expect(JSON.stringify(write.mock.calls)).toContain('POST /api/v1/auth/login'),
    );
    expect(JSON.stringify(write.mock.calls)).not.toContain('abc123');
  });

  it('logs CORS preflights', async () => {
    const write = vi.mocked(process.stdout.write);
    await request(createApp()).options('/health');

    await vi.waitFor(() => expect(JSON.stringify(write.mock.calls)).toContain('OPTIONS /health'));
  });

  it('keeps the 413 status for an oversized body', async () => {
    const res = await request(createApp())
      .post('/health')
      .send({ filler: 'x'.repeat(200_000) });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('answers a CORS preflight for the configured origin with credentials', async () => {
    const res = await request(createApp())
      .options('/health')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it.each(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', ';;;'])(
    'answers a %s body with 415',
    async (contentType) => {
      const res = await request(createApp())
        .post('/health')
        .set('Content-Type', contentType)
        .send('a=1');

      expect(res.status).toBe(415);
      expect(res.body).toEqual({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request' },
      });
    },
  );

  it.each([
    ['an empty body of another type', 'text/plain', ''],
    ['a UTF-8 JSON body', 'application/json; charset=utf-8', '{}'],
  ])('accepts %s', async (_label, contentType, body) => {
    const res = await request(createApp())
      .post('/missing')
      .set('Content-Type', contentType)
      .send(body);

    expect(res.status).toBe(404);
  });

  it('does not require a content type when there is no body', async () => {
    const res = await request(createApp()).post('/missing');
    expect(res.status).toBe(404);
  });

  it.each([
    ['charset', { 'Content-Type': 'application/json; charset=latin1' }],
    ['content encoding', { 'Content-Type': 'application/json', 'Content-Encoding': 'compress' }],
  ])('answers an unsupported %s with 415', async (_label, headers) => {
    const res = await request(createApp()).post('/health').set(headers).send('{}');

    expect(res.status).toBe(415);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it.each([
    ['truncated gzip', 'gzip', zlib.gzipSync('{"a":1}').subarray(0, 12)],
    ['corrupt deflate', 'deflate', Buffer.from('not compressed')],
    [
      'dictionary deflate',
      'deflate',
      zlib.deflateSync('{"a":1}', { dictionary: Buffer.from('abc') }),
    ],
    // zstd is only supported by newer Node releases.
    ...('createZstdDecompress' in zlib
      ? [['corrupt zstd', 'zstd', Buffer.from('not compressed')] as const]
      : []),
  ] as const)('answers a %s body with 400', async (_label, encoding, body) => {
    const req = request(createApp())
      .post('/health')
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', encoding);
    req.write(body);
    const res = await req;

    expect(res.status).toBe(400);
    expect(errorLog).not.toHaveBeenCalled();
  });

  it('limits the size of a body after decompression', async () => {
    const req = request(createApp())
      .post('/health')
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'gzip');
    req.write(zlib.gzipSync(JSON.stringify({ filler: 'x'.repeat(200_000) })));

    expect((await req).status).toBe(413);
  });
});

describe('errorHandler', () => {
  it('returns a generic 500 and logs no message, properties or body', async () => {
    const error = Object.assign(new Error(`failed for ${SENSITIVE}\nsecond ${SENSITIVE}`), {
      body: SENSITIVE,
      token: SENSITIVE,
      code: 'P2002',
    });

    const res = await request(failingApp(error))
      .post('/fail?token=abc123')
      .send({ password: SENSITIVE });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' },
    });
    expect(logged()).toContain('P2002');
    expect(logged()).toContain('/fail');
    expect(logged()).not.toContain(SENSITIVE);
    expect(logged()).not.toContain('abc123');
  });

  it('answers an undecodable URL parameter with 400', async () => {
    const app = express();
    app.get('/items/:id', (_req, res) => {
      res.end();
    });
    app.use(errorHandler);

    const res = await request(app).get('/items/%E0%A4%A');
    expect(res.status).toBe(400);
  });

  it('does not treat a 4xx status on an ordinary error as a body error', async () => {
    const res = await request(failingApp(Object.assign(new Error('x'), { status: 400 }))).post(
      '/fail',
    );
    expect(res.status).toBe(500);
  });

  it.each([
    ['an unknown type', { type: 'some.other.error', status: 400 }],
    ['a prototype key as type', { type: 'constructor', status: 400 }],
    ['a known type with another status', { type: 'entity.too.large', status: 400 }],
    ['a server-side body parser type', { type: 'stream.not.readable', status: 500 }],
    ['a zlib code without a status', { code: 'Z_DATA_ERROR' }],
  ])('treats %s as a server error', async (_label, properties) => {
    const res = await request(failingApp(Object.assign(new Error(SENSITIVE), properties))).post(
      '/fail',
    );

    expect(res.status).toBe(500);
    expect(res.text).not.toContain(SENSITIVE);
    expect(res.text).not.toContain('at ');
    expect(errorLog).toHaveBeenCalledOnce();
  });

  it('closes the connection when an error follows the headers, logging no message', async () => {
    const app = express();
    app.get('/partial', (_req, res, next) => {
      res.write('partial');
      next(new Error(SENSITIVE));
    });
    app.use(errorHandler);

    await expect(request(app).get('/partial')).rejects.toThrow();
    expect(errorLog).toHaveBeenCalledOnce();
    expect(logged()).not.toContain(SENSITIVE);
  });

  it('treats a URIError raised by application code as a server error', async () => {
    const res = await request(failingApp(new URIError(SENSITIVE))).post('/fail');
    expect(res.status).toBe(500);
  });
});
