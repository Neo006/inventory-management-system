/** The path to return to after login. Only internal paths are accepted. */
export function safeReturnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;

  // "//host" and "/\host" lead to another site, and browsers drop tabs and newlines.
  if (
    typeof from !== 'string' ||
    !from.startsWith('/') ||
    from.startsWith('//') ||
    /[\\\t\r\n]/.test(from) ||
    /^\/login(?:[/?#]|$)/.test(from)
  ) {
    return '/';
  }
  return from;
}
