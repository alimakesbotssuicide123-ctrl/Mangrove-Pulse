import { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Camera,
  ClipboardList,
  Info,
  Sprout,
} from 'lucide-react';
import type { Language, ScreenId } from '../types/report.ts';
import type { Translations } from '../lib/i18n.ts';

interface HomeScreenProps {
  language: Language;
  t: Translations;
  reportCount: number;
  zoneCount: number;
  showDemoPriority: boolean;
  onStartReport: () => void;
  onNavigate: (screen: ScreenId) => void;
}

const HERO_IMAGE_PATH = '/src/assets/images/al_dhafra_mangroves_1797348956398.jpg';

export function HomeScreen({
  language,
  t,
  reportCount,
  zoneCount,
  showDemoPriority,
  onStartReport,
  onNavigate,
}: HomeScreenProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const DirectionArrow = language === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-white border border-teal-950/10 overflow-hidden shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 p-5 sm:p-8 lg:p-10 flex flex-col justify-between gap-5 sm:gap-6">
            <div className="space-y-3 sm:space-y-4">
              <p className="text-xs font-semibold text-teal-800/80">
                {t.regionTag}
              </p>

              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-teal-950 text-balance">
                {t.appName}
              </h1>

              <p className="text-base sm:text-lg leading-relaxed text-teal-950/80">
                {t.home.purpose}
              </p>

              <p className="text-sm text-teal-900/65">
                {t.home.officialNotice}
              </p>
            </div>

            <div className="pt-1 flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={onStartReport}
                className="w-full sm:w-auto inline-flex min-h-[52px] items-center justify-center gap-3 rounded-2xl bg-teal-700 px-6 py-3.5 text-base font-semibold text-white hover:bg-teal-800 active:scale-[0.99] transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
              >
                <Camera className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{t.home.ctaReport}</span>
                <DirectionArrow className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>

              {showDemoPriority && (
                <button
                  type="button"
                  onClick={() => onNavigate('priority')}
                  className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-[52px] items-center justify-center gap-2.5 rounded-2xl border border-teal-900/20 bg-white px-5 py-3 text-base font-semibold text-teal-950 hover:bg-teal-50/60 active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
                >
                  <Activity className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
                  <span>{t.home.ctaPriority}</span>
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 relative h-44 sm:h-64 lg:h-auto lg:min-h-[280px] bg-gradient-to-br from-teal-900 to-emerald-800">
            {!imgFailed ? (
              <img
                src={HERO_IMAGE_PATH}
                alt={t.home.photoAlt}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 sm:p-8 text-center text-white/90">
                <Sprout className="h-10 w-10 sm:h-12 sm:w-12 text-emerald-200" aria-hidden="true" />
                <p className="text-sm font-medium max-w-xs">{t.home.photoAlt}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      <section
        className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${
          showDemoPriority ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
        }`}
      >
        {showDemoPriority && (
          <button
            type="button"
            onClick={() => onNavigate('priority')}
            className="flex min-h-[76px] items-center justify-between gap-3 rounded-2xl bg-white border border-teal-950/10 p-4 text-start hover:border-teal-700/40 hover:bg-teal-50/40 active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
                <Activity className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-teal-950">
                  {t.home.ctaPriority}
                </div>
                <div className="text-xs text-teal-900/65 tabular-nums">
                  {t.home.prioritySubtitle(zoneCount)}
                </div>
              </div>
            </div>
            <DirectionArrow className="h-4 w-4 text-teal-700/70 shrink-0" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="flex min-h-[76px] items-center justify-between gap-3 rounded-2xl bg-white border border-teal-950/10 p-4 text-start hover:border-teal-700/40 hover:bg-teal-50/40 active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-teal-950">
                {t.home.ctaViewReports}
              </div>
              <div className="text-xs text-teal-900/65 tabular-nums">
                {t.home.reportsCountLabel(reportCount)}
              </div>
            </div>
          </div>
          <DirectionArrow className="h-4 w-4 text-teal-700/70 shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tips')}
          className="flex min-h-[76px] items-center justify-between gap-3 rounded-2xl bg-white border border-teal-950/10 p-4 text-start hover:border-teal-700/40 hover:bg-teal-50/40 active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-teal-950">
                {t.home.ctaTips}
              </div>
              <div className="text-xs text-teal-900/65 line-clamp-2">
                {t.tips.subtitle}
              </div>
            </div>
          </div>
          <DirectionArrow className="h-4 w-4 text-teal-700/70 shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('about')}
          className="flex min-h-[76px] items-center justify-between gap-3 rounded-2xl bg-white border border-teal-950/10 p-4 text-start hover:border-teal-700/40 hover:bg-teal-50/40 active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
              <Info className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-teal-950">
                {t.home.ctaAbout}
              </div>
              <div className="text-xs text-teal-900/65 line-clamp-2">
                {t.home.aboutSubtitle}
              </div>
            </div>
          </div>
          <DirectionArrow className="h-4 w-4 text-teal-700/70 shrink-0" aria-hidden="true" />
        </button>
      </section>
    </div>
  );
}
