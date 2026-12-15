import { Activity, BookOpen, Camera, ClipboardList, Home, Info } from 'lucide-react';
import type { ScreenId } from '../types/report.ts';
import type { Translations } from '../lib/i18n.ts';

interface MobileTabBarProps {
  activeScreen: ScreenId;
  t: Translations;
  showDemoPriority: boolean;
  onNavigate: (screen: ScreenId) => void;
}

export function MobileTabBar({
  activeScreen,
  t,
  showDemoPriority,
  onNavigate,
}: MobileTabBarProps) {
  const resolvedActive =
    activeScreen === 'result'
      ? 'report'
      : activeScreen === 'zone-detail'
      ? 'priority'
      : activeScreen;

  const tabs: Array<{
    id: ScreenId;
    label: string;
    Icon: typeof Home;
  }> = [
    { id: 'home', label: t.nav.home, Icon: Home },
    ...(showDemoPriority
      ? [{ id: 'priority' as ScreenId, label: t.nav.priority, Icon: Activity }]
      : []),
    { id: 'report', label: t.nav.report, Icon: Camera },
    { id: 'reports', label: t.nav.reports, Icon: ClipboardList },
    { id: 'tips', label: t.nav.tips, Icon: BookOpen },
    { id: 'about', label: t.nav.about, Icon: Info },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 pb-[env(safe-area-inset-bottom)] bg-white/95 backdrop-blur-md border-t border-teal-950/10"
    >
      <div
        className={`grid h-[60px] items-center px-1 ${
          showDemoPriority ? 'grid-cols-6' : 'grid-cols-5'
        }`}
      >
        {tabs.map(({ id, label, Icon }) => {
          const isActive = resolvedActive === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[48px] min-w-0 w-full flex-col items-center justify-center gap-1 rounded-xl px-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-700 ${
                isActive
                  ? 'text-teal-800 bg-teal-50/70'
                  : 'text-teal-950/60 hover:text-teal-900'
              }`}
            >
              <Icon
                className={`h-5 w-5 shrink-0 ${isActive ? 'stroke-[2.4]' : 'stroke-[1.9]'}`}
                aria-hidden="true"
              />
              <span className="max-w-full truncate text-[10px] sm:text-[11px] font-semibold leading-tight">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
