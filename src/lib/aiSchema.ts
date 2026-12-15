import type { AiAssessment, IssueType, Language, Severity } from '../types/report.ts';

const VALID_SEVERITIES = new Set<Severity>(['low', 'medium', 'high']);

const FALLBACK_DATA: Record<
  Language,
  Record<IssueType, AiAssessment>
> = {
  en: {
    litter: {
      issue: 'Coastal Litter',
      severity: 'medium',
      summary:
        'Visible waste or plastics reported near mangrove roots. Your report was saved locally for follow-up.',
      suggestedAction:
        'Keep the area undisturbed and share the location link with Al Dhafra municipal cleanup teams.',
    },
    oil_sheen: {
      issue: 'Possible Oil Sheen',
      severity: 'high',
      summary:
        'Potential surface fuel or oil sheen reported in tidal waters. Saved locally for urgent review.',
      suggestedAction:
        'Avoid wading into the water and notify Abu Dhabi environmental responders promptly using the saved location.',
    },
    damaged_trees: {
      issue: 'Damaged or Dead Trees',
      severity: 'high',
      summary:
        'Broken branches, stressed foliage, or dead mangrove trees reported. Saved locally for inspection.',
      suggestedAction:
        'Do not prune or disturb roots; pass the coordinates and photo to local mangrove rangers.',
    },
    vehicle_tracks: {
      issue: 'Vehicle Tracks on Tidal Flats',
      severity: 'medium',
      summary:
        'Tire tracks reported across sensitive mudflats or seedling zones. Saved locally for monitoring.',
      suggestedAction:
        'Stay off tidal flats and share the location with Al Dhafra coastal patrol teams.',
    },
    healthy_regrowth: {
      issue: 'Healthy Mangrove Regrowth',
      severity: 'low',
      summary:
        'Young mangrove shoots and healthy tidal habitat recorded. Saved locally to support monitoring.',
      suggestedAction:
        'Keep clear of young seedlings so natural regeneration can continue undisturbed.',
    },
  },
  ar: {
    litter: {
      issue: 'نفايات ساحلية',
      severity: 'medium',
      summary:
        'تم الإبلاغ عن نفايات أو مواد بلاستيكية قرب جذور القرم. تم حفظ البلاغ محلياً للمتابعة.',
      suggestedAction:
        'اترك الموقع دون عبث وشارك رابط الموقع مع فرق النظافة البلدية في الظفرة.',
    },
    oil_sheen: {
      issue: 'احتمال وجود بقعة زيتية',
      severity: 'high',
      summary:
        'تم الإبلاغ عن بقعة زيتية أو وقود محتمل على سطح المياه. تم حفظ البلاغ محلياً للمراجعة العاجلة.',
      suggestedAction:
        'تجنب النزول إلى الماء وأبلغ الجهات البيئية المختصة في أبوظبي فوراً مع مشاركة الموقع.',
    },
    damaged_trees: {
      issue: 'أشجار قرم متضررة أو ميتة',
      severity: 'high',
      summary:
        'تم الإبلاغ عن أغصان مكسورة أو أشجار قرم متضررة. تم حفظ البلاغ محلياً للفحص الميداني.',
      suggestedAction:
        'لا تقطع الأغصان ولا تعبث بالجذور، وأرسل الإحداثيات والصورة إلى مراقبي القرم المحليين.',
    },
    vehicle_tracks: {
      issue: 'آثار مركبات في المسطحات المدية',
      severity: 'medium',
      summary:
        'تم رصد آثار إطارات مركبات في مناطق الطين أو شتلات القرم الحساسة. تم حفظ البلاغ للمتابعة.',
      suggestedAction:
        'تجنب القيادة على المسطحات المدية وشارك الموقع مع دوريات السواحل في الظفرة.',
    },
    healthy_regrowth: {
      issue: 'نمو جديد وسليم لأشجار القرم',
      severity: 'low',
      summary:
        'تم توثيق نمو شتلات قرم سليمة وبيئة ساحلية صحية. تم حفظ الملاحظة لدعم الرصد.',
      suggestedAction:
        'حافظ على مسافة آمنة بعيداً عن الشتلات الصغيرة ليستمر النمو الطبيعي دون إزعاج.',
    },
  },
};

export function normalizeSeverity(value: unknown): Severity {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (VALID_SEVERITIES.has(lower as Severity)) {
      return lower as Severity;
    }
  }
  return 'medium';
}

export function normalizeAiAssessment(
  raw: unknown,
  fallbackIssue: string,
  fallbackSeverity: Severity = 'medium'
): AiAssessment | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const obj = raw as Record<string, unknown>;
  const issue =
    typeof obj.issue === 'string' && obj.issue.trim().length > 0
      ? obj.issue.trim()
      : fallbackIssue;
  const summary = typeof obj.summary === 'string' ? obj.summary.trim() : '';
  const suggestedAction =
    typeof obj.suggestedAction === 'string' ? obj.suggestedAction.trim() : '';

  if (!summary || !suggestedAction) {
    return null;
  }

  const severity =
    typeof obj.severity === 'string' &&
    VALID_SEVERITIES.has(obj.severity.trim().toLowerCase() as Severity)
      ? (obj.severity.trim().toLowerCase() as Severity)
      : fallbackSeverity;

  return {
    issue,
    severity,
    summary,
    suggestedAction,
  };
}

export function parseStrictAiJson(
  rawText: string | undefined,
  issueType: IssueType,
  language: Language
): AiAssessment | null {
  if (!rawText) {
    return null;
  }
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '');

  try {
    const parsed = JSON.parse(cleaned) as unknown;
    const fallback = buildFallbackAssessment(issueType, '', language);
    return normalizeAiAssessment(parsed, fallback.issue, fallback.severity);
  } catch {
    return null;
  }
}

export function buildFallbackAssessment(
  issueType: IssueType,
  note: string,
  language: Language
): AiAssessment {
  const base = FALLBACK_DATA[language][issueType] ?? FALLBACK_DATA[language].litter;
  const trimmedNote = note.trim();
  if (!trimmedNote) {
    return { ...base };
  }
  const notePrefix = language === 'ar' ? 'ملاحظة المُبلّغ: ' : 'Reporter note: ';
  return {
    ...base,
    summary: `${base.summary} ${notePrefix}${trimmedNote}`,
  };
}
