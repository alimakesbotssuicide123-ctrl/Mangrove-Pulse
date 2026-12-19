import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AboutLimitsScreen } from './components/AboutLimitsScreen.tsx';
import { AdminScreen } from './components/AdminScreen.tsx';
import { AiResultScreen } from './components/AiResultScreen.tsx';
import { HomeScreen } from './components/HomeScreen.tsx';
import { MobileTabBar } from './components/MobileTabBar.tsx';
import { PriorityListScreen } from './components/PriorityListScreen.tsx';
import { PrivacyPolicyScreen } from './components/PrivacyPolicyScreen.tsx';
import { ReportFormScreen, type ReportSubmissionPayload } from './components/ReportFormScreen.tsx';
import { ReportListScreen } from './components/ReportListScreen.tsx';
import { StaffLoginScreen } from './components/StaffLoginScreen.tsx';
import { TopBar } from './components/TopBar.tsx';
import { VisitorTipsScreen } from './components/VisitorTipsScreen.tsx';
import { ZoneDetailScreen } from './components/ZoneDetailScreen.tsx';
import { buildFallbackAssessment, normalizeAiAssessment } from './lib/aiSchema.ts';
import { TRANSLATIONS } from './lib/i18n.ts';
import { PRIVACY_COPY } from './lib/privacyCopy.ts';
import { AL_DHAFRA_ZONE_LOCATIONS } from './lib/zoneLocations.ts';
import {
  buildZoneRanking,
  findNearestZone,
  getZoneLinkedReports,
} from './lib/zoneRisk.ts';
import type {
  AiAssessment,
  Language,
  MangroveReport,
  MangroveZone,
  PublicUser,
  ScreenId,
  VerificationStatus,
} from './types/report.ts';

const LANG_STORAGE_KEY = 'mangrove_watch_lang_v1';
const AUTH_TOKEN_STORAGE_KEY = 'mangrove_pulse_auth_token_v1';

function getInitialLanguage(): Language {
  if (typeof window === 'undefined') return 'en';
  const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
  return stored === 'ar' ? 'ar' : 'en';
}

function getInitialToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export default function App() {
  const [language, setLanguage] = useState<Language>(getInitialLanguage);
  const [screen, setScreen] = useState<ScreenId>('home');
  const [reports, setReports] = useState<MangroveReport[]>([]);
  const [isLoadingReports, setIsLoadingReports] = useState<boolean>(true);
  const [reportsLoadError, setReportsLoadError] = useState<boolean>(false);

  const [authToken, setAuthToken] = useState<string>(getInitialToken);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [loginEnabled, setLoginEnabled] = useState<boolean>(true);
  const [privacyContactEmail, setPrivacyContactEmail] = useState<string | null>(null);
  const [demoEnabled, setDemoEnabled] = useState<boolean>(false);
  const [demoZones, setDemoZones] = useState<MangroveZone[]>([]);
  const [isLoadingDemoZones, setIsLoadingDemoZones] = useState<boolean>(false);

  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    AL_DHAFRA_ZONE_LOCATIONS[0]?.id ?? 'mirfa-lagoon'
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [latestReport, setLatestReport] = useState<MangroveReport | null>(null);
  const [saveError, setSaveError] = useState<'rate_limit' | 'too_large' | 'generic' | null>(
    null
  );

  const sessionEpochRef = useRef(0);
  const demoToggleSeqRef = useRef(0);
  const reportsRequestIdRef = useRef(0);

  const t = TRANSLATIONS[language];
  const isAdmin = currentUser?.role === 'admin';
  const canAccessDemo = isAdmin && demoEnabled;

  const zoneRanking = useMemo(
    () => (canAccessDemo ? buildZoneRanking(demoZones, reports) : []),
    [canAccessDemo, demoZones, reports]
  );

  const selectedZoneEntry = useMemo(
    () =>
      zoneRanking.find((entry) => entry.zone.id === selectedZoneId) ??
      zoneRanking[0],
    [zoneRanking, selectedZoneId]
  );

  const selectedZoneReports = useMemo(
    () =>
      selectedZoneEntry
        ? getZoneLinkedReports(selectedZoneEntry.zone.id, reports)
        : [],
    [selectedZoneEntry, reports]
  );

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    window.localStorage.setItem(LANG_STORAGE_KEY, language);
  }, [language]);

  const fetchReports = useCallback(async (tokenToUse: string) => {
    const requestId = ++reportsRequestIdRef.current;
    setIsLoadingReports(true);
    setReportsLoadError(false);
    try {
      const res = await fetch('/api/reports', {
        headers: tokenToUse ? { Authorization: `Bearer ${tokenToUse}` } : {},
      });
      if (requestId !== reportsRequestIdRef.current) return;
      if (!res.ok) {
        setReportsLoadError(true);
        return;
      }
      const data = (await res.json()) as { reports?: MangroveReport[] };
      if (requestId !== reportsRequestIdRef.current) return;
      if (Array.isArray(data.reports)) {
        setReports(data.reports);
      }
    } catch {
      if (requestId !== reportsRequestIdRef.current) return;
      setReportsLoadError(true);
    } finally {
      if (requestId === reportsRequestIdRef.current) {
        setIsLoadingReports(false);
      }
    }
  }, []);

  const clearSession = useCallback(() => {
    sessionEpochRef.current += 1;
    demoToggleSeqRef.current += 1;
    reportsRequestIdRef.current += 1;
    setAuthToken('');
    setCurrentUser(null);
    setDemoEnabled(false);
    setDemoZones([]);
    setReports((prev) => prev.filter((r) => !r.isSample && !r.id.startsWith('sample-')));
    setLatestReport((prev) =>
      prev && (prev.isSample || prev.id.startsWith('sample-')) ? null : prev
    );
    try {
      window.sessionStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    void fetchReports(authToken);
  }, [authToken, currentUser?.role, demoEnabled, fetchReports]);

  useEffect(() => {
    let active = true;
    const token = authToken;
    const epochAtStart = sessionEpochRef.current;
    const toggleSeqAtStart = demoToggleSeqRef.current;
    fetch('/api/auth/me', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => res.json())
      .then(
        (data: {
          loginEnabled?: boolean;
          user?: PublicUser | null;
          demoEnabled?: boolean;
          privacyContactEmail?: string | null;
        }) => {
          if (!active || epochAtStart !== sessionEpochRef.current) return;
          setLoginEnabled(data.loginEnabled !== false);
          setPrivacyContactEmail(
            typeof data.privacyContactEmail === 'string' && data.privacyContactEmail.trim()
              ? data.privacyContactEmail.trim()
              : null
          );
          if (data.user) {
            setCurrentUser(data.user);
            if (toggleSeqAtStart === demoToggleSeqRef.current) {
              setDemoEnabled(
                data.user.role === 'admin' && Boolean(data.demoEnabled)
              );
            }
          } else {
            setCurrentUser(null);
            setDemoEnabled(false);
            if (token) {
              clearSession();
            }
          }
        }
      )
      .catch(() => {
        // Keep defaults on transient error
      });

    return () => {
      active = false;
    };
  }, [authToken, clearSession]);

  useEffect(() => {
    if (!canAccessDemo || !authToken) {
      setDemoZones([]);
      setIsLoadingDemoZones(false);
      return;
    }

    let active = true;
    setIsLoadingDemoZones(true);
    fetch('/api/demo/zones', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          clearSession();
          return;
        }
        if (!res.ok) {
          setDemoZones([]);
          return;
        }
        const data = (await res.json()) as { zones?: MangroveZone[] };
        if (active && Array.isArray(data.zones)) {
          setDemoZones(data.zones);
        }
      })
      .catch(() => {
        if (active) {
          setDemoZones([]);
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingDemoZones(false);
        }
      });

    return () => {
      active = false;
    };
  }, [authToken, canAccessDemo, clearSession]);

  function handleNavigate(nextScreen: ScreenId) {
    if (nextScreen === 'admin' && !isAdmin) {
      setScreen('home');
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (
      (nextScreen === 'priority' || nextScreen === 'zone-detail') &&
      !canAccessDemo
    ) {
      setScreen('home');
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    setScreen(nextScreen);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function handleSelectZone(zoneId: string) {
    if (!canAccessDemo) {
      return;
    }
    setSelectedZoneId(zoneId);
    handleNavigate('zone-detail');
  }

  function handleToggleLanguage() {
    setLanguage((prev) => (prev === 'en' ? 'ar' : 'en'));
  }

  function handleLoginSuccess(token: string, user: PublicUser) {
    sessionEpochRef.current += 1;
    demoToggleSeqRef.current += 1;
    reportsRequestIdRef.current += 1;
    setAuthToken(token);
    setCurrentUser(user);
    setDemoEnabled(false);
    setDemoZones([]);
    setReports((prev) => prev.filter((r) => !r.isSample && !r.id.startsWith('sample-')));
    try {
      window.sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } catch {
      // Token stays in memory if sessionStorage unavailable
    }
    setScreen(user.role === 'admin' ? 'admin' : 'reports');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function handleLogout() {
    const tokenToInvalidate = authToken;
    if (tokenToInvalidate) {
      void fetch('/api/logout', {
        method: 'POST',
        keepalive: true,
        headers: { Authorization: `Bearer ${tokenToInvalidate}` },
      }).catch(() => {
        // Ignore network errors during logout cleanup
      });
    }
    clearSession();
    if (
      screen === 'admin' ||
      screen === 'priority' ||
      screen === 'zone-detail'
    ) {
      setScreen('home');
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  function handleAuthExpired() {
    clearSession();
    setScreen('staff-login');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function mergeUpdatedReport(updated: MangroveReport) {
    setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    setLatestReport((prev) => (prev && prev.id === updated.id ? updated : prev));
  }

  async function handleToggleRespond(reportId: string) {
    const res = await fetch(`/api/reports/${reportId}/respond`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.status === 401) {
      handleAuthExpired();
      return;
    }
    if (!res.ok) {
      throw new Error('Respond failed');
    }
    const data = (await res.json()) as { report: MangroveReport };
    mergeUpdatedReport(data.report);
  }

  async function handleUpdateVerification(
    reportId: string,
    status: VerificationStatus
  ) {
    const res = await fetch(`/api/reports/${reportId}/verification`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.status === 401) {
      handleAuthExpired();
      return;
    }
    if (!res.ok) {
      throw new Error('Verification update failed');
    }
    const data = (await res.json()) as { report: MangroveReport };
    mergeUpdatedReport(data.report);
  }

  async function handleClearReport(
    reportId: string,
    note: string
  ): Promise<boolean> {
    try {
      const res = await fetch(`/api/reports/${reportId}/clear`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ note }),
      });
      if (res.status === 401) {
        handleAuthExpired();
        return false;
      }
      if (!res.ok) {
        return false;
      }
      const data = (await res.json()) as { report: MangroveReport };
      mergeUpdatedReport(data.report);
      return true;
    } catch {
      return false;
    }
  }

  async function handleReopenReport(reportId: string) {
    const res = await fetch(`/api/reports/${reportId}/reopen`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.status === 401) {
      handleAuthExpired();
      return;
    }
    if (!res.ok) {
      throw new Error('Reopen failed');
    }
    const data = (await res.json()) as { report: MangroveReport };
    mergeUpdatedReport(data.report);
  }

  async function handleToggleDemoMode(nextEnabled: boolean): Promise<boolean> {
    const epochAtStart = sessionEpochRef.current;
    const toggleSeq = ++demoToggleSeqRef.current;
    const res = await fetch('/api/demo/mode', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ enabled: nextEnabled }),
    });
    if (epochAtStart !== sessionEpochRef.current || toggleSeq !== demoToggleSeqRef.current) {
      return false;
    }
    if (res.status === 401) {
      handleAuthExpired();
      return false;
    }
    if (!res.ok) {
      return false;
    }
    const data = (await res.json()) as { enabled?: boolean };
    if (epochAtStart !== sessionEpochRef.current || toggleSeq !== demoToggleSeqRef.current) {
      return false;
    }
    const resolved = Boolean(data.enabled);
    reportsRequestIdRef.current += 1;
    setDemoEnabled(resolved);
    if (!resolved) {
      setDemoZones([]);
      setReports((prev) => prev.filter((r) => !r.isSample && !r.id.startsWith('sample-')));
      setLatestReport((prev) =>
        prev && (prev.isSample || prev.id.startsWith('sample-')) ? null : prev
      );
      if (screen === 'priority' || screen === 'zone-detail') {
        setScreen('home');
      }
    }
    return true;
  }

  async function handleLoadSamples(): Promise<boolean> {
    const epochAtStart = sessionEpochRef.current;
    const toggleSeqAtStart = demoToggleSeqRef.current;
    const requestId = ++reportsRequestIdRef.current;
    try {
      const res = await fetch('/api/demo/load', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ language }),
      });
      if (
        epochAtStart !== sessionEpochRef.current ||
        toggleSeqAtStart !== demoToggleSeqRef.current
      ) {
        return false;
      }
      if (res.status === 401) {
        handleAuthExpired();
        return false;
      }
      if (!res.ok) {
        return false;
      }
      const data = (await res.json()) as { reports?: MangroveReport[] };
      if (
        epochAtStart !== sessionEpochRef.current ||
        toggleSeqAtStart !== demoToggleSeqRef.current ||
        requestId !== reportsRequestIdRef.current
      ) {
        return false;
      }
      if (Array.isArray(data.reports)) {
        setReports(data.reports);
      }
      return true;
    } catch {
      return false;
    }
  }

  async function handleClearSamples(): Promise<boolean> {
    const epochAtStart = sessionEpochRef.current;
    const toggleSeqAtStart = demoToggleSeqRef.current;
    const requestId = ++reportsRequestIdRef.current;
    try {
      const res = await fetch('/api/demo/clear', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (
        epochAtStart !== sessionEpochRef.current ||
        toggleSeqAtStart !== demoToggleSeqRef.current
      ) {
        return false;
      }
      if (res.status === 401) {
        handleAuthExpired();
        return false;
      }
      if (!res.ok) {
        return false;
      }
      const data = (await res.json()) as { reports?: MangroveReport[] };
      if (
        epochAtStart !== sessionEpochRef.current ||
        toggleSeqAtStart !== demoToggleSeqRef.current ||
        requestId !== reportsRequestIdRef.current
      ) {
        return false;
      }
      if (Array.isArray(data.reports)) {
        setReports(data.reports);
        setLatestReport((prev) =>
          prev && (prev.isSample || prev.id.startsWith('sample-')) ? null : prev
        );
      }
      return true;
    } catch {
      return false;
    }
  }

  async function handleUpdateReportPrivacy(
    reportId: string,
    patch: { note?: string; locationLabel?: string; clearCoordinates?: boolean }
  ): Promise<boolean> {
    try {
      const res = await fetch(`/api/reports/${reportId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(patch),
      });
      if (res.status === 401) {
        handleAuthExpired();
        return false;
      }
      if (!res.ok) {
        return false;
      }
      const data = (await res.json()) as { report: MangroveReport };
      mergeUpdatedReport(data.report);
      return true;
    } catch {
      return false;
    }
  }

  async function handleDeleteReport(reportId: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/reports/${reportId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        handleAuthExpired();
        return false;
      }
      if (!res.ok) {
        return false;
      }
      setReports((prev) => prev.filter((r) => r.id !== reportId));
      setLatestReport((prev) => (prev && prev.id === reportId ? null : prev));
      return true;
    } catch {
      return false;
    }
  }

  async function handleSubmitReport(payload: ReportSubmissionPayload) {
    setIsAnalyzing(true);
    setSaveError(null);
    setScreen('result');
    window.scrollTo({ top: 0, behavior: 'instant' });

    const fallback = buildFallbackAssessment(
      payload.issueType,
      '',
      language
    );

    let assessment: AiAssessment = fallback;
    let assessmentSource: 'gemini' | 'fallback' = 'fallback';
    let assessmentToken: string | undefined;
    let usedFallback = false;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 14000);

    try {
      const response = await fetch('/api/analyze-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          imageBase64: payload.imageBase64,
          mimeType: payload.mimeType,
          issueType: payload.issueType,
          note: payload.note,
          language,
          privacyConsent: payload.privacyConsent,
        }),
      });

      if (!response.ok) {
        usedFallback = true;
        assessmentSource = 'fallback';
      } else {
        const data = (await response.json()) as Record<string, unknown>;
        const normalized = normalizeAiAssessment(
          data,
          fallback.issue,
          fallback.severity
        );
        if (normalized && data.assessmentSource === 'gemini') {
          assessment = normalized;
          assessmentSource = 'gemini';
          usedFallback = false;
          if (typeof data.assessmentToken === 'string') {
            assessmentToken = data.assessmentToken;
          }
        } else {
          usedFallback = true;
          assessmentSource = 'fallback';
        }
      }
    } catch {
      usedFallback = true;
      assessmentSource = 'fallback';
    } finally {
      window.clearTimeout(timeoutId);
    }

    const nearest = findNearestZone(payload.location);
    const localPreviewReport: MangroveReport = {
      id: `pending-${Date.now()}`,
      issueType: payload.issueType,
      photoDataUrl: payload.photoDataUrl,
      note: payload.note,
      location: payload.location,
      zoneId: nearest.zone?.id ?? null,
      verificationStatus: 'unverified',
      status: 'open',
      responders: [],
      createdAt: new Date().toISOString(),
      assessment,
      assessmentSource,
      usedFallback,
    };

    try {
      const saveRes = await fetch('/api/reports', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          issueType: payload.issueType,
          photoDataUrl: payload.photoDataUrl,
          note: payload.note,
          location: payload.location,
          language,
          privacyConsent: payload.privacyConsent,
          ...(assessmentToken ? { assessmentToken } : {}),
        }),
      });

      if (saveRes.status === 429) {
        setSaveError('rate_limit');
        setLatestReport(localPreviewReport);
      } else if (saveRes.status === 413) {
        setSaveError('too_large');
        setLatestReport(localPreviewReport);
      } else if (!saveRes.ok) {
        setSaveError('generic');
        setLatestReport(localPreviewReport);
      } else {
        const savedData = (await saveRes.json()) as { report: MangroveReport };
        const serverReport = savedData.report;
        setReports((prev) => [serverReport, ...prev]);
        // Keep the submitter's own photo/location/note in local confirmation view while trusting all server-authoritative assessment & status fields.
        setLatestReport({
          ...serverReport,
          photoDataUrl: payload.photoDataUrl,
          photoRedacted: false,
          note: payload.note,
          noteRedacted: false,
          location: payload.location,
          coordinatesRedacted: false,
        });
      }
    } catch {
      setSaveError('generic');
      setLatestReport(localPreviewReport);
    }

    setIsAnalyzing(false);
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#f4f8f6] text-teal-950">
      <TopBar
        activeScreen={screen}
        language={language}
        t={t}
        currentUser={currentUser}
        showDemoPriority={canAccessDemo}
        onNavigate={handleNavigate}
        onToggleLanguage={handleToggleLanguage}
        onLogout={handleLogout}
      />

      <main className="flex-1 mx-auto w-full max-w-5xl px-3.5 sm:px-6 pt-4 sm:pt-8 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-12">
        {screen === 'home' && (
          <HomeScreen
            language={language}
            t={t}
            reportCount={reports.length}
            zoneCount={demoZones.length || AL_DHAFRA_ZONE_LOCATIONS.length}
            showDemoPriority={canAccessDemo}
            onStartReport={() => handleNavigate('report')}
            onNavigate={handleNavigate}
          />
        )}

        {screen === 'priority' && canAccessDemo && (
          <PriorityListScreen
            language={language}
            t={t}
            ranking={zoneRanking}
            onSelectZone={handleSelectZone}
          />
        )}

        {screen === 'zone-detail' && canAccessDemo && selectedZoneEntry && (
          <ZoneDetailScreen
            language={language}
            t={t}
            token={authToken}
            zone={selectedZoneEntry.zone}
            risk={selectedZoneEntry.risk}
            linkedReports={selectedZoneReports}
            onBack={() => handleNavigate('priority')}
            onStartReport={() => handleNavigate('report')}
          />
        )}

        {screen === 'report' && (
          <ReportFormScreen
            language={language}
            t={t}
            isSubmitting={isAnalyzing}
            onSubmitReport={handleSubmitReport}
            onOpenPrivacy={() => handleNavigate('privacy')}
          />
        )}

        {screen === 'result' && (
          <AiResultScreen
            language={language}
            t={t}
            isLoading={isAnalyzing}
            report={latestReport}
            saveError={saveError}
            canViewZoneDetail={canAccessDemo}
            onViewReports={() => handleNavigate('reports')}
            onViewZone={handleSelectZone}
            onReportAnother={() => handleNavigate('report')}
          />
        )}

        {screen === 'reports' && (
          <ReportListScreen
            language={language}
            t={t}
            reports={reports}
            isLoading={isLoadingReports}
            loadError={reportsLoadError}
            currentUser={currentUser}
            onStartReport={() => handleNavigate('report')}
            onToggleRespond={handleToggleRespond}
            onUpdateVerification={handleUpdateVerification}
            onClearReport={handleClearReport}
            onReopenReport={handleReopenReport}
          />
        )}

        {screen === 'tips' && <VisitorTipsScreen t={t} />}

        {screen === 'about' && (
          <AboutLimitsScreen
            language={language}
            t={t}
            onOpenPrivacy={() => handleNavigate('privacy')}
          />
        )}

        {screen === 'privacy' && (
          <PrivacyPolicyScreen
            language={language}
            privacyContactEmail={privacyContactEmail}
            onBack={() => handleNavigate('home')}
          />
        )}

        {screen === 'staff-login' && (
          <StaffLoginScreen
            t={t}
            loginEnabled={loginEnabled}
            currentUser={currentUser}
            onLoginSuccess={handleLoginSuccess}
            onLogout={handleLogout}
            onNavigate={handleNavigate}
          />
        )}

        {screen === 'admin' && isAdmin && (
          <AdminScreen
            language={language}
            t={t}
            token={authToken}
            reports={reports}
            demoEnabled={demoEnabled}
            zoneRanking={zoneRanking}
            isLoadingDemoZones={isLoadingDemoZones}
            onToggleDemoMode={handleToggleDemoMode}
            onOpenPriority={() => handleNavigate('priority')}
            onSelectZone={handleSelectZone}
            onLoadSamples={handleLoadSamples}
            onClearSamples={handleClearSamples}
            onUpdateReportPrivacy={handleUpdateReportPrivacy}
            onDeleteReport={handleDeleteReport}
            onAuthExpired={handleAuthExpired}
          />
        )}

        {/* Compact mobile footer link above bottom tab bar */}
        <div className="md:hidden mt-8 pt-4 border-t border-teal-950/10 text-center space-y-1.5 text-xs text-teal-900/70">
          <p>{t.footerNote}</p>
          <button
            type="button"
            onClick={() => handleNavigate('privacy')}
            data-testid="mobile-footer-privacy-link"
            className="inline-flex min-h-[36px] items-center font-semibold text-teal-800 underline underline-offset-4 hover:text-teal-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded"
          >
            {PRIVACY_COPY[language].footerLink}
          </button>
        </div>
      </main>

      <footer className="hidden md:block border-t border-teal-950/10 bg-white/60 py-5">
        <div className="mx-auto max-w-5xl px-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-teal-900/65">
          <span>{t.footerNote}</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => handleNavigate('privacy')}
            data-testid="footer-privacy-link"
            className="font-semibold text-teal-800 underline underline-offset-4 hover:text-teal-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded"
          >
            {PRIVACY_COPY[language].footerLink}
          </button>
        </div>
      </footer>

      <MobileTabBar
        activeScreen={screen}
        t={t}
        showDemoPriority={canAccessDemo}
        onNavigate={handleNavigate}
      />
    </div>
  );
}
