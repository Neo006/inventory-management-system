import type { SessionChannel } from '../features/auth/session/sessionManager';

/** A test double for the Web Locks API: one exclusive holder per name, in order. */
export function createFakeWebLocks(): LockManager {
  const tails = new Map<string, Promise<unknown>>();

  const request = (
    name: string,
    options: { signal?: AbortSignal },
    callback: () => unknown,
  ): Promise<unknown> => {
    const previous = tails.get(name) ?? Promise.resolve();
    let granted = false;

    const result = new Promise((resolve, reject) => {
      options.signal?.addEventListener('abort', () => {
        if (!granted) {
          reject(new DOMException('Aborted', 'AbortError'));
        }
      });
      void previous.then(async () => {
        if (options.signal?.aborted) {
          return;
        }
        granted = true;
        try {
          resolve(await callback());
        } catch (error) {
          reject(error);
        }
      });
    });

    // The next one waits for this holder, or for the one before an aborted waiter.
    tails.set(name, Promise.all([previous, result.catch(() => undefined)]));
    return result;
  };

  return { request } as unknown as LockManager;
}

/** Stands in for BroadcastChannel: a message reaches every other open channel. */
export function createFakeChannels(): () => SessionChannel {
  const open = new Set<SessionChannel>();

  return () => {
    const channel: SessionChannel = {
      onmessage: null,
      postMessage(data) {
        for (const other of open) {
          if (other !== channel) {
            setTimeout(() => other.onmessage?.(new MessageEvent('message', { data })));
          }
        }
      },
      close: () => void open.delete(channel),
    };
    open.add(channel);
    return channel;
  };
}
