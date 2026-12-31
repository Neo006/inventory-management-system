import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';

import { useSessionManager } from '../../auth/session/sessionContext';
import { isOutcomeUnknown } from '../../stock/stockErrors';
import { postCorrection } from '../api/stockHistoryApi';
import type { CorrectionCreate, CorrectionResult } from '../types';

/** What a correction can change, or what a refusal shows to be out of date. */
const AFFECTED = ['products', 'stockBalances', 'stockHistory'] as const;

/** Resolves to null, without sending, if the signed-in user changed meanwhile. */
export function useCreateCorrection(
  movementId: string,
): UseMutationResult<CorrectionResult | null, Error, CorrectionCreate> {
  const session = useSessionManager();
  const queryClient = useQueryClient();

  const userId = (): string | undefined => {
    const snapshot = session.getSnapshot();
    return snapshot.status === 'authenticated' ? snapshot.user.id : undefined;
  };

  return useMutation({
    mutationFn: async (input: CorrectionCreate) => {
      const sender = userId();
      // Never replayed, so an expired token is renewed beforehand.
      await session.reloadUser();
      if (sender === undefined || userId() !== sender) {
        return null;
      }
      try {
        return await postCorrection(session.api, movementId, input);
      } catch (error) {
        // Renews the session, and shows a role that has been taken away.
        if (!isOutcomeUnknown(error)) {
          await session.reloadUser();
        }
        throw error;
      }
    },
    retry: false,
    // Not awaited: the outcome is shown while the lists are read again.
    onSettled: () => {
      AFFECTED.forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));
    },
    // Without a connection the request fails and says so. It is not sent later.
    networkMode: 'always',
  });
}
