import { Globe, LogOut, Shield, Sprout, UserCheck } from 'lucide-react';
import type { Language, PublicUser, ScreenId } from '../types/report.ts';
import type { Translations } from '../lib/i18n.ts';

interface TopBarProps {
  activeScreen: ScreenId;
  language: Language;
  t: Translations;
  currentUser: PublicUser | null;
  showDemoPriority: boolean;
  onNavigate: (screen: ScreenId) => void;
  onToggleLanguage: () => void;
  onLogout: () => void;
}

export function TopBar({
  activeScreen,
  language,
  t,
  currentUser,
  showDemoPriority,
  onNavigate,
  onToggleLanguage,
  onLogout,
}: TopBarProps) {
  const isAdmin = currentUser?.role === 'admin';

  const navItems: Array<{ id: ScreenId; label: string }> = [
    { id: 'home', label: t.nav.home },
    ...(showDemoPriority
      ? [{ id: 'priority' as ScreenId, label: t.nav.priority }]
      : []),
    { id: 'report', label: t.nav.report },
    { id: 'reports', label: t.nav.reports },
    { id: 'tips', label: t.nav.tips },
    { id: 'about', label: t.nav.about },
    ...(isAdmin ? [{ id: 'admin' as ScreenId, label: t.nav.admin }] : []),
  ];

  const resolvedActive =
    activeScreen === 'result'
      ? 'report'
      : activeScreen === 'zone-detail'
      ? 'priority'
      : activeScreen;

  return (
    <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-white/95 backdrop-blur-md border-b border-teal-950/10">
      <div className="mx-auto flex h-[54px] md:h-16 max-w-6xl items-center justify-between gap-1.5 sm:gap-4 px-2.5 sm:px-6">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex min-h-[44px] min-w-0 md:shrink-0 items-center gap-1 sm:gap-2 text-[14px] sm:text-lg font-bold tracking-tight text-teal-950 rounded-lg px-0.5 sm:px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
        >
          <Sprout className="h-4.5 w-4.5 sm:h-5 sm:w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <span className="truncate md:whitespace-nowrap">{t.appName}</span>
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-4"
        >
          {navItems.map((item) => {
            const isActive = resolvedActive === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`min-h-[44px] px-1 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                  isActive
                    ? 'border-teal-700 text-teal-900'
                    : 'border-transparent text-teal-900/65 hover:text-teal-950'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {currentUser ? (
            <>
              {currentUser.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className={`md:hidden inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-2 sm:px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                    resolvedActive === 'admin'
                      ? 'border-teal-700 bg-teal-50 text-teal-950'
                      : 'border-teal-900/15 bg-white text-teal-900 hover:bg-teal-50'
                  }`}
                >
                  <Shield className="h-3.5 w-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                  <span>{t.nav.admin}</span>
                </button>
              )}

              <span
                className={`${
                  currentUser.role === 'admin' ? 'hidden sm:inline-flex' : 'inline-flex'
                } min-h-[44px] sm:min-h-[40px] items-center gap-1 rounded-xl bg-emerald-50 border border-emerald-200 px-2 sm:px-2.5 text-xs font-semibold text-emerald-950 max-w-[68px] sm:max-w-[150px]`}
                title={currentUser.displayName}
                data-testid="logged-in-user"
              >
                <UserCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                <span className="truncate">{currentUser.displayName}</span>
              </span>

              <button
                type="button"
                onClick={onLogout}
                aria-label={t.nav.logout}
                title={t.nav.logout}
                className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] items-center justify-center gap-1 rounded-xl border border-teal-900/15 bg-white px-2 sm:px-2.5 text-xs font-semibold text-teal-900 hover:bg-rose-50 hover:text-rose-900 hover:border-rose-200 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
              >
                <LogOut className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t.nav.logout}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('staff-login')}
              aria-current={resolvedActive === 'staff-login' ? 'page' : undefined}
              className={`inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-1 rounded-xl border px-2.5 sm:px-3 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                resolvedActive === 'staff-login'
                  ? 'border-teal-700 bg-teal-50 text-teal-950'
                  : 'border-teal-900/15 bg-white text-teal-900/80 hover:bg-teal-50 hover:text-teal-950'
              }`}
            >
              <span>{t.nav.staff}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label={
              language === 'en' ? 'Switch language to Arabic' : 'التبديل إلى اللغة الإنجليزية'
            }
            className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] items-center justify-center gap-1.5 rounded-xl border border-teal-900/15 bg-teal-50/70 px-2 sm:px-3 text-xs sm:text-sm font-semibold text-teal-900 hover:bg-teal-100/80 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <Globe className="hidden sm:block h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            <span>{t.toggleLanguageLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
