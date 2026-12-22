const SAFE_IDENTIFIER = /^[A-Za-z0-9_.]{1,64}$/;
// A V8 frame pointing at a real location: a Node internal, a file URL or an absolute path.
const STACK_FRAME = /^ {4}at (?:async )?(?:.*\()?(?:node:|file:|\/|[A-Za-z]:[\\/]|\\\\).*:\d+:\d+\)?$/;

function safeIdentifier(value: unknown): string | undefined {
  return typeof value === 'string' && SAFE_IDENTIFIER.test(value) ? value : undefined;
}

/** Stack frames only: the message before them may quote user input. */
function stackFrames(error: Error): string[] {
  const { stack, message } = error;
  if (typeof stack !== 'string' || typeof message !== 'string') return [];
  const messageStart = stack.indexOf(message);
  if (messageStart === -1) return [];
  const afterMessage = stack.slice(messageStart + message.length);
  // A message rewritten after the stack was captured can match inside the old one, which
  // would let the rest of it through. An empty message has nothing after the name in the header.
  // Known limit: a message cut back exactly to one of its own line breaks is not detected.
  const isWholeMessage =
    message === '' ? /^[^:\n]*(: )?(\r?\n|$)/.test(stack) : /^(\r?\n|$)/.test(afterMessage);
  if (!isWholeMessage) return [];
  return afterMessage
    .split(/\r?\n/)
    .filter((line) => STACK_FRAME.test(line));
}

function describe(error: unknown) {
  if (!(error instanceof Error)) return { name: `Non-Error value (${typeof error})` };
  // Prisma's initialization errors carry their code in errorCode.
  const { code, errorCode } = error as Error & { code?: unknown; errorCode?: unknown };
  return {
    name: safeIdentifier(error.name) ?? 'Error',
    code: safeIdentifier(code) ?? safeIdentifier(errorCode),
    stack: stackFrames(error),
  };
}

/**
 * Logs an unexpected error without its message or attached properties, which can
 * hold request bodies, passwords, tokens or connection strings.
 */
export function logError(label: string, error: unknown, context: Record<string, string> = {}): void {
  console.error(label, { ...context, ...describe(error) });
}
