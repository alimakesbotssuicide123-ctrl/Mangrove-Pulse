import { useState, type FormEvent } from 'react';
import { AlertTriangle, ClipboardList, Loader2, Lock, Shield, UserCheck } from 'lucide-react';
import type { Translations } from '../lib/i18n.ts';
import type { PublicUser, ScreenId } from '../types/report.ts';

interface StaffLoginScreenProps {
  t: Translations;
  loginEnabled: boolean;
  currentUser: PublicUser | null;
  onLoginSuccess: (token: string, user: PublicUser) => void;
  onLogout: () => void;
  onNavigate: (screen: ScreenId) => void;
}

export function StaffLoginScreen({
  t,
  loginEnabled,
  currentUser,
  onLoginSuccess,
  onLogout,
  onNavigate,
}: StaffLoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setErrorMsg(t.staffLogin.errorMissingFields);
      return;
    }

    setErrorMsg('');
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUser, password }),
      });

      const data = (await res.json()) as {
        token?: unknown;
        user?: PublicUser;
        loginDisabled?: boolean;
      };

      if (!res.ok || typeof data.token !== 'string' || !data.user) {
        setErrorMsg(
          data.loginDisabled ? t.staffLogin.disabledBody : t.staffLogin.errorInvalid
        );
        return;
      }

      setPassword('');
      onLoginSuccess(data.token, data.user);
    } catch {
      setErrorMsg(t.staffLogin.errorInvalid);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (currentUser) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl bg-white border border-teal-950/10 p-5 sm:p-8 shadow-xs space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 shrink-0">
            <UserCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold text-teal-900/65">
              {t.staffLogin.signedInTitle}
            </p>
            <h1 className="text-xl font-bold text-teal-950">
              {currentUser.displayName}
            </h1>
            <p className="text-xs text-teal-900/70">
              <span dir="ltr" className="inline-block">@{currentUser.username}</span> · {t.staffLogin.signedInRole[currentUser.role]}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.staffLogin.goToReports}</span>
          </button>

          {currentUser.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-teal-900/20 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-950 hover:bg-teal-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
            >
              <Shield className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span>{t.staffLogin.goToAdmin}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-teal-900/20 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-rose-50 hover:text-rose-900 hover:border-rose-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <span>{t.nav.logout}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-3xl bg-white border border-teal-950/10 p-5 sm:p-8 shadow-xs space-y-6">
      <div className="space-y-1.5">
        <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-teal-950">
          {t.staffLogin.title}
        </h1>
        <p className="text-sm text-teal-900/75">{t.staffLogin.subtitle}</p>
      </div>

      {!loginEnabled ? (
        <div
          role="status"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-1.5 text-amber-950"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>{t.staffLogin.disabledTitle}</span>
          </div>
          <p className="text-xs sm:text-sm leading-relaxed">
            {t.staffLogin.disabledBody}
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="staff-username"
              className="block text-sm font-semibold text-teal-950"
            >
              {t.staffLogin.usernameLabel}
            </label>
            <input
              id="staff-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full min-h-[46px] rounded-xl border border-teal-950/15 bg-white px-3.5 py-2 text-base text-teal-950 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="staff-password"
              className="block text-sm font-semibold text-teal-950"
            >
              {t.staffLogin.passwordLabel}
            </label>
            <input
              id="staff-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-[46px] rounded-xl border border-teal-950/15 bg-white px-3.5 py-2 text-base text-teal-950 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-900"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-teal-700 px-5 py-3 text-base font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            {isSubmitting && (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            )}
            <span>
              {isSubmitting
                ? t.staffLogin.submittingButton
                : t.staffLogin.submitButton}
            </span>
          </button>
        </form>
      )}
    </div>
  );
}
