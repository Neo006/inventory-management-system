import { useEffect, useState } from 'react';

export const SEARCH_DEBOUNCE_MS = 300;
export const MAX_SEARCH_LENGTH = 255;

/**
 * What a search input holds. The term is passed on once typing pauses.
 * Keep `onSearchChange` stable, or the pause starts again.
 */
export function useSearchDraft(
  search: string,
  onSearchChange: (search: string) => void,
): [string, (draft: string) => void] {
  const [draft, setDraft] = useState(search);
  const [seen, setSeen] = useState(search);

  // The search can change from outside, for example with the Back button.
  if (search !== seen) {
    setSeen(search);
    if (search !== draft.trim()) {
      setDraft(search);
    }
  }

  useEffect(() => {
    if (draft.trim() === search) {
      return;
    }
    const timer = setTimeout(() => onSearchChange(draft.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, search, onSearchChange]);

  return [draft, setDraft];
}
