export type Language = 'en' | 'ar';

export type IssueType =
  | 'litter'
  | 'oil_sheen'
  | 'damaged_trees'
  | 'vehicle_tracks'
  | 'healthy_regrowth';

export type Severity = 'low' | 'medium' | 'high';

export type VerificationStatus = 'unverified' | 'verified' | 'false_alarm';

export type ReportStatus = 'open' | 'responding' | 'cleared';

export type UserRole = 'staff' | 'admin';

export type AssessmentSource = 'gemini' | 'fallback';

export interface ReportResponder {
  staffId: string;
  staffName: string;
  joinedAt: string;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
}

export interface StoredUser extends PublicUser {
  passwordHash: string;
  salt: string;
  tokenVersion?: number;
}

export type ZoneRiskFactorKey =
  | 'ndviTrend'
  | 'sameMonthAnomaly'
  | 'moistureRedEdge'
  | 'developmentProximity'
  | 'communityReports';

export interface AiAssessment {
  issue: string;
  severity: Severity;
  summary: string;
  suggestedAction: string;
}

export interface ReportLocation {
  label: string;
  lat?: number;
  lng?: number;
}

export interface MangroveReport {
  id: string;
  issueType: IssueType;
  photoDataUrl: string;
  note: string;
  location: ReportLocation;
  zoneId?: string | null;
  verificationStatus?: VerificationStatus;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  status?: ReportStatus;
  responders?: ReportResponder[];
  responderCount?: number;
  clearedBy?: string | null;
  clearedAt?: string | null;
  clearNote?: string | null;
  isSample?: boolean;
  createdAt: string;
  assessment: AiAssessment;
  assessmentSource?: AssessmentSource;
  usedFallback: boolean;
  coordinatesRedacted?: boolean;
  noteRedacted?: boolean;
  photoRedacted?: boolean;
  privacyConsentAt?: string;
  privacyNoticeVersion?: string;
}

export interface ZoneMonthlyPoint {
  date: string;
  ndvi: number;
  ndmi: number;
  redEdge: number;
}

export interface ZoneLocationRef {
  id: string;
  name: string;
  nameAr: string;
  lat: number;
  lng: number;
}

export interface MangroveZone extends ZoneLocationRef {
  provenance?: 'simulated' | string;
  developmentProximityScore: number;
  monthlySeries: ZoneMonthlyPoint[];
}

export interface ZoneRiskBreakdown {
  zoneId: string;
  totalScore: number;
  riskTier: Severity;
  ndviTrendScore: number;
  anomalyScore: number;
  moistureRedEdgeScore: number;
  developmentScore: number;
  communityScore: number;
  ndviTrendDelta: number;
  sameMonthAnomalyDelta: number;
  ndmiDelta: number;
  redEdgeDelta: number;
  linkedReports90dCount: number;
  linkedReports90dRawCount: number;
  latestDate: string;
  baselineDate: string | null;
  latestNdvi: number;
  latestNdmi: number;
  latestRedEdge: number;
}

export type ScreenId =
  | 'home'
  | 'priority'
  | 'zone-detail'
  | 'report'
  | 'result'
  | 'reports'
  | 'tips'
  | 'about'
  | 'privacy'
  | 'staff-login'
  | 'admin';
