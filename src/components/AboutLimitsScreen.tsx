import { AlertCircle, Database, ShieldAlert, ShieldCheck } from 'lucide-react';
import { PRIVACY_COPY } from '../lib/privacyCopy.ts';
import type { Translations } from '../lib/i18n.ts';
import type { Language } from '../types/report.ts';
import { SeverityBadge } from './SeverityBadge.tsx';

interface AboutLimitsScreenProps {
  language: Language;
  t: Translations;
  onOpenPrivacy: () => void;
}

export function AboutLimitsScreen({
  language,
  t,
  onOpenPrivacy,
}: AboutLimitsScreenProps) {
  const privacy = PRIVACY_COPY[language];
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-teal-950">
          {t.about.title}
        </h1>
        <p className="text-sm sm:text-base text-teal-900/75">
          {t.about.subtitle}
        </p>
      </div>

      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-3">
        <div className="flex items-center gap-2.5 text-teal-950">
          <ShieldAlert className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{t.about.screeningTitle}</h2>
        </div>
        <p className="text-sm sm:text-base leading-relaxed text-teal-950/80">
          {t.about.screeningBody}
        </p>
      </section>

      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-4">
        <h2 className="text-lg font-semibold text-teal-950">
          {t.about.tiersTitle}
        </h2>
        <ul className="divide-y divide-teal-950/10">
          {t.about.tiers.map((item) => (
            <li
              key={item.tier}
              className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4"
            >
              <div className="flex items-center gap-3 sm:w-48 shrink-0">
                <SeverityBadge
                  severity={item.tier}
                  label={t.severity[item.tier]}
                />
                <span dir="auto" className="text-sm font-semibold text-teal-950 tabular-nums">
                  {item.range}
                </span>
              </div>
              <p className="text-sm text-teal-950/75 leading-relaxed">
                {item.description}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-4">
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold text-teal-950">
            {t.about.weightsTitle}
          </h2>
          <p className="text-xs font-semibold text-teal-800">
            {t.experimentalScoreLabel}
          </p>
          <p className="text-sm text-teal-950/80 leading-relaxed">
            {t.experimentalScoreExplanation}
          </p>
        </div>
        <ul className="divide-y divide-teal-950/10">
          {t.about.weightsList.map((item) => (
            <li
              key={item.label}
              className="py-3.5 first:pt-1 last:pb-1 flex items-start gap-3 sm:gap-4"
            >
              <span dir="ltr" className="w-11 sm:w-12 shrink-0 text-base font-bold text-teal-800 tabular-nums">
                {item.weight}
              </span>
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm sm:text-base font-semibold text-teal-950">
                  {item.label}
                </div>
                <p className="text-sm text-teal-950/75 leading-relaxed">
                  {item.detail}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section
        className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-4"
        data-testid="data-provenance-section"
      >
        <div className="flex items-center gap-2.5 text-teal-950">
          <AlertCircle className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{t.about.provenanceTitle}</h2>
        </div>
        <ul className="space-y-2.5 text-sm sm:text-base leading-relaxed text-teal-950/85 list-disc ps-5">
          {t.about.provenanceItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="rounded-2xl border border-teal-950/10 bg-teal-50/60 p-4 text-sm sm:text-base leading-relaxed text-teal-950 font-medium">
          {t.about.futureDevelopment}
        </p>
      </section>

      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-3">
        <div className="flex items-center gap-2.5 text-teal-950">
          <AlertCircle className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{t.about.limitsTitle}</h2>
        </div>
        <ul className="space-y-2.5 text-sm sm:text-base leading-relaxed text-teal-950/80 list-disc ps-5">
          {t.about.limitsNotes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-2.5">
        <div className="flex items-center gap-2.5 text-teal-950">
          <Database className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{t.about.dataTitle}</h2>
        </div>
        <p className="text-sm sm:text-base leading-relaxed text-teal-950/80">
          {t.about.dataBody}
        </p>
        <p className="text-sm sm:text-base leading-relaxed text-teal-950 font-medium">
          {t.about.serverStorageNote}
        </p>
      </section>

      <section
        className="rounded-3xl bg-white border border-amber-300/80 p-4 sm:p-7 shadow-xs space-y-3"
        data-testid="about-responsible-ai-section"
      >
        <div className="flex items-center gap-2.5 text-teal-950">
          <AlertCircle className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{privacy.responsibleAi.title}</h2>
        </div>
        <ul className="space-y-2 text-sm sm:text-base leading-relaxed text-teal-950/85 list-disc ps-5">
          {privacy.responsibleAi.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-3">
        <div className="flex items-center gap-2.5 text-teal-950">
          <ShieldCheck className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{privacy.aboutPrivacyLinkTitle}</h2>
        </div>
        <p className="text-sm sm:text-base leading-relaxed text-teal-950/80">
          {privacy.aboutPrivacyLinkBody}
        </p>
        <button
          type="button"
          onClick={onOpenPrivacy}
          data-testid="about-privacy-policy-link"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-teal-700/30 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
        >
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{privacy.aboutPrivacyLinkBtn}</span>
        </button>
      </section>
    </div>
  );
}
