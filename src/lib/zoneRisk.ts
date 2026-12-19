import type {
  Language,
  MangroveReport,
  MangroveZone,
  ReportLocation,
  Severity,
  VerificationStatus,
  ZoneLocationRef,
  ZoneRiskBreakdown,
  ZoneRiskFactorKey,
} from '../types/report.ts';
import { resolveReportStatus, resolveVerificationStatus } from './reportUtils.ts';
import { AL_DHAFRA_ZONE_LOCATIONS } from './zoneLocations.ts';

export const MAX_ZONE_LINK_DISTANCE_KM = 25;

const SEVERITY_WEIGHTS: Record<Severity, number> = {
  low: 0.5,
  medium: 1,
  high: 1.5,
};

const VERIFICATION_WEIGHTS: Record<VerificationStatus, number> = {
  unverified: 0.7,
  verified: 1.0,
  false_alarm: 0,
};

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function average(nums: number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((sum, n) => sum + n, 0) / nums.length;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return r * c;
}

const ZONE_KEYWORDS: Array<{ zoneId: string; terms: string[] }> = [
  { zoneId: 'mirfa-lagoon', terms: ['mirfa', 'al mirfa', 'المرفأ', 'خور المرفأ'] },
  { zoneId: 'marawah-east', terms: ['marawah', 'مروح', 'محمية مروح'] },
  { zoneId: 'sir-bani-yas', terms: ['sir bani yas', 'bani yas', 'صير بني ياس'] },
  { zoneId: 'delma-shore', terms: ['delma', 'dalma', 'دلما'] },
  { zoneId: 'bu-tinah', terms: ['bu tinah', 'butinah', 'بوطينة'] },
  { zoneId: 'sila-inlet', terms: ['sila', 'al sila', 'السلع'] },
];

export function findNearestZone<T extends ZoneLocationRef = ZoneLocationRef>(
  location: ReportLocation,
  zones: T[] = AL_DHAFRA_ZONE_LOCATIONS as T[]
): { zone: T | null; distanceKm?: number } {
  if (zones.length === 0) {
    return { zone: null };
  }

  if (
    typeof location.lat === 'number' &&
    Number.isFinite(location.lat) &&
    typeof location.lng === 'number' &&
    Number.isFinite(location.lng)
  ) {
    let bestZone = zones[0];
    let bestDistance = haversineKm(location.lat, location.lng, bestZone.lat, bestZone.lng);

    for (let i = 1; i < zones.length; i += 1) {
      const candidate = zones[i];
      const dist = haversineKm(location.lat, location.lng, candidate.lat, candidate.lng);
      if (dist < bestDistance) {
        bestDistance = dist;
        bestZone = candidate;
      }
    }

    const roundedDist = Number(bestDistance.toFixed(1));
    if (bestDistance > MAX_ZONE_LINK_DISTANCE_KM) {
      return { zone: null, distanceKm: roundedDist };
    }
    return { zone: bestZone, distanceKm: roundedDist };
  }

  const normalizedLabel = location.label.trim().toLowerCase();
  for (const entry of ZONE_KEYWORDS) {
    if (entry.terms.some((term) => normalizedLabel.includes(term))) {
      const matched = zones.find((z) => z.id === entry.zoneId);
      if (matched) {
        return { zone: matched };
      }
    }
  }

  return { zone: null };
}

export function resolveReportZoneId(
  report: MangroveReport,
  zones: ZoneLocationRef[] = AL_DHAFRA_ZONE_LOCATIONS
): string | null {
  if (report.zoneId === null) {
    return null;
  }
  if (typeof report.zoneId === 'string' && zones.some((z) => z.id === report.zoneId)) {
    return report.zoneId;
  }
  return findNearestZone(report.location, zones).zone?.id ?? null;
}

export function getZoneLinkedReports(
  zoneId: string,
  reports: MangroveReport[],
  zones: ZoneLocationRef[] = AL_DHAFRA_ZONE_LOCATIONS
): MangroveReport[] {
  return reports.filter((r) => resolveReportZoneId(r, zones) === zoneId);
}

function getRecentLinkedThreatReports(
  zoneId: string,
  reports: MangroveReport[],
  nowMs: number,
  zones: ZoneLocationRef[]
): MangroveReport[] {
  const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
  return getZoneLinkedReports(zoneId, reports, zones).filter((r) => {
    if (r.issueType === 'healthy_regrowth') {
      return false;
    }
    if (resolveVerificationStatus(r) === 'false_alarm') {
      return false;
    }
    if (resolveReportStatus(r) === 'cleared') {
      return false;
    }
    const createdMs = Date.parse(r.createdAt);
    if (Number.isNaN(createdMs)) return false;
    const ageMs = nowMs - createdMs;
    return ageMs >= -60000 && ageMs <= ninetyDaysMs;
  });
}

export function countRecentLinkedReports(
  zoneId: string,
  reports: MangroveReport[],
  nowMs: number = Date.now(),
  zones: ZoneLocationRef[] = AL_DHAFRA_ZONE_LOCATIONS
): number {
  const recentThreatReports = getRecentLinkedThreatReports(zoneId, reports, nowMs, zones);
  const weightedSum = recentThreatReports.reduce((sum, report) => {
    const severityWeight = SEVERITY_WEIGHTS[report.assessment.severity] ?? 1;
    const verificationWeight = VERIFICATION_WEIGHTS[resolveVerificationStatus(report)];
    return sum + severityWeight * verificationWeight;
  }, 0);
  return Number(weightedSum.toFixed(2));
}

export function computeZoneRisk(
  zone: MangroveZone,
  reports: MangroveReport[],
  nowMs: number = Date.now(),
  allZones: ZoneLocationRef[] = AL_DHAFRA_ZONE_LOCATIONS
): ZoneRiskBreakdown {
  const series = zone.monthlySeries;
  const latest = series[series.length - 1];
  const recentWindow = series.slice(-3);
  const priorWindow = series.slice(0, Math.max(1, series.length - 3));

  const recentNdviAvg = average(recentWindow.map((p) => p.ndvi));
  const priorNdviAvg = average(priorWindow.map((p) => p.ndvi));
  const ndviTrendDelta = Number((recentNdviAvg - priorNdviAvg).toFixed(3));
  const ndviTrendScore =
    ndviTrendDelta >= 0 ? 0 : clampScore((Math.abs(ndviTrendDelta) / 0.18) * 100);

  const latestMonth = latest.date.slice(5, 7);
  const sameMonthPrior =
    series
      .slice(0, -1)
      .reverse()
      .find((p) => p.date.slice(5, 7) === latestMonth) ?? series[0];
  const sameMonthAnomalyDelta = Number((latest.ndvi - sameMonthPrior.ndvi).toFixed(3));
  const anomalyScore =
    sameMonthAnomalyDelta >= 0
      ? 0
      : clampScore((Math.abs(sameMonthAnomalyDelta) / 0.2) * 100);

  const recentNdmiAvg = average(recentWindow.map((p) => p.ndmi));
  const priorNdmiAvg = average(priorWindow.map((p) => p.ndmi));
  const ndmiDelta = Number((recentNdmiAvg - priorNdmiAvg).toFixed(3));

  const recentRedEdgeAvg = average(recentWindow.map((p) => p.redEdge));
  const priorRedEdgeAvg = average(priorWindow.map((p) => p.redEdge));
  const redEdgeDelta = Number((recentRedEdgeAvg - priorRedEdgeAvg).toFixed(3));

  const ndmiDropScore =
    ndmiDelta >= 0 ? 0 : clampScore((Math.abs(ndmiDelta) / 0.16) * 100);
  const redEdgeDropScore =
    redEdgeDelta >= 0 ? 0 : clampScore((Math.abs(redEdgeDelta) / 0.16) * 100);
  const moistureRedEdgeScore = clampScore((ndmiDropScore + redEdgeDropScore) / 2);

  const developmentScore = clampScore(zone.developmentProximityScore);

  const linkedReports90dCount = countRecentLinkedReports(
    zone.id,
    reports,
    nowMs,
    allZones
  );
  const linkedReports90dRawCount = getRecentLinkedThreatReports(
    zone.id,
    reports,
    nowMs,
    allZones
  ).length;
  const communityScore = clampScore(linkedReports90dCount * 25);

  const totalScore = clampScore(
    ndviTrendScore * 0.25 +
      anomalyScore * 0.25 +
      moistureRedEdgeScore * 0.2 +
      developmentScore * 0.15 +
      communityScore * 0.15
  );

  const riskTier: Severity =
    totalScore >= 60 ? 'high' : totalScore >= 30 ? 'medium' : 'low';

  return {
    zoneId: zone.id,
    totalScore,
    riskTier,
    ndviTrendScore,
    anomalyScore,
    moistureRedEdgeScore,
    developmentScore,
    communityScore,
    ndviTrendDelta,
    sameMonthAnomalyDelta,
    ndmiDelta,
    redEdgeDelta,
    linkedReports90dCount,
    linkedReports90dRawCount,
    latestDate: latest.date,
    baselineDate: sameMonthPrior ? sameMonthPrior.date : null,
    latestNdvi: latest.ndvi,
    latestNdmi: latest.ndmi,
    latestRedEdge: latest.redEdge,
  };
}

export function getTopRiskFactors(
  risk: ZoneRiskBreakdown,
  count: number = 2
): Array<{ key: ZoneRiskFactorKey; rawScore: number; weightedPoints: number }> {
  const entries: Array<{
    key: ZoneRiskFactorKey;
    rawScore: number;
    weightedPoints: number;
  }> = [
    {
      key: 'ndviTrend',
      rawScore: risk.ndviTrendScore,
      weightedPoints: Number((risk.ndviTrendScore * 0.25).toFixed(2)),
    },
    {
      key: 'sameMonthAnomaly',
      rawScore: risk.anomalyScore,
      weightedPoints: Number((risk.anomalyScore * 0.25).toFixed(2)),
    },
    {
      key: 'moistureRedEdge',
      rawScore: risk.moistureRedEdgeScore,
      weightedPoints: Number((risk.moistureRedEdgeScore * 0.2).toFixed(2)),
    },
    {
      key: 'developmentProximity',
      rawScore: risk.developmentScore,
      weightedPoints: Number((risk.developmentScore * 0.15).toFixed(2)),
    },
    {
      key: 'communityReports',
      rawScore: risk.communityScore,
      weightedPoints: Number((risk.communityScore * 0.15).toFixed(2)),
    },
  ];

  return entries
    .sort((a, b) => b.weightedPoints - a.weightedPoints || b.rawScore - a.rawScore)
    .slice(0, count);
}

export function buildZoneRanking(
  zones: MangroveZone[] = [],
  reports: MangroveReport[] = [],
  nowMs: number = Date.now()
): Array<{ zone: MangroveZone; risk: ZoneRiskBreakdown }> {
  return zones
    .map((zone) => ({
      zone,
      risk: computeZoneRisk(zone, reports, nowMs, zones),
    }))
    .sort((a, b) => b.risk.totalScore - a.risk.totalScore);
}

export function buildZoneFallbackExplanation(
  zone: MangroveZone,
  risk: ZoneRiskBreakdown,
  language: Language
): string {
  const zoneName = language === 'ar' ? zone.nameAr : zone.name;
  const ndviSign = risk.ndviTrendDelta > 0 ? '+' : '';
  const anomSign = risk.sameMonthAnomalyDelta > 0 ? '+' : '';

  if (language === 'ar') {
    const ltr = (value: string | number) => `\u2066\u200E${value}\u200E\u2069`;
    return `سجلت منطقة ${zoneName} مؤشر خطورة ${ltr(risk.totalScore)} من 100 حتى ${ltr(risk.latestDate)}، مع متوسط NDVI أخير ${ltr(risk.latestNdvi.toFixed(2))} وتغير اتجاه ${ltr(`${ndviSign}${risk.ndviTrendDelta.toFixed(3)}`)} وفارق سنوي ${ltr(`${anomSign}${risk.sameMonthAnomalyDelta.toFixed(3)}`)} مقارنة بشهر ${ltr(risk.baselineDate ?? risk.latestDate)}. بلغت درجة القرب من التطوير ${ltr(risk.developmentScore)} من 100 مع وزن بلاغات مجتمعية ${ltr(risk.linkedReports90dCount)} (${ltr(risk.linkedReports90dRawCount)} بلاغات مهددة خلال آخر 90 يوماً).`;
  }

  return `${zoneName} has a screening risk score of ${risk.totalScore}/100 as of ${risk.latestDate}, with latest NDVI at ${risk.latestNdvi.toFixed(2)} (trend ${ndviSign}${risk.ndviTrendDelta.toFixed(3)}, same-month anomaly ${anomSign}${risk.sameMonthAnomalyDelta.toFixed(3)} vs ${risk.baselineDate ?? risk.latestDate}). Development proximity is ${risk.developmentScore}/100 with ${risk.linkedReports90dRawCount} threat report(s) (severity-weighted ${risk.linkedReports90dCount}) in the last 90 days.`;
}
