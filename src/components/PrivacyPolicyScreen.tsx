import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Baby,
  Database,
  Globe,
  Mail,
  Scale,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { PRIVACY_COPY } from '../lib/privacyCopy.ts';
import { PRIVACY_NOTICE_VERSION } from '../lib/privacyVersion.ts';
import type { Language } from '../types/report.ts';

interface PrivacyPolicyScreenProps {
  language: Language;
  privacyContactEmail: string | null;
  onBack: () => void;
}

export function PrivacyPolicyScreen({
  language,
  privacyContactEmail,
  onBack,
}: PrivacyPolicyScreenProps) {
  const copy = PRIVACY_COPY[language];
  const p = copy.policy;
  const BackIcon = language === 'ar' ? ArrowRight : ArrowLeft;

  return (
    <div className="mx-auto max-w-3xl space-y-6" data-testid="privacy-policy-screen">
      <div className="space-y-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-teal-900/15 bg-white px-3.5 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
        >
          <BackIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{p.backBtn}</span>
        </button>

        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-teal-950">
            {p.title}
          </h1>
          <p className="text-sm sm:text-base text-teal-900/75">{p.subtitle}</p>
          <p className="text-xs font-medium text-teal-900/60 tabular-nums">
            {p.versionLabel}:{' '}
            <span dir="ltr" className="inline-block">
              {PRIVACY_NOTICE_VERSION}
            </span>
          </p>
        </div>
      </div>

      {/* Prototype & UAE Legal Reference */}
      <section className="rounded-3xl bg-white border border-amber-300/80 p-4 sm:p-7 shadow-xs space-y-3">
        <div className="flex items-center gap-2.5 text-teal-950">
          <Scale className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{p.legalReferenceTitle}</h2>
        </div>
        <p className="text-sm sm:text-base leading-relaxed text-teal-950/85">
          {p.legalReferenceBody}
        </p>
        <ul className="space-y-1.5 text-sm sm:text-base leading-relaxed text-teal-950 list-disc ps-5 font-medium">
          {p.legalLaws.map((law) => (
            <li key={law}>{law}</li>
          ))}
        </ul>
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs sm:text-sm leading-relaxed text-amber-950">
          {p.notCertifiedNotice}
        </p>
      </section>

      {/* Responsible AI Disclaimer */}
      <section
        className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-3"
        data-testid="responsible-ai-disclaimer"
      >
        <div className="flex items-center gap-2.5 text-teal-950">
          <AlertTriangle className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{copy.responsibleAi.title}</h2>
        </div>
        <ul className="space-y-2 text-sm sm:text-base leading-relaxed text-teal-950/85 list-disc ps-5">
          {copy.responsibleAi.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>

      {/* 1. Information Collected */}
      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 text-teal-950">
          <Database className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{p.sections.collectedTitle}</h2>
        </div>
        <p className="text-sm sm:text-base text-teal-950/80 leading-relaxed">
          {p.sections.collectedIntro}
        </p>
        <ul className="divide-y divide-teal-950/10">
          {p.sections.collectedItems.map((item) => (
            <li key={item.category} className="py-3 first:pt-1 last:pb-1 space-y-1">
              <div className="text-sm sm:text-base font-semibold text-teal-950">
                {item.category}
              </div>
              <p className="text-sm text-teal-950/80 leading-relaxed">{item.purpose}</p>
              <p className="text-xs sm:text-sm text-teal-900/70 leading-relaxed">
                {item.stored}
              </p>
            </li>
          ))}
        </ul>
        <p className="rounded-2xl border border-teal-950/10 bg-teal-50/60 p-3.5 text-xs sm:text-sm leading-relaxed text-teal-950 font-medium">
          {p.sections.notCollectedNote}
        </p>
      </section>

      {/* 2. AI Processing */}
      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-3">
        <div className="flex items-center gap-2.5 text-teal-950">
          <Sparkles className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{p.sections.aiTitle}</h2>
        </div>
        <p className="text-sm sm:text-base text-teal-950/80 leading-relaxed">
          {p.sections.aiIntro}
        </p>
        <ul className="space-y-2 text-sm sm:text-base leading-relaxed text-teal-950/85 list-disc ps-5">
          {p.sections.aiItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      {/* 3. Hosting & Cross-Border */}
      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-3">
        <div className="flex items-center gap-2.5 text-teal-950">
          <Globe className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{p.sections.hostingTitle}</h2>
        </div>
        <p className="text-sm sm:text-base text-teal-950/85 leading-relaxed">
          {p.sections.hostingBody}
        </p>
        <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs sm:text-sm leading-relaxed text-amber-950">
          {p.sections.crossBorderNote}
        </p>
      </section>

      {/* 4. Access Matrix */}
      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 text-teal-950">
          <Users className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{p.sections.accessTitle}</h2>
        </div>
        <ul className="divide-y divide-teal-950/10">
          {p.sections.accessItems.map((item) => (
            <li key={item.role} className="py-3 first:pt-1 last:pb-1 space-y-1">
              <div className="text-sm sm:text-base font-semibold text-teal-950">
                {item.role}
              </div>
              <p className="text-sm text-teal-950/80 leading-relaxed">{item.access}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* 5. Storage, Security & Retention */}
      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-3">
        <div className="flex items-center gap-2.5 text-teal-950">
          <ShieldCheck className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{p.sections.storageTitle}</h2>
        </div>
        <ul className="space-y-2.5 text-sm sm:text-base leading-relaxed text-teal-950/85 list-disc ps-5">
          {p.sections.storageItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      {/* 6. Child Privacy */}
      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-3">
        <div className="flex items-center gap-2.5 text-teal-950">
          <Baby className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{p.sections.childTitle}</h2>
        </div>
        {p.sections.childBody.map((para) => (
          <p
            key={para}
            className="text-sm sm:text-base leading-relaxed text-teal-950/85"
          >
            {para}
          </p>
        ))}
      </section>

      {/* 7. Rights & Requests */}
      <section className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-3">
        <h2 className="text-lg font-semibold text-teal-950">
          {p.sections.rightsTitle}
        </h2>
        <p className="text-sm sm:text-base text-teal-950/80 leading-relaxed">
          {p.sections.rightsIntro}
        </p>
        <ul className="space-y-2 text-sm sm:text-base leading-relaxed text-teal-950/85 list-disc ps-5">
          {p.sections.rightsItems.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="text-sm text-teal-950/85 leading-relaxed font-medium">
          {p.sections.rightsManualNote}
        </p>
      </section>

      {/* 8. Privacy Contact */}
      <section
        className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-7 shadow-xs space-y-3"
        data-testid="privacy-contact-section"
      >
        <div className="flex items-center gap-2.5 text-teal-950">
          <Mail className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{p.sections.contactTitle}</h2>
        </div>
        <p className="text-sm sm:text-base text-teal-950/80 leading-relaxed">
          {p.sections.contactIntro}
        </p>
        {privacyContactEmail ? (
          <a
            href={`mailto:${privacyContactEmail}`}
            data-testid="privacy-contact-email"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-teal-700/30 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-100 transition-colors break-all"
          >
            <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{privacyContactEmail}</span>
          </a>
        ) : (
          <p
            data-testid="privacy-contact-unconfigured"
            className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs sm:text-sm leading-relaxed text-amber-950"
          >
            {p.sections.contactUnconfigured}
          </p>
        )}
      </section>
    </div>
  );
}
