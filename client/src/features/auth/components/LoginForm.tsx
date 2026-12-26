import { zodResolver } from '@hookform/resolvers/zod';
import { useState, type ReactElement } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { ApiError } from '../../../lib/api/apiError';
import { LOGIN_FIELD_ERRORS, loginSchema, type LoginValues } from '../loginSchema';
import { useSessionManager } from '../session/sessionContext';

const SUBMIT_ERRORS = {
  UNAUTHORIZED: 'login.errors.credentials',
  ACCOUNT_INACTIVE: 'session.accountInactive',
  TOO_MANY_REQUESTS: 'errors.tooManyRequests',
  VALIDATION_ERROR: 'login.errors.invalid',
  NETWORK_ERROR: 'errors.network',
  TIMEOUT: 'errors.timeout',
  LOCK_TIMEOUT: 'errors.sessionBusy',
  LOCK_LOST: 'errors.sessionBusy',
} as const;

type SubmitError = (typeof SUBMIT_ERRORS)[keyof typeof SUBMIT_ERRORS] | 'errors.generic';

function submitErrorKey(error: unknown): SubmitError {
  const code = error instanceof ApiError ? error.code : '';
  return Object.prototype.hasOwnProperty.call(SUBMIT_ERRORS, code)
    ? SUBMIT_ERRORS[code as keyof typeof SUBMIT_ERRORS]
    : 'errors.generic';
}

export function LoginForm(): ReactElement {
  const { t } = useTranslation();
  const session = useSessionManager();
  const [submitError, setSubmitError] = useState<SubmitError | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const fieldError = (message: string | undefined): string | null => {
    const key = LOGIN_FIELD_ERRORS.find((known) => known === message);
    return key ? t(key) : null;
  };

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      await session.login(values);
    } catch (error) {
      setSubmitError(submitErrorKey(error));
    }
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate>
      {submitError && <p role="alert">{t(submitError)}</p>}
      <p>
        <label htmlFor="login-email">{t('login.email')}</label>
        <input
          id="login-email"
          type="email"
          autoComplete="username"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? 'login-email-error' : undefined}
          {...register('email')}
        />
        {errors.email && (
          <span id="login-email-error">{fieldError(errors.email.message)}</span>
        )}
      </p>
      <p>
        <label htmlFor="login-password">{t('login.password')}</label>
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? 'login-password-error' : undefined}
          {...register('password')}
        />
        {errors.password && (
          <span id="login-password-error">{fieldError(errors.password.message)}</span>
        )}
      </p>
      <button type="submit" disabled={isSubmitting}>
        {t('login.submit')}
      </button>
    </form>
  );
}
