import { useMemo, useState } from 'react';
import { Loader2, Save, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { PRIVACY_COPY } from '../lib/privacyCopy.ts';
import { formatReportTimestamp } from '../lib/reportUtils.ts';
import { AL_DHAFRA_ZONE_LOCATIONS } from '../lib/zoneLocations.ts';
import { resolveReportZoneId } from '../lib/zoneRisk.ts';
import type { Language, MangroveReport } from '../types/report.ts';

interface AdminPrivacySectionProps {
  language: Language;
  reports: MangroveReport[];
  onUpdateReportPrivacy: (
    reportId: string,
    patch: { note?: string; locationLabel?: string; clearCoordinates?: boolean }
  ) => Promise<boolean>;
  onDeleteReport: (reportId: string) => Promise<boolean>;
}

export function AdminPrivacySection({
  language,
  reports,
  onUpdateReportPrivacy,
  onDeleteReport,
}: AdminPrivacySectionProps) {
  const copy = PRIVACY_COPY[language].adminPrivacy;
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState('');
  const [editLocationLabel, setEditLocationLabel] = useState('');
  const [clearCoords, setClearCoords] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const filteredReports = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return reports.slice(0, 12);
    }
    return reports
      .filter((r) => {
        const zoneId = resolveReportZoneId(r);
        const zone = zoneId
          ? AL_DHAFRA_ZONE_LOCATIONS.find((z) => z.id === zoneId)
          : undefined;
        return (
          r.id.toLowerCase().includes(q) ||
          r.location.label.toLowerCase().includes(q) ||
          r.note.toLowerCase().includes(q) ||
          (zone?.name.toLowerCase().includes(q) ?? false) ||
          (zone?.nameAr.toLowerCase().includes(q) ?? false)
        );
      })
      .slice(0, 20);
  }, [query, reports]);

  function openEditor(report: MangroveReport) {
    if (selectedId === report.id) {
      setSelectedId(null);
      return;
    }
    setSelectedId(report.id);
    setEditNote(report.note);
    setEditLocationLabel(report.location.label);
    setClearCoords(false);
    setConfirmDeleteId(null);
    setStatusMessage('');
    setErrorMessage('');
  }

  async function handleSave(reportId: string) {
    setBusyId(reportId);
    setStatusMessage('');
    setErrorMessage('');
    try {
      const ok = await onUpdateReportPrivacy(reportId, {
        note: editNote,
        locationLabel: editLocationLabel,
        clearCoordinates: clearCoords,
      });
      if (ok) {
        setStatusMessage(copy.savedNotice);
        setClearCoords(false);
      } else {
        setErrorMessage(copy.actionError);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete(reportId: string) {
    setBusyId(reportId);
    setStatusMessage('');
    setErrorMessage('');
    try {
      const ok = await onDeleteReport(reportId);
      if (ok) {
        setStatusMessage(copy.deletedNotice);
        setConfirmDeleteId(null);
        if (selectedId === reportId) {
          setSelectedId(null);
        }
      } else {
        setErrorMessage(copy.actionError);
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      className="rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-6 shadow-xs space-y-4"
      data-testid="admin-privacy-section"
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-teal-950">
          <ShieldCheck className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 className="text-lg font-semibold">{copy.title}</h2>
        </div>
        <p className="text-sm text-teal-900/70">{copy.subtitle}</p>
        <p className="text-xs text-teal-900/65 leading-relaxed">
          {copy.manualHandlingNote}
        </p>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="admin-privacy-search"
          className="block text-xs font-semibold text-teal-950"
        >
          {copy.searchLabel}
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-teal-900/50"
            aria-hidden="true"
          />
          <input
            id="admin-privacy-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={copy.searchPlaceholder}
            className="w-full min-h-[44px] rounded-xl border border-teal-950/15 bg-white ps-9 pe-3.5 py-2 text-sm text-teal-950 placeholder:text-teal-900/45 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          />
        </div>
      </div>

      {statusMessage && (
        <p role="status" className="text-sm font-medium text-emerald-800">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="text-sm font-medium text-rose-800">
          {errorMessage}
        </p>
      )}

      {filteredReports.length === 0 ? (
        <p className="text-sm text-teal-900/65">{copy.emptyState}</p>
      ) : (
        <ul className="divide-y divide-teal-950/10" data-testid="admin-privacy-report-list">
          {filteredReports.map((report) => {
            const isEditing = selectedId === report.id;
            const isConfirmingDelete = confirmDeleteId === report.id;
            const isBusy = busyId === report.id;
            const hasCoords =
              typeof report.location.lat === 'number' &&
              typeof report.location.lng === 'number';

            return (
              <li key={report.id} className="py-3 first:pt-1 last:pb-1 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs sm:text-sm font-semibold text-teal-950 truncate">
                      {report.assessment.issue} · {report.location.label}
                    </div>
                    <div className="text-[11px] text-teal-900/65 font-mono truncate">
                      {copy.reportIdPrefix}:{' '}
                      <span dir="ltr" className="inline-block">
                        {report.id}
                      </span>
                    </div>
                    <div className="text-[11px] text-teal-900/65 tabular-nums">
                      {formatReportTimestamp(report.createdAt, language)} ·{' '}
                      {hasCoords ? copy.coordsPresent : copy.coordsCleared}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditor(report)}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-teal-900/20 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-50 disabled:opacity-50"
                    >
                      {isEditing ? copy.cancelBtn : copy.editBtn}
                    </button>

                    {!isConfirmingDelete ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setConfirmDeleteId(report.id);
                          setStatusMessage('');
                          setErrorMessage('');
                        }}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{copy.deleteBtn}</span>
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-rose-900">
                          {copy.confirmDeletePrompt}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleConfirmDelete(report.id)}
                          data-testid={`confirm-delete-${report.id}`}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                        >
                          {isBusy && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                          )}
                          <span>{copy.confirmDeleteBtn}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-teal-950/15 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-50"
                        >
                          {copy.cancelBtn}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {isEditing && (
                  <div className="rounded-2xl border border-teal-950/10 bg-teal-50/40 p-3.5 space-y-3">
                    <div className="space-y-1">
                      <label
                        htmlFor={`privacy-loc-${report.id}`}
                        className="block text-xs font-semibold text-teal-950"
                      >
                        {copy.locationLabel}
                      </label>
                      <input
                        id={`privacy-loc-${report.id}`}
                        type="text"
                        value={editLocationLabel}
                        onChange={(e) => setEditLocationLabel(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-teal-950/15 bg-white px-3 py-2 text-sm text-teal-950 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor={`privacy-note-${report.id}`}
                        className="block text-xs font-semibold text-teal-950"
                      >
                        {copy.noteLabel}
                      </label>
                      <textarea
                        id={`privacy-note-${report.id}`}
                        rows={2}
                        value={editNote}
                        onChange={(e) => setEditNote(e.target.value)}
                        className="w-full rounded-xl border border-teal-950/15 bg-white px-3 py-2 text-sm text-teal-950 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                      />
                    </div>

                    {hasCoords && (
                      <label
                        htmlFor={`privacy-clear-coords-${report.id}`}
                        className="flex items-center gap-2.5 text-xs sm:text-sm text-teal-950 cursor-pointer"
                      >
                        <input
                          id={`privacy-clear-coords-${report.id}`}
                          type="checkbox"
                          checked={clearCoords}
                          onChange={(e) => setClearCoords(e.target.checked)}
                          className="h-4 w-4 rounded border-teal-900/30 text-teal-700 focus:ring-teal-700"
                        />
                        <span>{copy.clearCoordsCheckbox}</span>
                      </label>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSave(report.id)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                        ) : (
                          <Save className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>{isBusy ? copy.savingBtn : copy.saveChangesBtn}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setSelectedId(null)}
                        className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-teal-950/15 bg-white px-3 py-1.5 text-xs font-semibold text-teal-900 hover:bg-teal-50"
                      >
                        {copy.cancelBtn}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
