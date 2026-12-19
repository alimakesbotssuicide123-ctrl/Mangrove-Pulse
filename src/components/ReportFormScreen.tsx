import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Car,
  Check,
  Droplets,
  LocateFixed,
  MapPin,
  ShieldCheck,
  Sprout,
  Trash2,
  Trees,
  X,
} from 'lucide-react';
import { compressImageFile, ImageTooLargeError } from '../lib/imageUtils.ts';
import { PRIVACY_COPY } from '../lib/privacyCopy.ts';
import { validateReportInput } from '../lib/reportUtils.ts';
import type { Translations } from '../lib/i18n.ts';
import type { IssueType, Language, ReportLocation } from '../types/report.ts';

export interface ReportSubmissionPayload {
  issueType: IssueType;
  photoDataUrl: string;
  imageBase64: string;
  mimeType: string;
  note: string;
  location: ReportLocation;
  privacyConsent: boolean;
}

interface ReportFormScreenProps {
  language: Language;
  t: Translations;
  isSubmitting: boolean;
  onSubmitReport: (payload: ReportSubmissionPayload) => void;
  onOpenPrivacy: () => void;
}

const ISSUE_OPTIONS: Array<{
  id: IssueType;
  Icon: typeof Trash2;
}> = [
  { id: 'litter', Icon: Trash2 },
  { id: 'oil_sheen', Icon: Droplets },
  { id: 'damaged_trees', Icon: Trees },
  { id: 'vehicle_tracks', Icon: Car },
  { id: 'healthy_regrowth', Icon: Sprout },
];

export function ReportFormScreen({
  language,
  t,
  isSubmitting,
  onSubmitReport,
  onOpenPrivacy,
}: ReportFormScreenProps) {
  const privacy = PRIVACY_COPY[language].submissionNotice;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [issueType, setIssueType] = useState<IssueType>('litter');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [imageBase64, setImageBase64] = useState('');
  const [mimeType, setMimeType] = useState('image/jpeg');
  const [note, setNote] = useState('');
  const [manualLocation, setManualLocation] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'loading' | 'captured' | 'error'>('idle');
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setFormErrors([]);
    try {
      const processed = await compressImageFile(file);
      setPhotoDataUrl(processed.dataUrl);
      setImageBase64(processed.base64);
      setMimeType(processed.mimeType);
    } catch (err) {
      setFormErrors([
        err instanceof ImageTooLargeError
          ? t.reportForm.errorImageTooLarge
          : t.reportForm.errorImageRead,
      ]);
    }
  }

  function handleUseGps() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('error');
      return;
    }

    setGpsStatus('loading');
    setFormErrors([]);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        setCoords({ lat, lng });
        setGpsStatus('captured');
      },
      () => {
        setGpsStatus('error');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const validation = validateReportInput({
      issueType,
      photoDataUrl,
      locationLabel: manualLocation,
      lat: coords?.lat,
      lng: coords?.lng,
    });

    const messages = validation.map((err) =>
      err === 'missing_photo'
        ? t.reportForm.errorMissingPhoto
        : t.reportForm.errorMissingLocation
    );
    if (!privacyConsent) {
      messages.push(privacy.errorMissingConsent);
    }

    if (messages.length > 0) {
      setFormErrors(messages);
      return;
    }

    const fallbackCoordsLabel = coords
      ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
      : '';
    const location: ReportLocation = {
      label: manualLocation.trim() || fallbackCoordsLabel,
      lat: coords?.lat,
      lng: coords?.lng,
    };

    setFormErrors([]);
    onSubmitReport({
      issueType,
      photoDataUrl,
      imageBase64,
      mimeType,
      note: note.trim(),
      location,
      privacyConsent: true,
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mx-auto max-w-2xl rounded-3xl bg-white border border-teal-950/10 p-4 sm:p-8 shadow-xs space-y-5 sm:space-y-6"
    >
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-teal-950 text-balance">
          {t.reportForm.title}
        </h1>
        <p className="text-sm sm:text-base text-teal-900/70">
          {t.reportForm.subtitle}
        </p>
      </div>

      {/* Issue Type Selection */}
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-teal-950">
          {t.reportForm.issueLabel}
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {ISSUE_OPTIONS.map(({ id, Icon }) => {
            const isSelected = issueType === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setIssueType(id)}
                aria-pressed={isSelected}
                className={`flex min-h-[52px] items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-start transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                  isSelected
                    ? 'border-teal-700 bg-teal-50 text-teal-950 font-semibold'
                    : 'border-teal-950/15 bg-white text-teal-900 hover:bg-teal-50/40 font-medium'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-5 w-5 shrink-0 ${
                      isSelected ? 'text-teal-700' : 'text-teal-700/70'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-sm sm:text-base">{t.issues[id]}</span>
                </span>
                {isSelected && (
                  <Check className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Photo Upload */}
      <div className="space-y-2.5">
        <span
          id="report-photo-label"
          className="block text-sm font-semibold text-teal-950"
        >
          {t.reportForm.photoLabel}
        </span>
        <input
          ref={fileInputRef}
          id="report-photo-input"
          type="file"
          accept="image/*"
          aria-labelledby="report-photo-label"
          onChange={handleFileChange}
          className="hidden"
        />

        {photoDataUrl ? (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl border border-teal-950/10 bg-teal-50/40">
              <img
                src={photoDataUrl}
                alt={t.reportForm.photoSelected}
                className="h-48 sm:h-56 w-full object-cover"
              />
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full sm:w-auto inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-teal-900/20 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
            >
              <Camera className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span>{t.reportForm.photoChange}</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[120px] w-full flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-teal-800/25 bg-teal-50/40 p-6 text-center hover:border-teal-700/50 hover:bg-teal-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-teal-700 shadow-xs">
              <Camera className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="text-sm font-semibold text-teal-950">
              {t.reportForm.photoHint}
            </span>
          </button>
        )}
      </div>

      {/* Optional Note */}
      <div className="space-y-2">
        <label
          htmlFor="report-note-input"
          className="block text-sm font-semibold text-teal-950"
        >
          {t.reportForm.noteLabel}
        </label>
        <textarea
          id="report-note-input"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t.reportForm.notePlaceholder}
          className="w-full rounded-2xl border border-teal-950/15 bg-white px-4 py-3 text-base text-teal-950 placeholder:text-teal-900/45 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
      </div>

      {/* Location */}
      <div className="space-y-3">
        <span className="block text-sm font-semibold text-teal-950">
          {t.reportForm.locationLabel}
        </span>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={handleUseGps}
            disabled={gpsStatus === 'loading'}
            className="w-full sm:w-auto inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl border border-teal-700/30 bg-teal-50 px-4 py-2.5 text-sm font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <LocateFixed className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            <span>
              {gpsStatus === 'loading'
                ? t.reportForm.gpsLoading
                : t.reportForm.useGpsButton}
            </span>
          </button>

          {gpsStatus === 'captured' && coords && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-800 tabular-nums">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {t.reportForm.gpsCaptured}{' '}
                  <span dir="ltr" className="inline-block tabular-nums">
                    ({coords.lat.toFixed(4)}, {coords.lng.toFixed(4)})
                  </span>
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setCoords(null);
                  setGpsStatus('idle');
                }}
                data-testid="clear-gps-button"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-teal-900/15 bg-white px-2.5 py-1 text-xs font-semibold text-teal-900 hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
              >
                <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{privacy.clearGpsBtn}</span>
              </button>
            </div>
          )}

          {gpsStatus === 'error' && (
            <span className="text-sm font-medium text-amber-800">
              {t.reportForm.gpsError}
            </span>
          )}
        </div>

        <p className="text-xs text-teal-900/70 leading-relaxed">
          {privacy.gpsOptionalNote}
        </p>

        <div className="space-y-1.5">
          <label
            htmlFor="report-location-input"
            className="block text-xs font-medium text-teal-900/70"
          >
            {t.reportForm.manualLocationLabel}
          </label>
          <input
            id="report-location-input"
            type="text"
            value={manualLocation}
            onChange={(e) => setManualLocation(e.target.value)}
            placeholder={t.reportForm.manualLocationPlaceholder}
            className="w-full min-h-[48px] rounded-xl border border-teal-950/15 bg-white px-4 py-2.5 text-base text-teal-950 placeholder:text-teal-900/45 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          />
        </div>
      </div>

      {/* Privacy Notice & Separate Required Acknowledgement */}
      <section
        aria-labelledby="submission-privacy-heading"
        data-testid="submission-privacy-notice"
        className="rounded-2xl border border-teal-950/15 bg-teal-50/50 p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-teal-950">
          <ShieldCheck className="h-4.5 w-4.5 text-teal-700 shrink-0" aria-hidden="true" />
          <h2 id="submission-privacy-heading" className="text-sm font-semibold">
            {privacy.title}
          </h2>
        </div>

        <ul className="space-y-1.5 text-xs sm:text-sm leading-relaxed text-teal-950/85 list-disc ps-5">
          {privacy.bullets.map((bullet) => (
            <li key={bullet}>{bullet}</li>
          ))}
        </ul>

        <button
          type="button"
          onClick={onOpenPrivacy}
          data-testid="report-form-privacy-link"
          className="inline-flex min-h-[36px] items-center text-xs sm:text-sm font-semibold text-teal-800 underline underline-offset-4 hover:text-teal-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded"
        >
          {privacy.readPolicyLink}
        </button>

        <label
          htmlFor="report-privacy-consent"
          className="flex items-start gap-3 rounded-xl border border-teal-950/15 bg-white p-3 cursor-pointer"
        >
          <input
            id="report-privacy-consent"
            data-testid="report-privacy-consent"
            type="checkbox"
            checked={privacyConsent}
            onChange={(e) => {
              setPrivacyConsent(e.target.checked);
              if (e.target.checked) {
                setFormErrors((prev) =>
                  prev.filter((msg) => msg !== privacy.errorMissingConsent)
                );
              }
            }}
            className="mt-1 h-4.5 w-4.5 shrink-0 rounded border-teal-900/30 text-teal-700 focus:ring-teal-700"
          />
          <span className="text-xs sm:text-sm leading-relaxed text-teal-950">
            {privacy.checkboxLabel}
          </span>
        </label>
      </section>

      {/* Validation Errors */}
      {formErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900 space-y-1"
        >
          {formErrors.map((msg) => (
            <p key={msg}>{msg}</p>
          ))}
        </div>
      )}

      {/* Submit */}
      <button
        type="submit"
        disabled={isSubmitting}
        data-testid="report-submit-button"
        className="w-full min-h-[52px] rounded-2xl bg-teal-700 px-6 py-3.5 text-base font-semibold text-white hover:bg-teal-800 active:scale-[0.99] disabled:opacity-60 transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
      >
        {isSubmitting ? t.reportForm.submittingButton : t.reportForm.submitButton}
      </button>
    </form>
  );
}
