import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => vi.resetModules());

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('env', () => {
  it('exits with code 1 without printing the rejected value', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as typeof process.exit);
    const output = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('JWT_ACCESS_SECRET', 'S3cret-Passw0rd');

    await import('./env.js');

    expect(exit).toHaveBeenCalledWith(1);
    expect(JSON.stringify(output.mock.calls)).toContain('JWT_ACCESS_SECRET');
    expect(JSON.stringify(output.mock.calls)).not.toContain('S3cret-Passw0rd');
  });
});
