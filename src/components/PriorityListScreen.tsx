import { AlertTriangle, ArrowLeft, ArrowRight, CalendarCheck2, Database, MapPin } from 'lucide-react';
import type { Translations } from '../lib/i18n.ts';
import { getTopRiskFactors } from '../lib/zoneRisk.ts';
import type { Language, MangroveZone, ZoneRiskBreakdown } from '../types/report.ts';
import { SeverityBadge } from './SeverityBadge.tsx';

interface PriorityListScreenProps {
  language: Language;
  t: Translations;
  ranking: Array<{ zone: MangroveZone; risk: ZoneRiskBreakdown }>;
  onSelectZone: (zoneId: string) => void;
}

export function PriorityListScreen({
  language,
  t,
  ranking,
  onSelectZone,
}: PriorityListScreenProps) {
  const DirectionArrow = language === 'ar' ? ArrowLeft : ArrowRight;
  const topThree = ranking.slice(0, 3);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-teal-950">
          {t.priority.title}
        </h1>
        <p className="text-sm sm:text-base text-teal-900/75">
          {t.priority.subtitle}
        </p>
        <p className="inline-flex items-center gap-2 text-xs font-medium text-teal-900/70">
          <Database className="h-3.5 w-3.5 text-teal-700 shrink-0" aria-hidden="true" />
          <span>{t.demoPipelineLabel}</span>
        </p>
      </div>

      <div
        role="note"
        data-testid="demo-data-disclaimer"
        className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-2"
      >
        <div className="flex items-start gap-2.5 font-semibold">
          <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{t.demoDataDisclaimer}</span>
        </div>
        <p className="text-xs sm:text-sm text-amber-950/90 leading-relaxed sm:ps-7">
          <strong className="font-semibold">{t.experimentalScoreLabel}:</strong>{' '}
          {t.experimentalScoreExplanation}
        </p>
      </div>

      {/* Inspection Planner: Visit this week */}
      <section
        className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-6 shadow-xs space-y-3.5 sm:space-y-4"
        data-testid="visit-this-week"
      >
        <div className="flex items-start gap-2.5">
          <CalendarCheck2 className="h-5 w-5 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-semibold text-teal-950">
              {t.priority.visitThisWeekTitle}
            </h2>
            <p className="text-xs sm:text-sm text-teal-900/70">
              {t.priority.visitThisWeekSubtitle}
            </p>
          </div>
        </div>

        <ol className="divide-y divide-teal-950/10">
          {topThree.map(({ zone, risk }, idx) => {
            const zoneName = language === 'ar' ? zone.nameAr : zone.name;
            const topDriver = getTopRiskFactors(risk, 1)[0];
            const driverLabel = topDriver
              ? t.priority.factorShort[topDriver.key]
              : '';

            return (
              <li key={zone.id}>
                <button
                  type="button"
                  onClick={() => onSelectZone(zone.id)}
                  className="w-full min-h-[56px] py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-2.5 sm:gap-3 text-start hover:bg-teal-50/40 rounded-xl px-2 -mx-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                      <span dir="ltr" className="inline-block text-xs font-bold text-teal-700 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      <span className="text-sm sm:text-base font-semibold text-teal-950">
                        {zoneName}
                      </span>
                      <span dir="ltr" className="inline-block text-xs font-bold text-teal-900/80 tabular-nums">
                        ({risk.totalScore}/100)
                      </span>
                    </div>
                    <p className="text-xs text-teal-900/75 leading-snug">
                      {t.priority.topFactorPrefix} {driverLabel}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <SeverityBadge
                      severity={risk.riskTier}
                      label={t.severity[risk.riskTier]}
                    />
                    <DirectionArrow className="h-4 w-4 text-teal-800 shrink-0" aria-hidden="true" />
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <ol className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="priority-zone-list">
        {ranking.map(({ zone, risk }, index) => {
          const zoneName = language === 'ar' ? zone.nameAr : zone.name;
          const rankNum = String(index + 1).padStart(2, '0');

          return (
            <li key={zone.id}>
              <button
                type="button"
                onClick={() => onSelectZone(zone.id)}
                className="w-full rounded-2xl bg-white border border-teal-950/10 p-4 sm:p-5 text-start hover:border-teal-700/40 hover:bg-teal-50/30 active:scale-[0.99] transition-all shadow-xs space-y-3.5 sm:space-y-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span dir="ltr" className="inline-block text-xs font-bold text-teal-700 tabular-nums shrink-0">
                        {rankNum}.
                      </span>
                      <h2 className="text-base sm:text-lg font-semibold text-teal-950 leading-snug">
                        {zoneName}
                      </h2>
                    </div>
                    <p className="inline-flex items-center gap-1.5 text-xs text-teal-900/65 tabular-nums">
                      <MapPin className="h-3.5 w-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                      <span dir="ltr" className="inline-block tabular-nums">
                        {zone.lat.toFixed(3)}, {zone.lng.toFixed(3)}
                      </span>
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-teal-900/80 tabular-nums">
                      <span className="inline-flex items-center rounded-md border border-teal-950/15 bg-teal-50/70 px-2 py-0.5">
                        {t.monthsOfData(zone.monthlySeries.length)}
                      </span>
                      <span className="inline-flex items-center rounded-md border border-amber-300/70 bg-amber-50 px-2 py-0.5 text-amber-950">
                        {t.demoDataTag}
                      </span>
                      {zone.provenance === 'simulated' && (
                        <span className="inline-flex items-center rounded-md border border-amber-300/70 bg-amber-50/70 px-2 py-0.5 text-amber-950">
                          {t.provenanceSimulatedTag}
                        </span>
                      )}
                    </div>
                  </div>

                  <SeverityBadge
                    severity={risk.riskTier}
                    label={t.severity[risk.riskTier]}
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-t border-teal-950/10 pt-3">
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-baseline gap-x-4 gap-y-2.5 text-xs text-teal-900/75 tabular-nums">
                    <div className="col-span-2 sm:col-span-1">
                      <span className="block text-[11px] text-teal-900/65 sm:max-w-[160px] leading-snug">
                        {t.priority.scoreLabel}
                      </span>
                      <span dir="ltr" className="inline-block tabular-nums">
                        <span className="text-2xl font-bold text-teal-950">
                          {risk.totalScore}
                        </span>
                        <span className="text-xs text-teal-900/60">/100</span>
                      </span>
                    </div>
                    <div>
                      <span className="block text-teal-900/60">{t.priority.latestNdvi}</span>
                      <span dir="ltr" className="inline-block text-sm font-semibold text-teal-950 tabular-nums">
                        {risk.latestNdvi.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-teal-900/60">90d</span>
                      <span className="text-sm font-semibold text-teal-950">
                        {t.priority.reports90d(risk.linkedReports90dRawCount)}
                      </span>
                    </div>
                  </div>

                  <span className="inline-flex items-center justify-end gap-1 text-xs font-semibold text-teal-800 whitespace-nowrap shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-teal-950/5">
                    <span>{t.priority.inspectZone}</span>
                    <DirectionArrow className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
