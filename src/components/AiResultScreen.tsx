import { Activity, AlertTriangle, CheckCircle2, ClipboardList, ExternalLink, Info, Loader2, MapPin, PlusCircle, ShieldAlert, Sparkles } from 'lucide-react';
import { buildGoogleMapsUrl, resolveVerificationStatus } from '../lib/reportUtils.ts';
import { PRIVACY_COPY } from '../lib/privacyCopy.ts';
import type { Translations } from '../lib/i18n.ts';
import { AL_DHAFRA_ZONE_LOCATIONS } from '../lib/zoneLocations.ts';
import { resolveReportZoneId } from '../lib/zoneRisk.ts';
import type { Language, MangroveReport } from '../types/report.ts';
import { SeverityBadge } from './SeverityBadge.tsx';

interface AiResultScreenProps {
  language: Language;
  t: Translations;
  isLoading: boolean;
  report: MangroveReport | null;
  saveError: 'rate_limit' | 'too_large' | 'generic' | null;
  canViewZoneDetail?: boolean;
  onViewReports: () => void;
  onViewZone: (zoneId: string) => void;
  onReportAnother: () => void;
}

export function AiResultScreen({
  language,
  t,
  isLoading,
  report,
  saveError,
  canViewZoneDetail = false,
  onViewReports,
  onViewZone,
  onReportAnother,
}: AiResultScreenProps) {
  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl bg-white border border-teal-950/10 p-6 sm:p-12 text-center space-y-4 shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
          <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-teal-950">
          {t.result.loadingTitle}
        </h1>
        <p className="text-sm sm:text-base text-teal-900/70">
          {t.result.loadingSubtitle}
        </p>
      </div>
    );
  }

  if (!report) {
    return null;
  }

  const mapsUrl = buildGoogleMapsUrl(report.location);
  const linkedZoneId = resolveReportZoneId(report);
  const linkedZone = linkedZoneId
    ? AL_DHAFRA_ZONE_LOCATIONS.find((z) => z.id === linkedZoneId)
    : undefined;
  const linkedZoneName = linkedZone
    ? language === 'ar'
      ? linkedZone.nameAr
      : linkedZone.name
    : t.outsideMonitoredZones;

  const saveErrorMessage =
    saveError === 'rate_limit'
      ? t.result.saveRateLimitError
      : saveError === 'too_large'
      ? t.result.saveTooLargeError
      : t.result.saveGenericError;

  const isFallback = report.assessmentSource === 'fallback' || report.usedFallback;
  const verificationStatus = resolveVerificationStatus(report);
  const privacy = PRIVACY_COPY[language];
  const isSavedOnServer = !saveError && !report.id.startsWith('pending-');

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="rounded-3xl bg-white border border-teal-950/10 overflow-hidden shadow-xs">
        {report.photoDataUrl && (
          <img
            src={report.photoDataUrl}
            alt={report.assessment.issue}
            className="h-48 sm:h-64 w-full object-cover"
          />
        )}

        <div className="p-4 sm:p-8 space-y-5 sm:space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-teal-950">
              {t.result.title}
            </h1>
            <SeverityBadge
              severity={report.assessment.severity}
              label={`${t.result.severityHeading}: ${t.severity[report.assessment.severity]}`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2" data-testid="result-provenance-badges">
            {isFallback ? (
              <span
                data-testid="assessment-source-fallback"
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-950"
              >
                <Info className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                <span>{t.result.fallbackSourceBadge}</span>
              </span>
            ) : (
              <span
                data-testid="assessment-source-gemini"
                className="inline-flex items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-950"
              >
                <Sparkles className="h-3.5 w-3.5 text-sky-700 shrink-0" aria-hidden="true" />
                <span>{t.result.aiSourceBadge}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-md border border-teal-950/15 bg-teal-50/70 px-2.5 py-1 text-xs font-semibold text-teal-900">
              <ShieldAlert className="h-3.5 w-3.5 text-teal-700 shrink-0" aria-hidden="true" />
              <span>
                {t.result.verificationHeading}: {t.verification[verificationStatus]}
              </span>
            </span>
          </div>

          {saveError ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-950"
            >
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-700 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">{t.result.saveErrorTitle}</p>
                <p>{saveErrorMessage}</p>
              </div>
            </div>
          ) : isFallback ? (
            <div className="flex items-start gap-3 rounded-2xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-950">
              <Info className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
              <p>
                {linkedZoneId
                  ? t.result.fallbackNotice
                  : t.result.fallbackOutsideNotice}
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-950">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
              <p>
                {linkedZoneId
                  ? t.result.savedNotice
                  : t.result.savedOutsideNotice}
              </p>
            </div>
          )}

          <dl className="space-y-4 divide-y divide-teal-950/10">
            <div className="pt-1">
              <dt className="text-xs font-semibold text-teal-900/65">
                {t.result.issueHeading}
              </dt>
              <dd className="mt-1 text-lg font-semibold text-teal-950">
                {report.assessment.issue}
              </dd>
            </div>

            <div className="pt-4">
              <dt className="text-xs font-semibold text-teal-900/65">
                {t.result.summaryHeading}
              </dt>
              <dd className="mt-1 text-base leading-relaxed text-teal-950/85">
                {report.assessment.summary}
              </dd>
            </div>

            <div className="pt-4">
              <dt className="text-xs font-semibold text-teal-900/65">
                {t.result.actionHeading}
              </dt>
              <dd className="mt-1 text-base leading-relaxed text-teal-950/90 font-medium">
                {report.assessment.suggestedAction}
              </dd>
            </div>

            <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <dt className="text-xs font-semibold text-teal-900/65">
                  {t.result.locationHeading}
                </dt>
                <dd className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-teal-950">
                  <MapPin className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
                  <span className="break-words">{report.location.label}</span>
                </dd>
                <div className="mt-1 text-xs text-teal-900/70">
                  {t.result.linkedZoneHeading}: {linkedZoneName}
                </div>
              </div>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-teal-900/15 bg-teal-50 px-3.5 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
              >
                <span>{t.result.openMaps}</span>
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
              </a>
            </div>

            {isSavedOnServer && (
              <div className="pt-4">
                <dt className="text-xs font-semibold text-teal-900/65">
                  {privacy.submissionNotice.reportIdLabel}
                </dt>
                <dd
                  data-testid="result-report-id"
                  className="mt-1 font-mono text-xs sm:text-sm text-teal-950 break-all"
                >
                  <span dir="ltr" className="inline-block">
                    {report.id}
                  </span>
                </dd>
                <p className="mt-1 text-xs text-teal-900/70">
                  {privacy.submissionNotice.reportIdHint}
                </p>
              </div>
            )}
          </dl>

          <div
            role="note"
            data-testid="result-responsible-ai-disclaimer"
            className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs sm:text-sm leading-relaxed text-amber-950"
          >
            {privacy.responsibleAi.shortNotice}
          </div>

          <div
            className={`grid grid-cols-1 gap-3 pt-2 ${
              canViewZoneDetail && linkedZoneId ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
            }`}
          >
            <button
              type="button"
              onClick={onViewReports}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
            >
              <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.result.viewReportsBtn}</span>
            </button>
            {canViewZoneDetail && linkedZoneId && (
              <button
                type="button"
                onClick={() => onViewZone(linkedZoneId)}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-teal-900/20 bg-teal-50/70 px-4 py-3 text-sm font-semibold text-teal-950 hover:bg-teal-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
              >
                <Activity className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                <span>{t.result.viewZoneBtn}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onReportAnother}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-teal-900/20 bg-white px-4 py-3 text-sm font-semibold text-teal-950 hover:bg-teal-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
            >
              <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.result.reportAnotherBtn}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
