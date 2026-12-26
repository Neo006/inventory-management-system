import { forwardRef, type ComponentPropsWithoutRef, type MouseEvent } from 'react';

import { classNames } from './classNames';
import { Spinner } from './Spinner';

export interface ButtonProps extends ComponentPropsWithoutRef<'button'> {
  variant?: 'primary' | 'secondary' | 'danger';
  /** Ignores clicks but stays focusable, so that focus is not lost while waiting. */
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    loading = false,
    type = 'button',
    className,
    onClick,
    children,
    ...props
  },
  ref,
) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>): void => {
    if (loading) {
      // Also stops a submit button from submitting its form.
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      {...props}
      ref={ref}
      type={type}
      className={classNames('button', `button--${variant}`, className)}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={handleClick}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
});
