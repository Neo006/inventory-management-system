import { useQuery } from '@tanstack/react-query';
import { forwardRef, useState } from 'react';

import { SearchableSelect } from '../../../components/shared/SearchableSelect';
import { localizedName, useLanguage } from '../../../lib/localized';
import { useSessionManager } from '../../auth/session/sessionContext';
import { getProducts } from '../../products/api/productsApi';
import type { Product } from '../../products/types';

interface ProductSelectProps {
  label: string;
  required?: boolean;
  value: Product | null;
  onChange: (product: Product | null) => void;
  error?: string | undefined;
  onBlur?: () => void;
}

/** A searchable select of the products that can take part in stock operations. */
export const ProductSelect = forwardRef<HTMLInputElement, ProductSelectProps>(
  function ProductSelect({ label, required, value, onChange, error, onBlur }, ref) {
    const { api } = useSessionManager();
    const language = useLanguage();
    const [search, setSearch] = useState<string | null>(null);

    const query = useQuery({
      queryKey: ['products', 'options', search, language],
      queryFn: ({ signal }) =>
        getProducts(
          api,
          {
            page: 1,
            search: search ?? '',
            categoryId: undefined,
            supplierId: undefined,
            status: 'ACTIVE',
            sortBy: 'name',
            sortOrder: 'asc',
          },
          language,
          signal,
        ),
      enabled: search !== null,
      networkMode: 'always',
    });
    const found = query.data?.items ?? [];
    // Names may repeat, so the SKU tells the products apart.
    const option = (product: Product) => ({
      value: product.id,
      label: `${localizedName(product, language)} (${product.sku})`,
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
