import { Bird, CarFront, Footprints, Megaphone, Trash2 } from 'lucide-react';
import type { Translations } from '../lib/i18n.ts';

interface VisitorTipsScreenProps {
  t: Translations;
}

const TIP_ICONS = [Footprints, CarFront, Trash2, Bird, Megaphone];

export function VisitorTipsScreen({ t }: VisitorTipsScreenProps) {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-teal-950">
          {t.tips.title}
        </h1>
        <p className="text-sm sm:text-base text-teal-900/70">
          {t.tips.subtitle}
        </p>
      </div>

      <ol className="space-y-3" data-testid="visitor-tips-list">
        {t.tips.items.map((tip, index) => {
          const Icon = TIP_ICONS[index] ?? Footprints;
          const numberLabel = String(index + 1).padStart(2, '0');

          return (
            <li
              key={tip.title}
              className="flex items-start gap-3.5 sm:gap-4 rounded-2xl bg-white border border-teal-950/10 p-4 sm:p-5 shadow-xs"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
                <Icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="space-y-1 min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-bold text-teal-700 tabular-nums">
                    {numberLabel}.
                  </span>
                  <h2 className="text-base sm:text-lg font-semibold text-teal-950">
                    {tip.title}
                  </h2>
                </div>
                <p className="text-sm sm:text-base leading-relaxed text-teal-950/75">
                  {tip.body}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
