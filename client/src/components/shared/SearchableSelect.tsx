import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../ui/Button';
import { classNames } from '../ui/classNames';
import { Input } from '../ui/controls';
import { Field } from '../ui/Field';

export const SEARCH_DEBOUNCE_MS = 300;

export interface SelectOption {
  value: string;
  label: string;
}

export interface SearchableSelectProps {
  label: string;
  required?: boolean | undefined;
  value: SelectOption | null;
  onChange: (option: SelectOption | null) => void;
  /** Asks for the options matching a term; the server does the searching. */
  onSearch: (term: string) => void;
  /** The result for the latest term. */
  options: readonly SelectOption[];
  loading?: boolean;
  failed?: boolean;
  /** The server has more matches than `options` holds. */
  hasMore?: boolean;
  disabled?: boolean;
  /** Translated text. */
  error?: string | undefined;
  onBlur?: () => void;
}

export const SearchableSelect = forwardRef<HTMLInputElement, SearchableSelectProps>(
  function SearchableSelect(
    {
      label,
      required,
      value,
      onChange,
      onSearch,
      options,
      loading = false,
      failed = false,
      hasMore = false,
      disabled = false,
      error,
      onBlur,
    },
    ref,
  ) {
    const { t } = useTranslation();
    const listId = useId();
    const [open, setOpen] = useState(false);
    /** `null` until the user types; the input then shows the selection. */
    const [query, setQuery] = useState<string | null>(null);
    const [activeIndex, setActiveIndex] = useState(-1);
    /** A typed term has not been sent yet, so `options` belong to an older one. */
    const [waiting, setWaiting] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

    useEffect(() => () => clearTimeout(timer.current), []);

    const busy = waiting || loading;
    const shown = busy || failed ? [] : options;
    const active = open ? shown[activeIndex] : undefined;
    const optionId = (index: number): string => `${listId}-${index}`;

    const status = busy
      ? t('common.loading')
      : failed
        ? t('select.failed')
        : options.length === 0
          ? t('select.noResults')
          : hasMore
            ? t('select.more')
            : t('select.results', { count: options.length });

    const show = (): void => {
      if (open || disabled) {
        return;
      }
      setOpen(true);
      setActiveIndex(-1);
      onSearch('');
    };

    const close = (): void => {
      clearTimeout(timer.current);
      setOpen(false);
      setQuery(null);
      setWaiting(false);
    };

    const type = (term: string): void => {
      setOpen(true);
      setQuery(term);
      setActiveIndex(-1);
      setWaiting(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        setWaiting(false);
        onSearch(term.trim());
      }, SEARCH_DEBOUNCE_MS);
    };

    const choose = (option: SelectOption): void => {
      onChange(option);
      close();
    };

    const move = (step: 1 | -1): void => {
      if (shown.length === 0) {
        return;
      }
      const from = activeIndex < 0 && step < 0 ? 0 : activeIndex;
      const next = (from + step + shown.length) % shown.length;
      setActiveIndex(next);
      document.getElementById(optionId(next))?.scrollIntoView?.({ block: 'nearest' });
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (open) {
          move(event.key === 'ArrowDown' ? 1 : -1);
        } else {
          show();
        }
      } else if (event.key === 'Enter' && open) {
        // Never submits the form while the list is open.
        event.preventDefault();
        if (active) {
          choose(active);
        }
      } else if (event.key === 'Escape' && open) {
        // A surrounding dialog must not close as well.
        event.preventDefault();
        close();
      }
    };

    return (
      <Field label={label} required={required} error={error}>
        {(control) => (
          <div className="combobox">
            <div className="combobox__row">
              <Input
                {...control}
                ref={ref}
                type="text"
                role="combobox"
                autoComplete="off"
                aria-expanded={open}
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={active ? optionId(activeIndex) : undefined}
                placeholder={t('select.placeholder')}
                disabled={disabled}
                value={query ?? value?.label ?? ''}
                onChange={(event) => type(event.target.value)}
                onClick={show}
                onKeyDown={handleKeyDown}
                onBlur={() => {
                  close();
                  onBlur?.();
                }}
              />
              {value && !disabled && (
                <Button
                  aria-label={t('select.clear', { label })}
                  onClick={() => {
                    onChange(null);
                    close();
                  }}
                >
                  <span aria-hidden="true">×</span>
                </Button>
              )}
            </div>
            <div
              className={classNames(
                'combobox__popup',
                !open && 'combobox__popup--closed',
              )}
              // Keeps the focus in the input while the list is clicked or scrolled.
              onMouseDown={(event) => event.preventDefault()}
            >
              <ul
                id={listId}
                className="combobox__list"
                role="listbox"
                aria-label={label}
              >
                {open &&
                  shown.map((option, index) => (
                    <li
                      key={option.value}
                      id={optionId(index)}
                      role="option"
                      aria-selected={option.value === value?.value}
                      className={classNames(
                        'combobox__option',
                        index === activeIndex && 'combobox__option--active',
                      )}
                      onClick={() => choose(option)}
                    >
                      {option.label}
                    </li>
                  ))}
              </ul>
              <div className="combobox__status" aria-live="polite">
                {open && status}
              </div>
            </div>
          </div>
        )}
      </Field>
    );
  },
);
