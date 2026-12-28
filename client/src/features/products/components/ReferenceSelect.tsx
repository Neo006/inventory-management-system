import { forwardRef, useState } from 'react';

import { SearchableSelect } from '../../../components/shared/SearchableSelect';
import type { Language } from '../../../lib/i18n';
import { localizedName, useLanguage } from '../../../lib/localized';
import {
  useReferenceSearch,
  type Reference,
  type ReferenceKind,
} from '../hooks/useReferences';
import type { ProductStatus } from '../types';

function referenceName(reference: Reference, language: Language): string {
  return 'nameHy' in reference ? localizedName(reference, language) : reference.name;
}

interface ReferenceSelectProps {
  kind: ReferenceKind;
  label: string;
  required?: boolean;
  value: Reference | null;
  onChange: (reference: Reference | null) => void;
  /** Omitted to offer every status. */
  status?: ProductStatus | undefined;
  error?: string | undefined;
  onBlur?: () => void;
}

/** A searchable select of categories or suppliers, named in the selected language. */
export const ReferenceSelect = forwardRef<HTMLInputElement, ReferenceSelectProps>(
  function ReferenceSelect(
    { kind, label, required, value, onChange, status, error, onBlur },
    ref,
  ) {
    const language = useLanguage();
    const [search, setSearch] = useState<string | null>(null);
    const query = useReferenceSearch(kind, search, status);
    const found = query.data?.items ?? [];
    const option = (reference: Reference) => ({
      value: reference.id,
      label: referenceName(reference, language),
    });

    return (
      <SearchableSelect
        ref={ref}
        label={label}
        required={required}
        value={value && option(value)}
        options={found.map(option)}
        onSearch={(term) => {
          // The same term again after a failure would otherwise not be asked again.
          if (term === search && query.isError) {
            void query.refetch();
          }
          setSearch(term);
        }}
        onChange={(chosen) =>
          onChange(found.find((item) => item.id === chosen?.value) ?? null)
        }
        loading={query.isFetching}
        failed={query.isError}
        hasMore={(query.data?.pagination.totalItems ?? 0) > found.length}
        error={error}
        {...(onBlur && { onBlur })}
      />
    );
  },
);
