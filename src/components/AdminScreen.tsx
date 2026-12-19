import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  FlaskConical,
  KeyRound,
  Loader2,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { Translations } from '../lib/i18n.ts';
import type {
  Language,
  MangroveReport,
  MangroveZone,
  PublicUser,
  ZoneRiskBreakdown,
} from '../types/report.ts';
import { AdminPrivacySection } from './AdminPrivacySection.tsx';
import { SeverityBadge } from './SeverityBadge.tsx';

interface AdminScreenProps {
  language: Language;
  t: Translations;
  token: string;
  reports: MangroveReport[];
  demoEnabled: boolean;
  zoneRanking: Array<{ zone: MangroveZone; risk: ZoneRiskBreakdown }>;
  isLoadingDemoZones: boolean;
  onToggleDemoMode: (enabled: boolean) => Promise<boolean>;
  onOpenPriority: () => void;
  onSelectZone: (zoneId: string) => void;
  onLoadSamples: () => Promise<boolean>;
  onClearSamples: () => Promise<boolean>;
  onUpdateReportPrivacy: (
    reportId: string,
    patch: { note?: string; locationLabel?: string; clearCoordinates?: boolean }
  ) => Promise<boolean>;
  onDeleteReport: (reportId: string) => Promise<boolean>;
  onAuthExpired: () => void;
}

export function AdminScreen({
  language,
  t,
  token,
  reports,
  demoEnabled,
  zoneRanking,
  isLoadingDemoZones,
  onToggleDemoMode,
  onOpenPriority,
  onSelectZone,
  onLoadSamples,
  onClearSamples,
  onUpdateReportPrivacy,
  onDeleteReport,
  onAuthExpired,
}: AdminScreenProps) {
  const [staffList, setStaffList] = useState<PublicUser[]>([]);
  const [isLoadingStaff, setIsLoadingStaff] = useState(true);
  const [staffError, setStaffError] = useState('');

  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createMessage, setCreateMessage] = useState('');
  const [createError, setCreateError] = useState('');

  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [busyStaffId, setBusyStaffId] = useState<string | null>(null);
  const [rowMessage, setRowMessage] = useState('');

  const [isTogglingDemo, setIsTogglingDemo] = useState(false);
  const [isDemoBusy, setIsDemoBusy] = useState(false);
  const [demoNotice, setDemoNotice] = useState('');
  const [demoError, setDemoError] = useState('');

  const sampleCount = reports.filter(
    (r) => r.isSample || r.id.startsWith('sample-')
  ).length;

  useEffect(() => {
    setDemoNotice('');
    setDemoError('');
  }, [demoEnabled]);

  const fetchStaff = useCallback(async () => {
    setIsLoadingStaff(true);
    setStaffError('');
    try {
      const res = await fetch('/api/staff', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { staff?: PublicUser[]; error?: string };
      if (!res.ok || !Array.isArray(data.staff)) {
        setStaffError(data.error || 'Could not load staff list.');
        return;
      }
      setStaffList(data.staff);
    } catch {
      setStaffError('Could not load staff list.');
    } finally {
      setIsLoadingStaff(false);
    }
  }, [onAuthExpired, token]);

  useEffect(() => {
    void fetchStaff();
  }, [fetchStaff]);

  async function handleCreateStaff(e: FormEvent) {
    e.preventDefault();
    if (isCreating) return;
    setCreateError('');
    setCreateMessage('');
    setIsCreating(true);
    try {
      const res = await fetch('/api/staff', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          username: newUsername.trim(),
          displayName: newDisplayName.trim(),
          password: newPassword,
        }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok || !data.user) {
        setCreateError(data.error || 'Could not create staff account.');
        return;
      }
      setStaffList((prev) => [...prev, data.user!]);
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setCreateMessage(t.admin.createdNotice);
    } catch {
      setCreateError('Could not create staff account.');
    } finally {
      setIsCreating(false);
    }
  }

  async function handleToggleActive(staffUser: PublicUser) {
    setBusyStaffId(staffUser.id);
    setRowMessage('');
    setStaffError('');
    try {
      const res = await fetch(`/api/staff/${staffUser.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ active: !staffUser.active }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok || !data.user) {
        setStaffError(data.error || 'Could not update staff account.');
        return;
      }
      setStaffList((prev) =>
        prev.map((u) => (u.id === staffUser.id ? data.user! : u))
      );
    } catch {
      setStaffError('Could not update staff account.');
    } finally {
      setBusyStaffId(null);
    }
  }

  async function handleSaveResetPassword(e: FormEvent, staffId: string) {
    e.preventDefault();
    setBusyStaffId(staffId);
    setRowMessage('');
    setStaffError('');
    try {
      const res = await fetch(`/api/staff/${staffId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ password: resetPasswordValue }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok || !data.user) {
        setStaffError(data.error || 'Could not reset password.');
        return;
      }
      setResetTargetId(null);
      setResetPasswordValue('');
      setRowMessage(t.admin.passwordUpdatedNotice);
    } catch {
      setStaffError('Could not reset password.');
    } finally {
      setBusyStaffId(null);
    }
  }

  async function handleToggleDemo(nextEnabled: boolean) {
    if (isTogglingDemo) return;
    setIsTogglingDemo(true);
    setDemoError('');
    setDemoNotice('');
    try {
      const ok = await onToggleDemoMode(nextEnabled);
      if (!ok) {
        setDemoError(t.admin.demoToggleError);
      }
    } catch {
      setDemoError(t.admin.demoToggleError);
    } finally {
      setIsTogglingDemo(false);
    }
  }

  async function handleLoadDemo() {
    setIsDemoBusy(true);
    setDemoNotice('');
    setDemoError('');
    try {
      const ok = await onLoadSamples();
      if (ok) {
        setDemoNotice(t.admin.samplesLoadedNotice);
      } else {
        setDemoError(t.admin.demoToggleError);
      }
    } finally {
      setIsDemoBusy(false);
    }
  }

  async function handleClearDemo() {
    setIsDemoBusy(true);
    setDemoNotice('');
    setDemoError('');
    try {
      const ok = await onClearSamples();
      if (ok) {
        setDemoNotice(t.admin.samplesClearedNotice);
      } else {
        setDemoError(t.admin.demoToggleError);
      }
    } finally {
      setIsDemoBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-teal-800">
          <Shield className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-teal-950">
            {t.admin.title}
          </h1>
        </div>
        <p className="text-sm sm:text-base text-teal-900/75">{t.admin.subtitle}</p>
      </div>

      {/* Demo Mode Section (Admin Only) */}
      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-6 shadow-xs space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-teal-950">{t.admin.demoTitle}</h2>
          <p className="text-sm text-teal-900/70">{t.admin.demoSubtitle}</p>
        </div>

        <div className="flex flex-col gap-2.5 rounded-2xl border border-teal-950/10 bg-teal-50/40 p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                id="demo-data-toggle-label"
                className="text-sm font-bold text-teal-950"
              >
                {t.admin.demoToggleLabel}
              </span>
              <span
                data-testid="demo-mode-status"
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                  demoEnabled
                    ? 'border-amber-300 bg-amber-100 text-amber-950'
                    : 'border-teal-950/15 bg-white text-teal-900/75'
                }`}
              >
                {demoEnabled ? t.admin.demoStateOn : t.admin.demoStateOff}
              </span>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={demoEnabled}
              aria-labelledby="demo-data-toggle-label"
              disabled={isTogglingDemo}
              onClick={() => void handleToggleDemo(!demoEnabled)}
              data-testid="demo-data-toggle"
              className={`inline-flex min-h-[44px] items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                demoEnabled
                  ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200/80'
                  : 'border-teal-900/20 bg-white text-teal-900 hover:bg-teal-50'
              }`}
            >
              {isTogglingDemo ? (
                <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    demoEnabled ? 'bg-amber-600' : 'bg-teal-950/25'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                      demoEnabled
                        ? language === 'ar'
                          ? '-translate-x-4'
                          : 'translate-x-4'
                        : language === 'ar'
                        ? '-translate-x-0.5'
                        : 'translate-x-0.5'
                    }`}
                  />
                </span>
              )}
              <span>{demoEnabled ? t.admin.demoStateOn : t.admin.demoStateOff}</span>
            </button>
          </div>
          <p className="text-xs text-teal-900/75 leading-relaxed">
            {demoEnabled ? t.admin.demoModeOnHint : t.admin.demoModeOffHint}
          </p>
        </div>

        {demoError && (
          <p role="alert" className="text-xs font-medium text-rose-800">
            {demoError}
          </p>
        )}

        {demoEnabled && (
          <>
            <div
              role="note"
              data-testid="demo-data-disclaimer"
              className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs sm:text-sm text-amber-950 space-y-1.5"
            >
              <div className="flex items-start gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{t.demoDataDisclaimer}</span>
              </div>
              <p className="ps-6 text-amber-950/90 leading-relaxed">
                <strong>{t.experimentalScoreLabel}:</strong>{' '}
                {t.experimentalScoreExplanation}
              </p>
            </div>

            <div className="space-y-3 rounded-2xl border border-teal-950/10 bg-teal-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-teal-950">
                    {t.admin.demoZonesTitle}
                  </h3>
                  <p className="text-xs text-teal-900/75">
                    {t.admin.demoZonesSubtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenPriority}
                  className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-teal-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                >
                  <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t.admin.openPriorityListBtn}</span>
                </button>
              </div>

              {isLoadingDemoZones ? (
                <div className="flex items-center gap-2 text-xs text-teal-900/75">
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  <span>{t.admin.loadingDemoZones}</span>
                </div>
              ) : (
                <ul
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
                  data-testid="admin-demo-zones"
                >
                  {zoneRanking.map(({ zone, risk }) => {
                    const zoneName = language === 'ar' ? zone.nameAr : zone.name;
                    return (
                      <li key={zone.id}>
                        <button
                          type="button"
                          onClick={() => onSelectZone(zone.id)}
                          className="w-full rounded-xl border border-teal-950/10 bg-white p-3 text-start hover:border-teal-700/40 hover:bg-teal-50/40 transition-colors space-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs sm:text-sm font-semibold text-teal-950 leading-snug">
                              {zoneName}
                            </span>
                            <SeverityBadge
                              severity={risk.riskTier}
                              label={t.severity[risk.riskTier]}
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-teal-900/75 tabular-nums">
                            <span>
                              {t.experimentalScoreLabel}:{' '}
                              <strong dir="ltr" className="inline-block text-teal-950">
                                {risk.totalScore}/100
                              </strong>
                            </span>
                            <span dir="ltr" className="inline-block">
                              NDVI {risk.latestNdvi.toFixed(2)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                            <span className="rounded border border-amber-300/70 bg-amber-50 px-1.5 py-0.5 text-amber-950">
                              {t.demoDataTag}
                            </span>
                            {zone.provenance === 'simulated' && (
                              <span className="rounded border border-amber-300/70 bg-amber-50/60 px-1.5 py-0.5 text-amber-950">
                                {t.provenanceSimulatedTag}
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <p className="text-xs font-semibold text-teal-800 tabular-nums">
              {t.admin.sampleCountLabel(sampleCount)}
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => void handleLoadDemo()}
                disabled={isDemoBusy}
                className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-teal-900/20 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
              >
                <FlaskConical className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
                <span>{t.admin.loadSamplesBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleClearDemo()}
                disabled={isDemoBusy || sampleCount === 0}
                className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-teal-900/15 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-rose-50 hover:text-rose-900 hover:border-rose-200 disabled:opacity-45 disabled:pointer-events-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.admin.clearSamplesBtn}</span>
              </button>
            </div>

            {demoNotice && (
              <p className="text-sm font-medium text-emerald-800">{demoNotice}</p>
            )}
          </>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Create Staff Account */}
        <section className="lg:col-span-5 rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-teal-950">
              {t.admin.createTitle}
            </h2>
          </div>

          <form onSubmit={handleCreateStaff} noValidate className="space-y-3.5">
            <div className="space-y-1">
              <label
                htmlFor="new-staff-username"
                className="block text-xs font-semibold text-teal-950"
              >
                {t.admin.usernameLabel}
              </label>
              <input
                id="new-staff-username"
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder={t.admin.usernamePlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-teal-950/15 bg-white px-3.5 py-2 text-base sm:text-sm text-teal-950 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="new-staff-display"
                className="block text-xs font-semibold text-teal-950"
              >
                {t.admin.displayNameLabel}
              </label>
              <input
                id="new-staff-display"
                type="text"
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder={t.admin.displayNamePlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-teal-950/15 bg-white px-3.5 py-2 text-base sm:text-sm text-teal-950 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="new-staff-password"
                className="block text-xs font-semibold text-teal-950"
              >
                {t.admin.tempPasswordLabel}
              </label>
              <input
                id="new-staff-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t.admin.tempPasswordPlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-teal-950/15 bg-white px-3.5 py-2 text-base sm:text-sm text-teal-950 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>

            {createError && (
              <p role="alert" className="text-xs font-medium text-rose-800">
                {createError}
              </p>
            )}
            {createMessage && (
              <p className="text-xs font-medium text-emerald-800">{createMessage}</p>
            )}

            <button
              type="submit"
              disabled={isCreating}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
            >
              {isCreating && (
                <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
              )}
              <span>
                {isCreating ? t.admin.creatingButton : t.admin.createButton}
              </span>
            </button>
          </form>
        </section>

        {/* Staff Accounts List */}
        <section className="lg:col-span-7 rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-teal-950">
              {t.admin.staffListTitle}
            </h2>
          </div>

          {staffError && (
            <p role="alert" className="text-sm font-medium text-rose-800">
              {staffError}
            </p>
          )}
          {rowMessage && (
            <p className="text-sm font-medium text-emerald-800">{rowMessage}</p>
          )}

          {isLoadingStaff ? (
            <div className="flex items-center gap-2 text-sm text-teal-900/70">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
              <span>{t.admin.loadingStaff}</span>
            </div>
          ) : (
            <ul className="divide-y divide-teal-950/10" data-testid="admin-staff-list">
              {staffList.map((member) => {
                const isResetting = resetTargetId === member.id;
                const isBusy = busyStaffId === member.id;

                return (
                  <li key={member.id} className="py-3.5 first:pt-1 last:pb-1 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-teal-950">
                            {member.displayName}
                          </span>
                          <span className="inline-flex items-center rounded-md border border-teal-950/15 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-900">
                            {t.staffLogin.signedInRole[member.role]}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              member.active
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                : 'border-rose-200 bg-rose-50 text-rose-900'
                            }`}
                          >
                            {member.active
                              ? t.admin.statusActive
                              : t.admin.statusDisabled}
                          </span>
                        </div>
                        <p className="text-xs text-teal-900/65">
                          <span dir="ltr" className="inline-block">
                            @{member.username}
                          </span>
                        </p>
                      </div>

                      {member.role !== 'admin' && (
                        <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleActive(member)}
                            className="flex-1 sm:flex-initial inline-flex min-h-[44px] items-center justify-center rounded-xl border border-teal-900/20 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                          >
                            {member.active ? t.admin.disableBtn : t.admin.enableBtn}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setResetTargetId(isResetting ? null : member.id);
                              setResetPasswordValue('');
                            }}
                            className="flex-1 sm:flex-initial inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-teal-900/20 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                          >
                            <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{t.admin.resetPasswordBtn}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {isResetting && (
                      <form
                        onSubmit={(e) => void handleSaveResetPassword(e, member.id)}
                        className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-2.5 rounded-2xl bg-teal-50/50 border border-teal-950/10 p-3"
                      >
                        <div className="w-full sm:flex-1 sm:min-w-[180px] space-y-1">
                          <label
                            htmlFor={`reset-pw-${member.id}`}
                            className="block text-xs font-semibold text-teal-950"
                          >
                            {t.admin.newPasswordLabel} ({member.displayName})
                          </label>
                          <input
                            id={`reset-pw-${member.id}`}
                            type="password"
                            value={resetPasswordValue}
                            onChange={(e) => setResetPasswordValue(e.target.value)}
                            placeholder={t.admin.tempPasswordPlaceholder}
                            className="w-full min-h-[44px] rounded-xl border border-teal-950/15 bg-white px-3 py-1.5 text-base sm:text-sm text-teal-950 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                          />
                        </div>
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="flex-1 sm:flex-initial min-h-[44px] rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                          >
                            {t.admin.savePasswordBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetTargetId(null);
                              setResetPasswordValue('');
                            }}
                            className="flex-1 sm:flex-initial min-h-[44px] rounded-xl border border-teal-950/15 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-50"
                          >
                            {t.admin.cancelBtn}
                          </button>
                        </div>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <AdminPrivacySection
        language={language}
        reports={reports}
        onUpdateReportPrivacy={onUpdateReportPrivacy}
        onDeleteReport={onDeleteReport}
      />
    </div>
  );
}
