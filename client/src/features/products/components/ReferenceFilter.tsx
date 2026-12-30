import { useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import {
  referenceKey,
  useReference,
  type Reference,
  type ReferenceKind,
} from '../hooks/useReferences';
import { ReferenceSelect } from './ReferenceSelect';

/** A category or supplier filter. The URL holds the id; its name is looked up. */
export function ReferenceFilter({
  kind,
  label,
  id,
  onChange,
}: {
  kind: ReferenceKind;
  label: string;
  id: string | undefined;
  onChange: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const query = useReference(kind, id);
  const queryClient = useQueryClient();

  let value: Reference | null = null;
  if (id !== undefined) {
    // Shown even without a name, so that the filter can be seen and cleared.
    value = query.data ?? {
      id,
      name: t(query.isError ? 'products.filters.unknown' : 'common.loading'),
    };
  }

  return (
    <ReferenceSelect
      kind={kind}
      label={label}
      value={value}
      onChange={(reference) => {
        // Already known, so it need not be looked up again.
        if (reference) {
          queryClient.setQueryData(referenceKey(kind, reference.id), reference);
        }
        onChange(reference?.id ?? '');
      }}
    />
  );
}
