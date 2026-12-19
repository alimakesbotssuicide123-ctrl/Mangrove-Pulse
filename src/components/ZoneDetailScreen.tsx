import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckSquare,
  Database,
  ExternalLink,
  Loader2,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import {
  buildGoogleMapsUrl,
  formatReportTimestamp,
  resolveReportStatus,
  resolveVerificationStatus,
} from '../lib/reportUtils.ts';
import type { Translations } from '../lib/i18n.ts';
import { buildZoneFallbackExplanation, getTopRiskFactors } from '../lib/zoneRisk.ts';
import type {
  Language,
  MangroveReport,
  MangroveZone,
  ZoneRiskBreakdown,
} from '../types/report.ts';
import { ReportStatusBadge } from './ReportStatusBadge.tsx';
import { SeverityBadge } from './SeverityBadge.tsx';

interface ZoneDetailScreenProps {
  language: Language;
  t: Translations;
  token: string;
  zone: MangroveZone;
  risk: ZoneRiskBreakdown;
  linkedReports: MangroveReport[];
  onBack: () => void;
  onStartReport: () => void;
}

function buildPolylinePoints(
  values: number[],
  width: number,
  height: number,
  padX: number,
  padY: number,
  minVal: number,
  maxVal: number
): string {
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const denom = Math.max(0.01, maxVal - minVal);
  return values
    .map((val, idx) => {
      const x = padX + (idx / Math.max(1, values.length - 1)) * plotW;
      const y = padY + (1 - (val - minVal) / denom) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export function ZoneDetailScreen({
  language,
  t,
  token,
  zone,
  risk,
  linkedReports,
  onBack,
  onStartReport,
}: ZoneDetailScreenProps) {
  const zoneName = language === 'ar' ? zone.nameAr : zone.name;
  const BackArrow = language === 'ar' ? ArrowRight : ArrowLeft;

  const [explanation, setExplanation] = useState<string>('');
  const [isLoadingAi, setIsLoadingAi] = useState<boolean>(false);
  const [usedFallback, setUsedFallback] = useState<boolean>(false);

  const fetchExplanation = useCallback(async () => {
    setIsLoadingAi(true);
    const fallbackText = buildZoneFallbackExplanation(zone, risk, language);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12000);

    try {
      const res = await fetch('/api/explain-zone', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          zoneName,
          language,
          metrics: {
            totalScore: risk.totalScore,
            latestDate: risk.latestDate,
            baselineDate: risk.baselineDate,
            latestNdvi: risk.latestNdvi,
            latestNdmi: risk.latestNdmi,
            latestRedEdge: risk.latestRedEdge,
            ndviTrendDelta: risk.ndviTrendDelta,
            sameMonthAnomalyDelta: risk.sameMonthAnomalyDelta,
            ndmiDelta: risk.ndmiDelta,
            redEdgeDelta: risk.redEdgeDelta,
            developmentScore: risk.developmentScore,
            linkedReports90dCount: risk.linkedReports90dCount,
          },
        }),
      });

      if (!res.ok) {
        setExplanation(fallbackText);
        setUsedFallback(true);
      } else {
        const data = (await res.json()) as { explanation?: unknown };
        if (typeof data.explanation === 'string' && data.explanation.trim()) {
          setExplanation(data.explanation.trim());
          setUsedFallback(false);
        } else {
          setExplanation(fallbackText);
          setUsedFallback(true);
        }
      }
    } catch {
      setExplanation(fallbackText);
      setUsedFallback(true);
    } finally {
      window.clearTimeout(timer);
      setIsLoadingAi(false);
    }
  }, [language, risk, token, zone, zoneName]);

  useEffect(() => {
    void fetchExplanation();
  }, [fetchExplanation]);

  const width = 460;
  const height = 210;
  const padX = 36;
  const padY = 22;
  const ndviPoints = buildPolylinePoints(
    zone.monthlySeries.map((p) => p.ndvi),
    width,
    height,
    padX,
    padY,
    0,
    0.8
  );
  const redEdgePoints = buildPolylinePoints(
    zone.monthlySeries.map((p) => p.redEdge),
    width,
    height,
    padX,
    padY,
    0,
    0.8
  );
  const ndmiPoints = buildPolylinePoints(
    zone.monthlySeries.map((p) => p.ndmi),
    width,
    height,
    padX,
    padY,
    0,
    0.8
  );

  const firstDate = zone.monthlySeries[0]?.date ?? '';
  const midDate =
    zone.monthlySeries[Math.floor(zone.monthlySeries.length / 2)]?.date ?? '';
  const lastDate = zone.monthlySeries[zone.monthlySeries.length - 1]?.date ?? '';

  const factors = [
    { label: t.zoneDetail.factors.ndviTrend, score: risk.ndviTrendScore },
    { label: t.zoneDetail.factors.sameMonthAnomaly, score: risk.anomalyScore },
    { label: t.zoneDetail.factors.moistureRedEdge, score: risk.moistureRedEdgeScore },
    { label: t.zoneDetail.factors.developmentProximity, score: risk.developmentScore },
    { label: t.zoneDetail.factors.communityReports, score: risk.communityScore },
  ];

  return (
    <div className="space-y-6">
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-teal-950/15 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
        >
          <BackArrow className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.zoneDetail.backToPriority}</span>
        </button>
      </div>

      <div
        role="note"
        data-testid="demo-data-disclaimer"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 flex items-start gap-2.5"
      >
        <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
        <span className="font-semibold">{t.demoDataDisclaimer}</span>
      </div>

      {/* Zone Header Card */}
      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-8 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-teal-950">
              {zoneName}
            </h1>
            <p className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-teal-900/70 tabular-nums">
              <MapPin className="h-3.5 w-3.5 text-teal-700 shrink-0" aria-hidden="true" />
              <span dir="ltr" className="inline-block tabular-nums">
                {zone.lat.toFixed(4)}, {zone.lng.toFixed(4)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t.zoneDetail.latestMetricsLabel}:{' '}
                <span dir="ltr" className="inline-block tabular-nums">
                  {risk.latestDate}
                </span>
              </span>
            </p>
          </div>

          <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-3 rounded-2xl bg-teal-50/50 sm:bg-transparent p-3.5 sm:p-0 border sm:border-0 border-teal-950/10">
            <div className="text-start sm:text-end tabular-nums">
              <span className="block text-xs font-semibold text-teal-900/75 sm:max-w-[200px] leading-snug">
                {t.zoneDetail.riskScoreLabel}
              </span>
              <span dir="ltr" className="inline-block tabular-nums">
                <span className="text-3xl font-bold text-teal-950">
                  {risk.totalScore}
                </span>
                <span className="text-sm text-teal-900/60">/100</span>
              </span>
            </div>
            <SeverityBadge
              severity={risk.riskTier}
              label={t.severity[risk.riskTier]}
            />
          </div>
        </div>

        <p className="rounded-2xl border border-teal-950/10 bg-teal-50/50 px-3.5 py-2.5 text-xs sm:text-sm text-teal-950/85 leading-relaxed">
          {t.experimentalScoreExplanation}
        </p>

        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-teal-900/75 tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-teal-700 shrink-0" aria-hidden="true" />
            <span>{t.demoPipelineLabel}</span>
          </span>
          <span className="inline-flex items-center rounded-md border border-teal-950/15 bg-teal-50/70 px-2 py-0.5 text-[11px] text-teal-900">
            {t.monthsOfData(zone.monthlySeries.length)}
          </span>
          <span className="inline-flex items-center rounded-md border border-amber-300/70 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-950">
            {t.demoDataTag}
          </span>
          {zone.provenance === 'simulated' && (
            <span className="inline-flex items-center rounded-md border border-amber-300/70 bg-amber-50/70 px-2 py-0.5 text-[11px] text-amber-950">
              {t.provenanceSimulatedTag}
            </span>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Trend Chart */}
        <section className="lg:col-span-7 rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2.5">
            <div>
              <h2 className="text-lg font-semibold text-teal-950">
                {t.zoneDetail.trendTitle}
              </h2>
              <p className="text-xs text-teal-900/65">
                {t.zoneDetail.trendSubtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs font-medium text-teal-950/80 tabular-nums">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#0f766e]" aria-hidden="true" />
                <span dir="ltr" className="inline-block tabular-nums">
                  NDVI {risk.latestNdvi.toFixed(2)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#15803d]" aria-hidden="true" />
                <span dir="ltr" className="inline-block tabular-nums">
                  Red-Edge {risk.latestRedEdge.toFixed(2)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#0369a1]" aria-hidden="true" />
                <span dir="ltr" className="inline-block tabular-nums">
                  NDMI {risk.latestNdmi.toFixed(2)}
                </span>
              </span>
            </div>
          </div>

          <div dir="ltr" className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label={`${zone.name} monthly NDVI, Red-Edge, and NDMI trend chart`}
              className="w-full h-auto"
            >
              {[0.2, 0.4, 0.6].map((tick) => {
                const y = padY + (1 - tick / 0.8) * (height - padY * 2);
                return (
                  <g key={tick}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={width - padX}
                      y2={y}
                      stroke="#cbd5e1"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <text
                      x={4}
                      y={y + 4}
                      fontSize="12.5"
                      fill="#475569"
                    >
                      {tick.toFixed(1)}
                    </text>
                  </g>
                );
              })}

              <polyline
                fill="none"
                stroke="#0f766e"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={ndviPoints}
              />
              <polyline
                fill="none"
                stroke="#15803d"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={redEdgePoints}
              />
              <polyline
                fill="none"
                stroke="#0369a1"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={ndmiPoints}
              />

              <text x={padX} y={height - 4} fontSize="12" fill="#475569">
                {firstDate}
              </text>
              <text
                x={width / 2}
                y={height - 4}
                textAnchor="middle"
                fontSize="12"
                fill="#475569"
              >
                {midDate}
              </text>
              <text
                x={width - padX}
                y={height - 4}
                textAnchor="end"
                fontSize="12"
                fill="#475569"
              >
                {lastDate}
              </text>
            </svg>
          </div>
        </section>

        {/* Factor Breakdown */}
        <section className="lg:col-span-5 rounded-3xl bg-white border border-teal-950/10 p-5 sm:p-6 shadow-xs space-y-4">
          <h2 className="text-lg font-semibold text-teal-950">
            {t.zoneDetail.breakdownTitle}
          </h2>
          <ul className="space-y-3.5" data-testid="zone-factor-breakdown">
            {factors.map((factor) => (
              <li key={factor.label} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-teal-950/85 font-medium">
                    {factor.label}
                  </span>
                  <span dir="ltr" className="inline-block font-semibold text-teal-950 tabular-nums shrink-0">
                    {factor.score}/100
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-teal-950/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-teal-700"
                    style={{ width: `${factor.score}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Rule-Based Suggested Next Steps */}
      <section
        className="rounded-3xl bg-white border border-teal-950/10 p-5 sm:p-6 shadow-xs space-y-3"
        data-testid="zone-suggested-actions"
      >
        <div className="flex items-start gap-2.5">
          <CheckSquare className="h-5 w-5 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-semibold text-teal-950">
              {t.zoneDetail.suggestedActionsTitle}
            </h2>
            <p className="text-xs sm:text-sm text-teal-900/70">
              {t.zoneDetail.suggestedActionsSubtitle}
            </p>
          </div>
        </div>
        <ul className="divide-y divide-teal-950/10">
          {getTopRiskFactors(risk, 2).map((factor) => (
            <li key={factor.key} className="py-3 first:pt-1 last:pb-1 space-y-1">
              <div className="text-xs font-semibold text-teal-800">
                {t.zoneDetail.factors[factor.key]}
              </div>
              <p className="text-sm sm:text-base text-teal-950/85 leading-relaxed">
                {t.zoneDetail.suggestedActions[factor.key]}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {/* Gemini Explanation (Numbers Only) */}
      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-6 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-teal-950">
            {t.zoneDetail.explanationTitle}
          </h2>
          <button
            type="button"
            onClick={() => void fetchExplanation()}
            disabled={isLoadingAi}
            className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-teal-900/15 bg-teal-50/70 px-3.5 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${isLoadingAi ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{t.zoneDetail.retryExplanation}</span>
          </button>
        </div>

        {isLoadingAi ? (
          <div className="flex items-center gap-2 text-sm text-teal-900/70">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            <span>{t.zoneDetail.explanationLoading}</span>
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className="text-sm sm:text-base leading-relaxed text-teal-950/85">
              {explanation}
            </p>
            {usedFallback && (
              <p className="text-xs text-teal-900/60">
                {t.zoneDetail.explanationFallbackNote}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Linked Community Reports */}
      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-teal-950">
            {t.zoneDetail.linkedReportsTitle} ({linkedReports.length})
          </h2>
          <button
            type="button"
            onClick={onStartReport}
            className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-teal-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t.zoneDetail.reportHereCta}</span>
          </button>
        </div>

        {linkedReports.length === 0 ? (
          <p className="text-sm text-teal-900/70">{t.zoneDetail.noLinkedReports}</p>
        ) : (
          <ul className="divide-y divide-teal-950/10" data-testid="zone-linked-reports">
            {linkedReports.map((report) => {
              const issueLabel = report.assessment.issue || t.issues[report.issueType];
              const mapsUrl = buildGoogleMapsUrl(report.location);
              const verificationStatus = resolveVerificationStatus(report);
              const reportStatus = resolveReportStatus(report);
              const isSampleReport = Boolean(
                report.isSample || report.id.startsWith('sample-')
              );
              return (
                <li
                  key={report.id}
                  className="py-4 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <img
                      src={report.photoDataUrl}
                      alt={issueLabel}
                      className="h-14 w-14 rounded-xl object-cover shrink-0 border border-teal-950/10"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="text-sm font-semibold text-teal-950">
                          {issueLabel}
                        </span>
                        <ReportStatusBadge
                          status={reportStatus}
                          label={t.reportStatus[reportStatus]}
                        />
                        <SeverityBadge
                          severity={report.assessment.severity}
                          label={t.severity[report.assessment.severity]}
                        />
                        {isSampleReport && (
                          <span className="inline-flex items-center rounded-md border border-teal-800/20 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-900">
                            {t.sampleTag}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-teal-900/65 tabular-nums break-words">
                        {formatReportTimestamp(report.createdAt, language)} ·{' '}
                        {t.verification[verificationStatus]} · {report.location.label}
                      </p>
                    </div>
                  </div>
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-teal-950/10 sm:border-transparent bg-teal-50/60 sm:bg-transparent px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                  >
                    <span>{t.reportList.openMaps}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
