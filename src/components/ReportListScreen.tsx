import { useState, type FormEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Hand,
  Loader2,
  Lock,
  MapPin,
  RotateCcw,
  Users,
} from 'lucide-react';
import {
  buildGoogleMapsUrl,
  formatReportTimestamp,
  resolveReportStatus,
  resolveVerificationStatus,
} from '../lib/reportUtils.ts';
import type { Translations } from '../lib/i18n.ts';
import { AL_DHAFRA_ZONE_LOCATIONS } from '../lib/zoneLocations.ts';
import { resolveReportZoneId } from '../lib/zoneRisk.ts';
import type {
  Language,
  MangroveReport,
  PublicUser,
  VerificationStatus,
} from '../types/report.ts';
import { ReportStatusBadge } from './ReportStatusBadge.tsx';
import { SeverityBadge } from './SeverityBadge.tsx';

interface ReportListScreenProps {
  language: Language;
  t: Translations;
  reports: MangroveReport[];
  isLoading: boolean;
  loadError: boolean;
  currentUser: PublicUser | null;
  onStartReport: () => void;
  onToggleRespond: (reportId: string) => Promise<void>;
  onUpdateVerification: (
    reportId: string,
    status: VerificationStatus
  ) => Promise<void>;
  onClearReport: (reportId: string, note: string) => Promise<boolean>;
  onReopenReport: (reportId: string) => Promise<void>;
}

const VERIFICATION_OPTIONS: VerificationStatus[] = [
  'unverified',
  'verified',
  'false_alarm',
];

export function ReportListScreen({
  language,
  t,
  reports,
  isLoading,
  loadError,
  currentUser,
  onStartReport,
  onToggleRespond,
  onUpdateVerification,
  onClearReport,
  onReopenReport,
}: ReportListScreenProps) {
  const [activeTab, setActiveTab] = useState<'active' | 'cleared'>('active');
  const [busyReportId, setBusyReportId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const [clearTarget, setClearTarget] = useState<MangroveReport | null>(null);
  const [clearNote, setClearNote] = useState('');
  const [clearError, setClearError] = useState('');
  const [isClearing, setIsClearing] = useState(false);

  const isStaff =
    currentUser?.role === 'staff' || currentUser?.role === 'admin';

  const activeReports = reports.filter(
    (r) => resolveReportStatus(r) !== 'cleared'
  );
  const clearedReports = reports.filter(
    (r) => resolveReportStatus(r) === 'cleared'
  );
  const visibleReports = activeTab === 'active' ? activeReports : clearedReports;

  async function runAction(reportId: string, fn: () => Promise<void>) {
    setBusyReportId(reportId);
    setActionError('');
    try {
      await fn();
    } catch {
      setActionError(t.reportList.actionError);
    } finally {
      setBusyReportId(null);
    }
  }

  async function handleConfirmClear(e: FormEvent) {
    e.preventDefault();
    if (!clearTarget) return;
    if (!clearNote.trim()) {
      setClearError(t.reportList.clearDialogErrorEmpty);
      return;
    }

    setClearError('');
    setIsClearing(true);
    try {
      const ok = await onClearReport(clearTarget.id, clearNote.trim());
      if (ok) {
        setClearTarget(null);
        setClearNote('');
      } else {
        setClearError(t.reportList.actionError);
      }
    } finally {
      setIsClearing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-teal-950">
            {t.reportList.title}
          </h1>
          <p className="text-sm sm:text-base text-teal-900/70">
            {t.reportList.subtitle}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={t.reportList.title}
          className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex rounded-2xl border border-teal-950/15 bg-white p-1 gap-1 self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'active'}
            onClick={() => setActiveTab('active')}
            className={`min-h-[44px] rounded-xl px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-semibold transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
              activeTab === 'active'
                ? 'bg-teal-700 text-white'
                : 'text-teal-900/75 hover:bg-teal-50'
            }`}
          >
            {t.reportList.tabActive} ({activeReports.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cleared'}
            onClick={() => setActiveTab('cleared')}
            className={`min-h-[44px] rounded-xl px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-semibold transition-colors tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
              activeTab === 'cleared'
                ? 'bg-teal-700 text-white'
                : 'text-teal-900/75 hover:bg-teal-50'
            }`}
          >
            {t.reportList.tabCleared} ({clearedReports.length})
          </button>
        </div>
      </div>

      {!isStaff && (
        <div
          role="note"
          data-testid="public-privacy-notice"
          className="flex items-start gap-2.5 rounded-2xl border border-teal-950/10 bg-teal-50/70 px-4 py-3 text-xs sm:text-sm text-teal-900/85"
        >
          <Lock className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{t.reportList.privacyNotice}</span>
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          {t.reportList.loadError}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          {actionError}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-3xl bg-white border border-teal-950/10 p-10 text-center flex items-center justify-center gap-2.5 text-sm text-teal-900/75">
          <Loader2 className="h-5 w-5 animate-spin text-teal-700" aria-hidden="true" />
          <span>{t.reportList.loadingReports}</span>
        </div>
      ) : visibleReports.length === 0 ? (
        <div className="rounded-3xl bg-white border border-teal-950/10 p-8 sm:p-12 text-center space-y-4 shadow-xs">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
            <ClipboardList className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-semibold text-teal-950">
            {activeTab === 'active'
              ? t.reportList.emptyTitle
              : t.reportList.emptyClearedTitle}
          </h2>
          <p className="mx-auto max-w-md text-sm sm:text-base text-teal-900/70">
            {activeTab === 'active'
              ? t.reportList.emptySubtitle
              : t.reportList.emptyClearedSubtitle}
          </p>
          {activeTab === 'active' && (
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onStartReport}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-teal-700 px-6 py-3 text-sm font-semibold text-white hover:bg-teal-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
              >
                <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t.reportList.emptyCta}</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="report-list">
          {visibleReports.map((report) => {
            const mapsUrl = buildGoogleMapsUrl(report.location);
            const formattedTime = formatReportTimestamp(report.createdAt, language);
            const issueLabel = report.assessment.issue || t.issues[report.issueType];
            const zoneId = resolveReportZoneId(report);
            const matchedZone = zoneId
              ? AL_DHAFRA_ZONE_LOCATIONS.find((z) => z.id === zoneId)
              : undefined;
            const zoneName = matchedZone
              ? language === 'ar'
                ? matchedZone.nameAr
                : matchedZone.name
              : t.outsideMonitoredZones;
            const verificationStatus = resolveVerificationStatus(report);
            const status = resolveReportStatus(report);
            const responders = report.responders ?? [];
            const isRespondingYou = Boolean(
              currentUser && responders.some((r) => r.staffId === currentUser.id)
            );
            const isSampleReport = Boolean(
              report.isSample || report.id.startsWith('sample-')
            );
            const isFallback =
              report.assessmentSource === 'fallback' || Boolean(report.usedFallback);
            const showPhoto = Boolean(report.photoDataUrl) && !report.photoRedacted;
            const showMapsLink = !report.coordinatesRedacted;
            const isBusy = busyReportId === report.id;

            return (
              <li
                key={report.id}
                className="rounded-2xl bg-white border border-teal-950/10 overflow-hidden shadow-xs flex flex-col"
              >
                <div className="flex items-start gap-3 sm:gap-4 p-4 sm:p-5">
                  {showPhoto ? (
                    <img
                      src={report.photoDataUrl}
                      alt={issueLabel}
                      className="h-20 w-20 sm:h-24 sm:w-24 shrink-0 rounded-xl object-cover bg-teal-50 border border-teal-950/10"
                    />
                  ) : (
                    <div
                      className="h-20 w-20 sm:h-24 sm:w-24 shrink-0 rounded-xl bg-teal-50 border border-teal-950/10 flex flex-col items-center justify-center gap-1 p-1.5 text-center text-teal-800/75"
                      aria-label={t.reportList.photoStaffOnly}
                    >
                      <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="text-[10px] font-medium leading-tight">
                        {t.reportList.photoStaffOnly}
                      </span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <h2 className="text-base font-semibold text-teal-950 leading-snug">
                          {issueLabel}
                        </h2>
                        <ReportStatusBadge
                          status={status}
                          label={t.reportStatus[status]}
                        />
                        {isSampleReport && (
                          <span className="inline-flex items-center rounded-md border border-teal-800/20 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-900">
                            {t.sampleTag}
                          </span>
                        )}
                      </div>
                      <SeverityBadge
                        severity={report.assessment.severity}
                        label={t.severity[report.assessment.severity]}
                      />
                    </div>

                    <div className="text-xs text-teal-900/65 tabular-nums flex flex-wrap items-center gap-1.5">
                      <time dateTime={report.createdAt}>{formattedTime}</time>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t.reportList.linkedZonePrefix} {zoneName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          isFallback
                            ? 'font-medium text-amber-900'
                            : 'font-medium text-sky-900'
                        }
                      >
                        {isFallback ? t.reportList.fallbackTag : t.reportList.aiTag}
                      </span>
                    </div>

                    {report.note ? (
                      <p className="text-sm text-teal-950/80 line-clamp-2">
                        {t.reportList.notePrefix} {report.note}
                      </p>
                    ) : (
                      report.noteRedacted && (
                        <p className="text-xs text-teal-900/60 italic">
                          {t.reportList.noteStaffOnly}
                        </p>
                      )
                    )}

                    {isStaff && (
                      <p className="text-[11px] text-teal-900/60 font-mono truncate">
                        <span dir="ltr" className="inline-block">
                          ID: {report.id}
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                {((responders.length > 0 && status !== 'cleared') ||
                  status === 'cleared') && (
                  <div className="px-4 sm:px-5 pb-3 space-y-2">
                    {responders.length > 0 && status !== 'cleared' && (
                      <p className="flex items-start gap-1.5 text-xs font-medium text-amber-950 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                        <Users className="h-3.5 w-3.5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                        <span className="min-w-0 break-words">
                          {t.reportList.respondingPrefix}{' '}
                          {responders.map((r) => r.staffName).join(', ')}
                        </span>
                      </p>
                    )}

                    {status === 'cleared' && (
                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-2 text-xs text-emerald-950 space-y-1">
                        {report.clearedBy && (
                          <p className="font-semibold">
                            {t.reportList.clearedByPrefix} {report.clearedBy}
                            {report.clearedAt
                              ? ` · ${formatReportTimestamp(report.clearedAt, language)}`
                              : ''}
                          </p>
                        )}
                        {report.clearNote && (
                          <p className="break-words">
                            {t.reportList.clearNotePrefix} {report.clearNote}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {isStaff && status !== 'cleared' && (
                  <div className="px-4 sm:px-5 pb-3.5 space-y-3">
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-semibold text-teal-900/70">
                        {t.verification.label}
                      </span>
                      <div
                        role="group"
                        aria-label={`${t.verification.label}: ${issueLabel}`}
                        className="grid grid-cols-3 gap-1.5"
                      >
                        {VERIFICATION_OPTIONS.map((option) => {
                          const active = verificationStatus === option;
                          let stateClass =
                            'border-teal-950/15 bg-white text-teal-900/75 hover:bg-teal-50/70';
                          if (active && option === 'unverified') {
                            stateClass =
                              'border-amber-300 bg-amber-50 text-amber-950 font-semibold';
                          } else if (active && option === 'verified') {
                            stateClass =
                              'border-emerald-400 bg-emerald-50 text-emerald-950 font-semibold';
                          } else if (active && option === 'false_alarm') {
                            stateClass =
                              'border-rose-300 bg-rose-50 text-rose-950 font-semibold';
                          }

                          return (
                            <button
                              key={option}
                              type="button"
                              disabled={isBusy}
                              aria-pressed={active}
                              onClick={() =>
                                void runAction(report.id, () =>
                                  onUpdateVerification(report.id, option)
                                )
                              }
                              className={`min-h-[44px] rounded-xl border px-1.5 sm:px-2 py-1.5 text-[11px] sm:text-xs leading-tight transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${stateClass}`}
                            >
                              {t.verification[option]}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        aria-pressed={isRespondingYou}
                        onClick={() =>
                          void runAction(report.id, () =>
                            onToggleRespond(report.id)
                          )
                        }
                        className={`flex-1 min-w-[130px] min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                          isRespondingYou
                            ? 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
                            : 'border-teal-900/20 bg-white text-teal-900 hover:bg-teal-50'
                        }`}
                      >
                        <Hand className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {isRespondingYou
                            ? t.reportList.respondingYouBtn
                            : t.reportList.respondBtn}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setClearTarget(report);
                          setClearNote('');
                          setClearError('');
                        }}
                        className="flex-1 min-w-[130px] min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-700/25 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-100 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{t.reportList.clearBtn}</span>
                      </button>
                    </div>
                  </div>
                )}

                {isStaff && status === 'cleared' && (
                  <div className="px-4 sm:px-5 pb-3.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void runAction(report.id, () => onReopenReport(report.id))
                      }
                      className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-teal-900/20 bg-white px-3.5 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-50 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.reportList.reopenBtn}</span>
                    </button>
                  </div>
                )}

                <div className="mt-auto flex items-center justify-between gap-2.5 border-t border-teal-950/10 bg-teal-50/40 px-4 py-2 sm:px-5">
                  <span className="min-w-0 flex-1 inline-flex items-center gap-1.5 text-xs font-medium text-teal-900/80">
                    <MapPin className="h-3.5 w-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                    <span className="truncate">{report.location.label}</span>
                  </span>
                  {showMapsLink ? (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100/70 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                    >
                      <span>{t.reportList.openMaps}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="inline-flex min-h-[44px] items-center gap-1 px-2 text-[11px] font-medium text-teal-900/65 whitespace-nowrap shrink-0">
                      <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{t.reportList.gpsStaffOnly}</span>
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {clearTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-teal-950/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-report-dialog-title"
        >
          <form
            onSubmit={handleConfirmClear}
            className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-white border border-teal-950/15 p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="space-y-1">
              <h2
                id="clear-report-dialog-title"
                className="text-lg font-bold text-teal-950"
              >
                {t.reportList.clearDialogTitle}
              </h2>
              <p className="text-sm text-teal-900/75">
                {t.reportList.clearDialogSubtitle}
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="clear-report-note"
                className="block text-sm font-semibold text-teal-950"
              >
                {t.reportList.clearDialogNoteLabel}
              </label>
              <textarea
                id="clear-report-note"
                rows={3}
                value={clearNote}
                onChange={(e) => setClearNote(e.target.value)}
                placeholder={t.reportList.clearDialogNotePlaceholder}
                className="w-full rounded-2xl border border-teal-950/15 bg-white px-3.5 py-2.5 text-base sm:text-sm text-teal-950 placeholder:text-teal-900/45 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
              />
            </div>

            {clearError && (
              <p role="alert" className="text-xs font-medium text-rose-800">
                {clearError}
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={isClearing}
                onClick={() => {
                  setClearTarget(null);
                  setClearNote('');
                  setClearError('');
                }}
                className="w-full sm:w-auto min-h-[44px] rounded-xl border border-teal-950/15 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50"
              >
                {t.reportList.clearDialogCancel}
              </button>
              <button
                type="submit"
                disabled={isClearing}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {isClearing && (
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                )}
                <span>{t.reportList.clearDialogConfirm}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
