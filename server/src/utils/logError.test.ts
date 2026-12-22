import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logError } from './logError';

const SENSITIVE = 'S3cret-Passw0rd';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

interface Details {
  name: string;
  code?: string;
  stack?: string[];
}

function log(error: unknown): { details: Details; output: string } {
  logError('Label:', error);
  const { calls } = vi.mocked(console.error).mock;
  return { details: calls[0]?.[1] as Details, output: JSON.stringify(calls) };
}

describe('logError', () => {
  it('keeps the name and the frames of a real stack trace', () => {
    const { details } = log(new TypeError(SENSITIVE));

    expect(details.name).toBe('TypeError');
    expect(details.stack?.[0]).toContain('logError.test.ts');
  });

  it('keeps the code and Node internal frames of a system error', async () => {
    const error: unknown = await readFile(`/missing/${SENSITIVE}`).catch((e: unknown) => e);
    const parse = (() => {
      try {
        new URL(SENSITIVE);
      } catch (e) {
        return e;
      }
    })();

    expect(log(error).details.code).toBe('ENOENT');
    expect(log(parse).output).toContain('ERR_INVALID_URL');
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(SENSITIVE);
  });

  it('keeps the errorCode of a Prisma initialization error', () => {
    const error = Object.assign(new Error(SENSITIVE), { errorCode: 'P1001' });
    expect(log(error).details.code).toBe('P1001');
  });

  it('drops message lines that look like stack frames', () => {
    const { details, output } = log(new Error(`bad\n    at ${SENSITIVE}:1:1`));

    expect(output).not.toContain(SENSITIVE);
    expect(details.stack?.length).toBeGreaterThan(0);
  });

  it('drops the stack when it no longer matches the message', () => {
    const error = new Error(SENSITIVE);
    void error.stack;
    error.message = 'changed';
    const { details, output } = log(error);

    expect(details.stack).toEqual([]);
    expect(output).not.toContain(SENSITIVE);
  });

  it.each(['', 'ba'])('drops the stack when the message is rewritten to %j', (message) => {
    const error = new Error(`bad\n    at /srv/${SENSITIVE}:1:1`);
    void error.stack;
    error.message = message;
    const { details, output } = log(error);

    expect(details.stack).toEqual([]);
    expect(output).not.toContain(SENSITIVE);
  });

  it('keeps the frames of an error without a message', () => {
    expect(log(new Error()).details.stack?.length).toBeGreaterThan(0);
  });

  it.each([undefined, 42])('drops the stack when the message is %j', (message) => {
    const error = new Error(SENSITIVE);
    void error.stack;
    Object.assign(error, { message });

    expect(log(error).output).not.toContain(SENSITIVE);
  });

  it('never prints attached properties or a cause', () => {
    const error = Object.assign(new Error('x', { cause: new Error(SENSITIVE) }), {
      body: SENSITIVE,
      headers: { authorization: `Bearer ${SENSITIVE}` },
      meta: { url: `postgresql://user:${SENSITIVE}@db/ims` },
    });

    expect(log(error).output).not.toContain(SENSITIVE);
  });

  it('replaces a name and drops a code that are not plain identifiers', () => {
    const error = Object.assign(new Error('x'), {
      name: `bad ${SENSITIVE}`,
      code: `bad ${SENSITIVE}`,
    });
    const { details } = log(error);

    expect(details.name).toBe('Error');
    expect(details.code).toBeUndefined();
  });

  it.each([SENSITIVE, { password: SENSITIVE }, null, undefined])(
    'does not print the thrown value %j',
    (value) => {
      expect(log(value).output).not.toContain(SENSITIVE);
    },
  );
});
