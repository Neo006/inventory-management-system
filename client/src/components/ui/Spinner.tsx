import type { ReactElement } from 'react';

/** Decorative: the surrounding element says what is loading. */
export function Spinner(): ReactElement {
  return <span className="spinner" aria-hidden="true" />;
}
