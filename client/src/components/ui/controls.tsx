import { forwardRef, type ComponentPropsWithoutRef } from 'react';

import { classNames } from './classNames';

export const Input = forwardRef<HTMLInputElement, ComponentPropsWithoutRef<'input'>>(
  function Input({ className, ...props }, ref) {
    return <input {...props} ref={ref} className={classNames('control', className)} />;
  },
);

export const TextArea = forwardRef<
  HTMLTextAreaElement,
  ComponentPropsWithoutRef<'textarea'>
>(function TextArea({ className, ...props }, ref) {
  return (
    <textarea
      rows={4}
      {...props}
      ref={ref}
      className={classNames('control', className)}
    />
  );
});

export const Select = forwardRef<HTMLSelectElement, ComponentPropsWithoutRef<'select'>>(
  function Select({ className, ...props }, ref) {
    return <select {...props} ref={ref} className={classNames('control', className)} />;
  },
);
