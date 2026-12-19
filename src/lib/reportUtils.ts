import type {
  IssueType,
  Language,
  MangroveReport,
  ReportLocation,
  ReportStatus,
  VerificationStatus,
} from '../types/report.ts';

export function resolveVerificationStatus(
  report: Pick<MangroveReport, 'verificationStatus'>
): VerificationStatus {
  if (
    report.verificationStatus === 'verified' ||
    report.verificationStatus === 'false_alarm' ||
    report.verificationStatus === 'unverified'
  ) {
    return report.verificationStatus;
  }
  return 'unverified';
}

export function resolveReportStatus(
  report: Pick<MangroveReport, 'status' | 'responders'>
): ReportStatus {
  if (
    report.status === 'open' ||
    report.status === 'responding' ||
    report.status === 'cleared'
  ) {
    return report.status;
  }
  if (Array.isArray(report.responders) && report.responders.length > 0) {
    return 'responding';
  }
  return 'open';
}

export function buildGoogleMapsUrl(location: ReportLocation): string {
  if (
    typeof location.lat === 'number' &&
    Number.isFinite(location.lat) &&
    typeof location.lng === 'number' &&
    Number.isFinite(location.lng)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${location.lat.toFixed(6)},${location.lng.toFixed(6)}`;
  }
  const query = location.label.trim() || 'Al Dhafra, Abu Dhabi, UAE';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function formatReportTimestamp(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const locale = language === 'ar' ? 'ar-AE-u-nu-latn' : 'en-AE';
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export type ReportValidationError = 'missing_photo' | 'missing_location';

export function validateReportInput(params: {
  issueType: IssueType | '';
  photoDataUrl: string;
  locationLabel: string;
  lat?: number;
  lng?: number;
}): ReportValidationError[] {
  const errors: ReportValidationError[] = [];
  if (!params.photoDataUrl.trim()) {
    errors.push('missing_photo');
  }
  const hasCoords =
    typeof params.lat === 'number' &&
    Number.isFinite(params.lat) &&
    typeof params.lng === 'number' &&
    Number.isFinite(params.lng);
  if (!hasCoords && !params.locationLabel.trim()) {
    errors.push('missing_location');
  }
  return errors;
}
