import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';

import { useSessionManager } from '../../auth/session/sessionContext';
import { postStockIn } from '../api/stockApi';
import { isOutcomeUnknown } from '../stockErrors';
import type { StockInCreate, StockInResult } from '../types';

/** What a receipt can change, or what a refusal shows to be out of date. */
const AFFECTED = ['products', 'stockBalances', 'stockHistory'] as const;

/** Resolves to null, without sending, if the signed-in user changed meanwhile. */
export function useStockIn(): UseMutationResult<
  StockInResult | null,
  Error,
  StockInCreate
> {
  const session = useSessionManager();
  const queryClient = useQueryClient();

  const userId = (): string | undefined => {
    const snapshot = session.getSnapshot();
    return snapshot.status === 'authenticated' ? snapshot.user.id : undefined;
  };

  return useMutation({
    mutationFn: async (input: StockInCreate) => {
      const sender = userId();
      // The receipt is never replayed, so an expired token is renewed beforehand, by a
      // request that is safe to repeat.
      await session.reloadUser();
      if (sender === undefined || userId() !== sender) {
        return null;
      }
      try {
        return await postStockIn(session.api, input);
      } catch (error) {
        // Renews the session for the user's own next attempt.
        if (!isOutcomeUnknown(error)) {
          await session.reloadUser();
        }
        throw error;
      }
    },
    retry: false,
    // Not awaited: the outcome is shown while the lists are read again.
    onSettled: (_data, error, { productId }) => {
      if (error && isOutcomeUnknown(error)) {
        // Movements read earlier must not pass for the answer to "was it recorded?".
        queryClient.removeQueries({ queryKey: ['stockHistory', 'recent', productId] });
      }
      // A refusal can also mean that a picker offers a supplier that is gone or inactive.
      const keys = error ? [...AFFECTED, 'suppliers'] : AFFECTED;
      keys.forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
    },
    // Without a connection the request fails and says so. It is not sent later.
    networkMode: 'always',
  });
}
