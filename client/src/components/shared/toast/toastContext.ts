import { createContext, useContext } from 'react';

export interface ToastApi {
  /** Both take translated text. A success message disappears after a few seconds. */
  success: (message: string) => void;
  /** An error message stays until it is dismissed. */
  error: (message: string) => void;
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return api;
}
