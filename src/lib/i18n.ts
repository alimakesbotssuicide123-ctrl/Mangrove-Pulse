import type {
  IssueType,
  Language,
  ReportStatus,
  Severity,
  UserRole,
  VerificationStatus,
  ZoneRiskFactorKey,
} from '../types/report.ts';

export interface Translations {
  appName: string;
  regionTag: string;
  toggleLanguageLabel: string;
  demoPipelineLabel: string;
  demoDataDisclaimer: string;
  experimentalScoreLabel: string;
  experimentalScoreExplanation: string;
  demoDataTag: string;
  provenanceSimulatedTag: string;
  monthsOfData: (count: number) => string;
  sampleTag: string;
  outsideMonitoredZones: string;
  nav: {
    home: string;
    priority: string;
    report: string;
    reports: string;
    tips: string;
    about: string;
    staff: string;
    admin: string;
    logout: string;
  };
  home: {
    purpose: string;
    officialNotice: string;
    ctaReport: string;
    ctaPriority: string;
    prioritySubtitle: (count: number) => string;
    ctaViewReports: string;
    ctaTips: string;
    ctaAbout: string;
    aboutSubtitle: string;
    reportsCountLabel: (count: number) => string;
    photoAlt: string;
  };
  reportForm: {
    title: string;
    subtitle: string;
    issueLabel: string;
    photoLabel: string;
    photoHint: string;
    photoChange: string;
    photoSelected: string;
    noteLabel: string;
    notePlaceholder: string;
    locationLabel: string;
    useGpsButton: string;
    gpsLoading: string;
    gpsCaptured: string;
    gpsError: string;
    manualLocationLabel: string;
    manualLocationPlaceholder: string;
    submitButton: string;
    submittingButton: string;
    errorMissingPhoto: string;
    errorMissingLocation: string;
    errorImageRead: string;
    errorImageTooLarge: string;
  };
  issues: Record<IssueType, string>;
  severity: Record<Severity, string>;
  reportStatus: Record<ReportStatus, string>;
  verification: {
    label: string;
  } & Record<VerificationStatus, string>;
  result: {
    loadingTitle: string;
    loadingSubtitle: string;
    title: string;
    savedNotice: string;
    savedOutsideNotice: string;
    fallbackNotice: string;
    fallbackOutsideNotice: string;
    aiSourceBadge: string;
    fallbackSourceBadge: string;
    saveErrorTitle: string;
    saveRateLimitError: string;
    saveTooLargeError: string;
    saveGenericError: string;
    issueHeading: string;
    severityHeading: string;
    assessmentSourceHeading: string;
    verificationHeading: string;
    summaryHeading: string;
    actionHeading: string;
    locationHeading: string;
    linkedZoneHeading: string;
    openMaps: string;
    viewReportsBtn: string;
    viewZoneBtn: string;
    reportAnotherBtn: string;
  };
  reportList: {
    title: string;
    subtitle: string;
    tabActive: string;
    tabCleared: string;
    loadingReports: string;
    loadError: string;
    respondingPrefix: string;
    respondBtn: string;
    respondingYouBtn: string;
    clearBtn: string;
    reopenBtn: string;
    clearedByPrefix: string;
    clearNotePrefix: string;
    clearDialogTitle: string;
    clearDialogSubtitle: string;
    clearDialogNoteLabel: string;
    clearDialogNotePlaceholder: string;
    clearDialogErrorEmpty: string;
    clearDialogConfirm: string;
    clearDialogCancel: string;
    actionError: string;
    emptyTitle: string;
    emptySubtitle: string;
    emptyClearedTitle: string;
    emptyClearedSubtitle: string;
    emptyCta: string;
    openMaps: string;
    aiTag: string;
    fallbackTag: string;
    privacyNotice: string;
    photoStaffOnly: string;
    gpsStaffOnly: string;
    noteStaffOnly: string;
    notePrefix: string;
    linkedZonePrefix: string;
  };
  staffLogin: {
    title: string;
    subtitle: string;
    disabledTitle: string;
    disabledBody: string;
    usernameLabel: string;
    passwordLabel: string;
    submitButton: string;
    submittingButton: string;
    signedInTitle: string;
    signedInRole: Record<UserRole, string>;
    goToReports: string;
    goToAdmin: string;
    errorInvalid: string;
    errorMissingFields: string;
  };
  admin: {
    title: string;
    subtitle: string;
    createTitle: string;
    usernameLabel: string;
    usernamePlaceholder: string;
    displayNameLabel: string;
    displayNamePlaceholder: string;
    tempPasswordLabel: string;
    tempPasswordPlaceholder: string;
    createButton: string;
    creatingButton: string;
    createdNotice: string;
    staffListTitle: string;
    loadingStaff: string;
    statusActive: string;
    statusDisabled: string;
    disableBtn: string;
    enableBtn: string;
    resetPasswordBtn: string;
    newPasswordLabel: string;
    savePasswordBtn: string;
    cancelBtn: string;
    passwordUpdatedNotice: string;
    demoTitle: string;
    demoSubtitle: string;
    demoToggleLabel: string;
    demoStateOn: string;
    demoStateOff: string;
    demoModeOnHint: string;
    demoModeOffHint: string;
    demoToggleError: string;
    demoZonesTitle: string;
    demoZonesSubtitle: string;
    openPriorityListBtn: string;
    loadingDemoZones: string;
    loadSamplesBtn: string;
    clearSamplesBtn: string;
    samplesLoadedNotice: string;
    samplesClearedNotice: string;
    sampleCountLabel: (count: number) => string;
  };
  priority: {
    title: string;
    subtitle: string;
    visitThisWeekTitle: string;
    visitThisWeekSubtitle: string;
    topFactorPrefix: string;
    factorShort: Record<ZoneRiskFactorKey, string>;
    scoreLabel: string;
    latestNdvi: string;
    reports90d: (count: number) => string;
    inspectZone: string;
  };
  zoneDetail: {
    backToPriority: string;
    riskScoreLabel: string;
    trendTitle: string;
    trendSubtitle: string;
    breakdownTitle: string;
    factors: Record<ZoneRiskFactorKey, string>;
    suggestedActionsTitle: string;
    suggestedActionsSubtitle: string;
    suggestedActions: Record<ZoneRiskFactorKey, string>;
    explanationTitle: string;
    explanationLoading: string;
    explanationFallbackNote: string;
    retryExplanation: string;
    linkedReportsTitle: string;
    noLinkedReports: string;
    reportHereCta: string;
    latestMetricsLabel: string;
  };
  tips: {
    title: string;
    subtitle: string;
    items: Array<{
      title: string;
      body: string;
    }>;
  };
  about: {
    title: string;
    subtitle: string;
    screeningTitle: string;
    screeningBody: string;
    tiersTitle: string;
    tiers: Array<{
      tier: Severity;
      range: string;
      description: string;
    }>;
    weightsTitle: string;
    weightsList: Array<{
      weight: string;
      label: string;
      detail: string;
    }>;
    limitsTitle: string;
    limitsNotes: string[];
    provenanceTitle: string;
    provenanceItems: string[];
    futureDevelopment: string;
    dataTitle: string;
    dataBody: string;
    serverStorageNote: string;
  };
  footerNote: string;
}

export const TRANSLATIONS: Record<Language, Translations> = {
  en: {
    appName: 'Mangrove Pulse',
    regionTag: 'Al Dhafra, UAE',
    toggleLanguageLabel: 'العربية',
    demoPipelineLabel:
      'Demonstration data. Real pipeline: Sentinel-2 via Google Earth Engine.',
    demoDataDisclaimer:
      'DEMONSTRATION DATA: Environmental indicator values are simulated and are not live satellite measurements.',
    experimentalScoreLabel: 'Experimental Environmental Screening Score',
    experimentalScoreExplanation:
      'This score uses expert-set weights to demonstrate environmental risk screening. It has not been scientifically validated and does not represent a verified prediction of future environmental damage.',
    demoDataTag: 'Demo data',
    provenanceSimulatedTag: 'Simulated',
    monthsOfData: (count: number) => `${count} months of data`,
    sampleTag: 'Sample',
    outsideMonitoredZones: 'Outside monitored zones',
    nav: {
      home: 'Home',
      priority: 'Priority',
      report: 'Report',
      reports: 'Reports',
      tips: 'Tips',
      about: 'About',
      staff: 'Staff',
      admin: 'Admin',
      logout: 'Log out',
    },
    home: {
      purpose:
        'Screen mangrove health across Al Dhafra zones and report coastal threats so local teams can verify and act.',
      officialNotice:
        'Screening index and community reporting tool — supports official monitoring and requires field verification.',
      ctaReport: 'Report a problem',
      ctaPriority: 'Zone priority list',
      prioritySubtitle: (count: number) =>
        `${count} Al Dhafra zones ranked by risk`,
      ctaViewReports: 'Saved reports',
      ctaTips: 'Visitor tips',
      ctaAbout: 'About & limits',
      aboutSubtitle: 'Methodology, risk weights, and screening limits.',
      reportsCountLabel: (count: number) =>
        count === 1 ? '1 saved report' : `${count} saved reports`,
      photoAlt:
        'Grey mangrove trees along calm turquoise tidal waters in Al Dhafra, UAE',
    },
    reportForm: {
      title: 'Report a mangrove issue',
      subtitle:
        'Add a photo, issue type, and location. Saved to the shared server and linked to the nearest zone when within 25 km.',
      issueLabel: 'What did you see?',
      photoLabel: 'Photo evidence',
      photoHint: 'Tap to take or upload a photo',
      photoChange: 'Change photo',
      photoSelected: 'Photo attached',
      noteLabel: 'Optional note',
      notePlaceholder:
        'Share extra details like tide level, landmarks, or size...',
      locationLabel: 'Location',
      useGpsButton: 'Use my GPS location',
      gpsLoading: 'Finding location...',
      gpsCaptured: 'GPS coordinates attached',
      gpsError: 'Could not read GPS. Please enter the area name below.',
      manualLocationLabel: 'Or type location / landmark',
      manualLocationPlaceholder:
        'e.g. Marawah Reserve, Mirfa Lagoon, Sir Bani Yas',
      submitButton: 'Analyze & save report',
      submittingButton: 'Analyzing photo...',
      errorMissingPhoto: 'Please upload or take a photo before submitting.',
      errorMissingLocation:
        'Please share GPS coordinates or enter a location name.',
      errorImageRead: 'Could not process this image. Please try another photo.',
      errorImageTooLarge: 'This photo exceeds the 1.5 MB limit. Please choose a smaller image.',
    },
    issues: {
      litter: 'Litter',
      oil_sheen: 'Oil sheen',
      damaged_trees: 'Damaged or dead trees',
      vehicle_tracks: 'Vehicle tracks',
      healthy_regrowth: 'Healthy regrowth',
    },
    severity: {
      low: 'Low',
      medium: 'Medium',
      high: 'High',
    },
    reportStatus: {
      open: 'Open',
      responding: 'Responding',
      cleared: 'Cleared',
    },
    verification: {
      label: 'Field verification',
      unverified: 'Unverified',
      verified: 'Verified',
      false_alarm: 'False alarm',
    },
    result: {
      loadingTitle: 'Reviewing your report',
      loadingSubtitle:
        'Assessing photo and checking proximity to monitored Al Dhafra zones...',
      title: 'Assessment result',
      savedNotice: 'Report saved and linked to its nearest zone.',
      savedOutsideNotice:
        'Report saved. Location is outside monitored zones, so it does not affect zone scores.',
      fallbackNotice:
        'AI analysis was unavailable, so a fallback guide was used (not AI-verified). Your report is still saved and linked.',
      fallbackOutsideNotice:
        'AI analysis was unavailable, so a fallback guide was used (not AI-verified). Your report was saved as outside monitored zones.',
      aiSourceBadge: 'AI assessment — unverified by staff',
      fallbackSourceBadge: 'Fallback guide — AI unavailable',
      saveErrorTitle: 'Analysis completed, but the report could not be saved',
      saveRateLimitError:
        'Too many reports were submitted from this connection. Please wait up to 10 minutes before submitting again.',
      saveTooLargeError:
        'The uploaded photo exceeds the 1.5 MB limit. Please select a smaller image.',
      saveGenericError:
        'Could not save the report to the server right now. Please try again.',
      issueHeading: 'Detected issue',
      severityHeading: 'Severity',
      assessmentSourceHeading: 'Assessment source',
      verificationHeading: 'Field verification',
      summaryHeading: 'Summary',
      actionHeading: 'Suggested action',
      locationHeading: 'Location',
      linkedZoneHeading: 'Linked zone',
      openMaps: 'Open in Google Maps',
      viewReportsBtn: 'View saved reports',
      viewZoneBtn: 'View linked zone',
      reportAnotherBtn: 'Report another issue',
    },
    reportList: {
      title: 'Saved reports',
      subtitle: 'Shared community reports with zone linkage, status, and map links.',
      tabActive: 'Active',
      tabCleared: 'Cleared',
      loadingReports: 'Loading reports...',
      loadError: 'Could not load reports from the server.',
      respondingPrefix: 'Responding:',
      respondBtn: 'Respond',
      respondingYouBtn: 'Responding (you)',
      clearBtn: 'Clear report',
      reopenBtn: 'Reopen',
      clearedByPrefix: 'Cleared by:',
      clearNotePrefix: 'Resolution note:',
      clearDialogTitle: 'Clear report',
      clearDialogSubtitle:
        'Enter a field note describing what was done or observed before marking this report cleared.',
      clearDialogNoteLabel: 'Resolution note',
      clearDialogNotePlaceholder:
        'e.g. Debris cleared with local team; tidal channel clear.',
      clearDialogErrorEmpty: 'Please enter a resolution note.',
      clearDialogConfirm: 'Clear report',
      clearDialogCancel: 'Cancel',
      actionError: 'Could not update report status. Please try again.',
      emptyTitle: 'No active reports yet',
      emptySubtitle:
        'When you submit a mangrove observation, it appears here and feeds into the nearest zone risk score when within 25 km.',
      emptyClearedTitle: 'No cleared reports yet',
      emptyClearedSubtitle:
        'Reports closed by staff with a resolution note will appear here.',
      emptyCta: 'Report a problem',
      openMaps: 'Google Maps',
      aiTag: 'AI assessment',
      fallbackTag: 'Fallback guide (AI unavailable)',
      privacyNotice:
        'For privacy, public reports hide exact GPS coordinates, uploaded photos, visitor notes, and staff details. Sign in as staff to review full details.',
      photoStaffOnly: 'Photo visible to staff',
      gpsStaffOnly: 'Exact GPS visible to staff',
      noteStaffOnly: 'Visitor note visible to staff only',
      notePrefix: 'Note:',
      linkedZonePrefix: 'Zone:',
    },
    staffLogin: {
      title: 'Staff sign in',
      subtitle:
        'Sign in with a staff or administrator account to respond to, verify, and clear reports.',
      disabledTitle: 'Staff login is disabled',
      disabledBody:
        'Authentication is unavailable because ADMIN_USERNAME, ADMIN_PASSWORD, and TOKEN_SECRET are not configured on the server.',
      usernameLabel: 'Username',
      passwordLabel: 'Password',
      submitButton: 'Log in',
      submittingButton: 'Signing in...',
      signedInTitle: 'Currently signed in',
      signedInRole: {
        staff: 'Staff',
        admin: 'Administrator',
      },
      goToReports: 'View saved reports',
      goToAdmin: 'Open Admin panel',
      errorInvalid: 'Invalid credentials.',
      errorMissingFields: 'Please enter both username and password.',
    },
    admin: {
      title: 'Admin panel',
      subtitle: 'Manage staff accounts and server demonstration data.',
      createTitle: 'Create staff account',
      usernameLabel: 'Username',
      usernamePlaceholder: 'e.g. ranger.ali',
      displayNameLabel: 'Display name',
      displayNamePlaceholder: 'e.g. Ali Al Mansoori',
      tempPasswordLabel: 'Temporary password',
      tempPasswordPlaceholder: 'Minimum 6 characters',
      createButton: 'Create staff account',
      creatingButton: 'Creating...',
      createdNotice: 'Staff account created.',
      staffListTitle: 'Staff accounts',
      loadingStaff: 'Loading accounts...',
      statusActive: 'Active',
      statusDisabled: 'Disabled',
      disableBtn: 'Disable',
      enableBtn: 'Enable',
      resetPasswordBtn: 'Reset password',
      newPasswordLabel: 'New password',
      savePasswordBtn: 'Save password',
      cancelBtn: 'Cancel',
      passwordUpdatedNotice: 'Password updated.',
      demoTitle: 'Admin demo mode',
      demoSubtitle:
        'Simulated environmental indicators and sample reports are restricted to administrators.',
      demoToggleLabel: 'Demo Data',
      demoStateOn: 'ON',
      demoStateOff: 'OFF',
      demoModeOnHint:
        'Demo Data is ON. Simulated zones, priority rankings, and sample reports are visible in this admin session.',
      demoModeOffHint:
        'Demo Data is OFF. Simulated zones, priority rankings, and sample reports are hidden without deleting stored data.',
      demoToggleError: 'Could not update Demo Data setting. Please try again.',
      demoZonesTitle: 'Simulated zone indicators (6 zones)',
      demoZonesSubtitle:
        'All zone NDVI, NDMI, Red-Edge series, and screening scores below are simulated demonstration data.',
      openPriorityListBtn: 'Open demo zone priority list',
      loadingDemoZones: 'Loading simulated zones...',
      loadSamplesBtn: 'Load sample reports',
      clearSamplesBtn: 'Clear samples',
      samplesLoadedNotice: '5 sample reports loaded onto the server.',
      samplesClearedNotice: 'Sample reports cleared from the server.',
      sampleCountLabel: (count: number) =>
        count === 1 ? '1 sample report on server' : `${count} sample reports on server`,
    },
    priority: {
      title: 'Zone priority list',
      subtitle:
        'Six Al Dhafra mangrove zones ranked by experimental environmental screening score (0–100).',
      visitThisWeekTitle: 'Visit this week',
      visitThisWeekSubtitle:
        'Top 3 zones by experimental screening score with each zone’s single biggest driver.',
      topFactorPrefix: 'Top driver:',
      factorShort: {
        ndviTrend: 'NDVI trend decline',
        sameMonthAnomaly: 'Same-month baseline anomaly',
        moistureRedEdge: 'Moisture & Red-Edge drop',
        developmentProximity: 'Development proximity',
        communityReports: 'Recent community reports',
      },
      scoreLabel: 'Experimental Environmental Screening Score',
      latestNdvi: 'Latest NDVI',
      reports90d: (count: number) =>
        count === 1 ? '1 report (90d)' : `${count} reports (90d)`,
      inspectZone: 'View details',
    },
    zoneDetail: {
      backToPriority: 'All zones',
      riskScoreLabel: 'Experimental Environmental Screening Score',
      trendTitle: 'Monthly vegetation & moisture indices',
      trendSubtitle: 'NDVI, NDMI, and Red-Edge monthly series',
      breakdownTitle: 'Score factor breakdown',
      factors: {
        ndviTrend: 'NDVI trend (25%)',
        sameMonthAnomaly: 'Same-month baseline anomaly (25%)',
        moistureRedEdge: 'NDMI & Red-Edge decline (20%)',
        developmentProximity: 'Development proximity (15%)',
        communityReports: 'Community reports in 90d (15%)',
      },
      suggestedActionsTitle: 'Suggested next steps',
      suggestedActionsSubtitle:
        'Rule-based field guidance derived from the top two risk factors.',
      suggestedActions: {
        ndviTrend:
          'Review recent canopy imagery and inspect shoreline edges showing sustained vegetation decline.',
        sameMonthAnomaly:
          'Compare canopy density against prior-year seasonal baselines and check for localized tree stress.',
        moistureRedEdge:
          'Check tidal flow channels, culvert openings, and salinity readings for hydrological stress.',
        developmentProximity:
          'Inspect nearby coastal works, dredging buffers, and heavy-vehicle access routes for runoff or encroachment.',
        communityReports:
          'Schedule a field verification visit within 7 days to inspect reported observations on site.',
      },
      explanationTitle: 'Numeric summary',
      explanationLoading: 'Summarizing zone numbers...',
      explanationFallbackNote: 'Direct numeric summary shown.',
      retryExplanation: 'Refresh AI summary',
      linkedReportsTitle: 'Linked community reports',
      noLinkedReports: 'No community reports linked to this zone yet.',
      reportHereCta: 'Report an issue in this zone',
      latestMetricsLabel: 'Latest reading',
    },
    tips: {
      title: 'Visitor tips',
      subtitle: 'Five simple rules to help protect Al Dhafra mangroves.',
      items: [
        {
          title: 'Stay on boardwalks and channels',
          body: 'Mangrove breathing roots and young seedlings grow in shallow mud and break easily underfoot.',
        },
        {
          title: 'Keep vehicles off tidal flats',
          body: 'Never drive 4x4s or launch motorized watercraft onto muddy banks or mangrove nurseries.',
        },
        {
          title: 'Pack out every piece of litter',
          body: 'Plastic bags, bottles, and fishing line entangle roots and harm coastal marine life.',
        },
        {
          title: 'Give wildlife quiet space',
          body: 'Observe shorebirds, crabs, and turtles from a respectful distance without feeding or chasing them.',
        },
        {
          title: 'Report hazards early',
          body: 'Share photos and locations of oil sheen, tree damage, or dumping so local teams can respond.',
        },
      ],
    },
    about: {
      title: 'About & limits',
      subtitle:
        'How Mangrove Pulse combines demonstration satellite indices with visitor reports.',
      screeningTitle: 'Screening index — needs field verification',
      screeningBody:
        'Mangrove Pulse is an early-warning screening index and community observation tool. A high score highlights where coastal teams should inspect first, not confirmed ecological damage. Every alert must be verified in the field before action, and the app does not replace official environmental monitoring.',
      tiersTitle: 'Risk tier thresholds',
      tiers: [
        {
          tier: 'low',
          range: 'Under 30 (0–29)',
          description: 'Routine monitoring; indices remain close to baseline.',
        },
        {
          tier: 'medium',
          range: '30–59',
          description: 'Moderate signal; review recent imagery and schedule inspection.',
        },
        {
          tier: 'high',
          range: '60+ (60–100)',
          description: 'Elevated screening priority; field verification recommended.',
        },
      ],
      weightsTitle: 'How the 0–100 risk score is calculated',
      weightsList: [
        {
          weight: '25%',
          label: 'NDVI trend',
          detail:
            'Compares the latest 3-month NDVI average against earlier months to detect sustained canopy decline.',
        },
        {
          weight: '25%',
          label: 'Same-month baseline anomaly',
          detail:
            'Compares the newest month against the same calendar month one year prior to control for seasons.',
        },
        {
          weight: '20%',
          label: 'NDMI & Red-Edge decline',
          detail:
            'Tracks drops in canopy moisture (NDMI) and chlorophyll red-edge reflectance.',
        },
        {
          weight: '15%',
          label: 'Development proximity',
          detail:
            'Reflects proximity to coastal construction, dredging corridors, or heavy access roads.',
        },
        {
          weight: '15%',
          label: 'Community reports (last 90 days)',
          detail:
            'Counts active threat reports within 25 km (excluding healthy regrowth, cleared reports, and false alarms), weighted by severity (low 0.5, medium 1, high 1.5) and verification (unverified 0.7, verified 1.0).',
        },
      ],
      limitsTitle: 'Methodological notes & limitations',
      limitsNotes: [
        'Factor weights (25% / 25% / 20% / 15% / 15%) are expert-set for screening and have not yet been empirically validated against field surveys.',
        'The NDVI trend factor is not seasonally adjusted, so the same-month baseline anomaly is included alongside it to reduce seasonal distortion.',
        'Zone coordinates represent approximate center points for demonstration and are not official reserve or administrative boundaries.',
      ],
      provenanceTitle: 'Data Provenance & Scientific Limitations',
      provenanceItems: [
        'Current NDVI, NDMI and red-edge time series are simulated demonstration data.',
        'Zone coordinates and development proximity scores are approximate and hand-assigned.',
        'Salinity measurements are not currently implemented.',
        'Community reports are supplementary observations, not confirmed evidence of ecological deterioration.',
        'The current screening score uses expert-set weights and has not been scientifically validated.',
        'No trained predictive model or historical back-testing has been implemented.',
      ],
      futureDevelopment:
        'Future development will integrate Sentinel-2 Surface Reflectance data through Google Earth Engine and Global Mangrove Watch mangrove extent data to support real satellite-based monitoring and historical analysis.',
      dataTitle: 'Data source disclosure',
      dataBody:
        'Demonstration data. Real pipeline: Sentinel-2 via Google Earth Engine.',
      serverStorageNote:
        'Reports are stored on the app server for this demonstration and may reset on redeploy.',
    },
    footerNote:
      'Mangrove Pulse · Al Dhafra · Screening index requiring field verification.',
  },
  ar: {
    appName: 'نبض القرم',
    regionTag: 'الظفرة، الإمارات',
    toggleLanguageLabel: 'English',
    demoPipelineLabel:
      'بيانات تجريبية. المسار الحقيقي: صور Sentinel-2 عبر Google Earth Engine.',
    demoDataDisclaimer:
      'بيانات تجريبية: قيم المؤشرات البيئية هي بيانات محاكاة وليست قياسات حية من الأقمار الصناعية.',
    experimentalScoreLabel: 'درجة الفرز البيئي التجريبية',
    experimentalScoreExplanation:
      'تعتمد هذه الدرجة على أوزان محددة بتقدير خبراء لعرض نموذج فرز المخاطر البيئية، ولم يتم التحقق منها علمياً ولا تمثل توقعاً مؤكداً لأي ضرر بيئي مستقبلي.',
    demoDataTag: 'بيانات تجريبية',
    provenanceSimulatedTag: 'محاكاة',
    monthsOfData: (count: number) => `${count} شهراً من البيانات`,
    sampleTag: 'عينة تجريبية',
    outsideMonitoredZones: 'خارج المناطق المرصودة',
    nav: {
      home: 'الرئيسية',
      priority: 'الأولويات',
      report: 'بلاغ',
      reports: 'البلاغات',
      tips: 'إرشادات',
      about: 'حول',
      staff: 'الموظفون',
      admin: 'الإدارة',
      logout: 'خروج',
    },
    home: {
      purpose:
        'افحص مؤشرات صحة القرم في مناطق الظفرة وأبلغ عن المخاطر الساحلية لدعم التحقق الميداني.',
      officialNotice:
        'مؤشر فرز أولي وأداة بلاغات مجتمعية — يدعم الرصد الرسمي ويحتاج دائماً إلى تحقق ميداني.',
      ctaReport: 'الإبلاغ عن مشكلة',
      ctaPriority: 'قائمة أولويات المناطق',
      prioritySubtitle: (count: number) =>
        `${count} مناطق في الظفرة مرتبة حسب درجة الخطورة`,
      ctaViewReports: 'البلاغات المحفوظة',
      ctaTips: 'إرشادات الزوار',
      ctaAbout: 'حول التطبيق والحدود',
      aboutSubtitle: 'المنهجية وأوزان التقييم وحدود الاستخدام.',
      reportsCountLabel: (count: number) =>
        count === 1 ? 'بلاغ واحد محفوظ' : `${count} بلاغات محفوظة`,
      photoAlt:
        'أشجار القرم الساحلية على المياه الهادئة في منطقة الظفرة بالإمارات',
    },
    reportForm: {
      title: 'الإبلاغ عن مشكلة في القرم',
      subtitle:
        'أضف صورة ونوع الملاحظة والموقع، وسيُحفظ البلاغ على الخادم المشترك ويُربط بأقرب منطقة ضمن 25 كم.',
      issueLabel: 'ماذا شاهدت؟',
      photoLabel: 'صورة التوثيق',
      photoHint: 'اضغط لالتقاط صورة أو رفعها',
      photoChange: 'تغيير الصورة',
      photoSelected: 'تم إرفاق الصورة',
      noteLabel: 'ملاحظة اختيارية',
      notePlaceholder:
        'أضف تفاصيل مثل مستوى المد أو معلم قريب أو حجم الضرر...',
      locationLabel: 'الموقع',
      useGpsButton: 'استخدام موقعي الحالي (GPS)',
      gpsLoading: 'جارٍ تحديد الموقع...',
      gpsCaptured: 'تم حفظ إحداثيات الموقع',
      gpsError: 'تعذر تحديد الموقع تلقائياً. يرجى كتابة اسم المنطقة أدناه.',
      manualLocationLabel: 'أو اكتب اسم الموقع / المعلم',
      manualLocationPlaceholder: 'مثال: محمية مروح، خور المرفأ، صير بني ياس',
      submitButton: 'تحليل وحفظ البلاغ',
      submittingButton: 'جارٍ تحليل الصورة...',
      errorMissingPhoto: 'يرجى إرفاق صورة قبل إرسال البلاغ.',
      errorMissingLocation: 'يرجى تحديد الموقع عبر GPS أو كتابة اسم المنطقة.',
      errorImageRead: 'تعذر قراءة الصورة، يرجى اختيار صورة أخرى.',
      errorImageTooLarge: 'يتجاوز حجم هذه الصورة الحد المسموح به (1.5 ميجابايت). يرجى اختيار صورة أصغر.',
    },
    issues: {
      litter: 'نفايات',
      oil_sheen: 'بقعة زيتية',
      damaged_trees: 'أشجار متضررة أو ميتة',
      vehicle_tracks: 'آثار مركبات',
      healthy_regrowth: 'نمو جديد سليم',
    },
    severity: {
      low: 'منخفضة',
      medium: 'متوسطة',
      high: 'عالية',
    },
    reportStatus: {
      open: 'مفتوح',
      responding: 'قيد الاستجابة',
      cleared: 'تمت المعالجة',
    },
    verification: {
      label: 'حالة التحقق',
      unverified: 'غير مؤكد',
      verified: 'مؤكد',
      false_alarm: 'بلاغ خاطئ',
    },
    result: {
      loadingTitle: 'جارٍ مراجعة البلاغ',
      loadingSubtitle:
        'يتم تقييم الصورة والتحقق من القرب من مناطق الظفرة المرصودة...',
      title: 'نتيجة التقييم',
      savedNotice: 'تم حفظ البلاغ وربطه بأقرب منطقة.',
      savedOutsideNotice:
        'تم حفظ البلاغ. الموقع خارج المناطق المرصودة لذا لا يؤثر على درجات المناطق.',
      fallbackNotice:
        'تعذر الاتصال بالتحليل الذكي، لذا تم استخدام دليل احتياطي (ليس تحققاً بالذكاء الاصطناعي) وحفظ البلاغ وربطه بالمنطقة.',
      fallbackOutsideNotice:
        'تعذر الاتصال بالتحليل الذكي، لذا تم استخدام دليل احتياطي (ليس تحققاً بالذكاء الاصطناعي) وحفظ البلاغ كموقع خارج المناطق المرصودة.',
      aiSourceBadge: 'تقييم بالذكاء الاصطناعي — غير مؤكّد ميدانياً',
      fallbackSourceBadge: 'دليل احتياطي — التحليل الذكي غير متاح',
      saveErrorTitle: 'تم تحليل الصورة، ولكن تعذر حفظ البلاغ على الخادم',
      saveRateLimitError:
        'تم إرسال عدد كبير من البلاغات من هذا الاتصال. يرجى الانتظار حتى 10 دقائق قبل الإرسال مجدداً.',
      saveTooLargeError:
        'حجم الصورة يتجاوز الحد الأقصى المسموح (1.5 ميجابايت). يرجى اختيار صورة أصغر.',
      saveGenericError:
        'تعذر حفظ البلاغ على الخادم حالياً. يرجى المحاولة مرة أخرى.',
      issueHeading: 'المشكلة المرصودة',
      severityHeading: 'درجة الخطورة',
      assessmentSourceHeading: 'مصدر التقييم',
      verificationHeading: 'حالة التحقق الميداني',
      summaryHeading: 'الملخص',
      actionHeading: 'الإجراء المقترح',
      locationHeading: 'الموقع',
      linkedZoneHeading: 'المنطقة المرتبطة',
      openMaps: 'فتح في خرائط جوجل',
      viewReportsBtn: 'عرض البلاغات المحفوظة',
      viewZoneBtn: 'عرض تفاصيل المنطقة',
      reportAnotherBtn: 'إرسال بلاغ جديد',
    },
    reportList: {
      title: 'البلاغات المحفوظة',
      subtitle: 'بلاغات مجتمعية مشتركة مع حالة المعالجة وربط المناطق والخرائط.',
      tabActive: 'النشطة',
      tabCleared: 'المعالجة',
      loadingReports: 'جارٍ تحميل البلاغات...',
      loadError: 'تعذر تحميل البلاغات من الخادم.',
      respondingPrefix: 'المستجيبون:',
      respondBtn: 'استجابة',
      respondingYouBtn: 'تستجيب أنت',
      clearBtn: 'إغلاق البلاغ',
      reopenBtn: 'إعادة فتح',
      clearedByPrefix: 'أُغلق بواسطة:',
      clearNotePrefix: 'ملاحظة المعالجة:',
      clearDialogTitle: 'إغلاق البلاغ',
      clearDialogSubtitle:
        'أدخل ملاحظة ميدانية توضح ما تم إنجازه أو التحقق منه قبل إغلاق هذا البلاغ.',
      clearDialogNoteLabel: 'ملاحظة المعالجة',
      clearDialogNotePlaceholder:
        'مثال: تمت إزالة المخلفات بالتنسيق مع الفريق المحلي والموقع سليم.',
      clearDialogErrorEmpty: 'يرجى كتابة ملاحظة المعالجة.',
      clearDialogConfirm: 'تأكيد الإغلاق',
      clearDialogCancel: 'إلغاء',
      actionError: 'تعذر تحديث البلاغ. يرجى المحاولة مجدداً.',
      emptyTitle: 'لا توجد بلاغات نشطة حالياً',
      emptySubtitle:
        'عند إرسال أي ملاحظة حول القرم ستظهر هنا وتُسهم في حساب درجة الخطورة للمنطقة الأقرب ضمن 25 كم.',
      emptyClearedTitle: 'لا توجد بلاغات معالجة بعد',
      emptyClearedSubtitle:
        'ستظهر هنا البلاغات التي أغلقها الموظفون مع ملاحظة المعالجة.',
      emptyCta: 'الإبلاغ عن مشكلة',
      openMaps: 'خرائط جوجل',
      aiTag: 'تقييم بالذكاء الاصطناعي',
      fallbackTag: 'دليل احتياطي (التحليل الذكي غير متاح)',
      privacyNotice:
        'حفاظاً على الخصوصية، تُخفي القائمة العامة الإحداثيات الدقيقة والصور المرفوعة وملاحظات الزوار وبيانات الموظفين. سجّل الدخول كموظف لعرض التفاصيل الكاملة.',
      photoStaffOnly: 'الصورة متاحة للموظفين فقط',
      gpsStaffOnly: 'الإحداثيات الدقيقة متاحة للموظفين فقط',
      noteStaffOnly: 'ملاحظة المُبلّغ متاحة للموظفين فقط',
      notePrefix: 'ملاحظة:',
      linkedZonePrefix: 'المنطقة:',
    },
    staffLogin: {
      title: 'تسجيل دخول الموظفين',
      subtitle:
        'سجّل الدخول بحساب موظف أو مدير للاستجابة للبلاغات وتحديث التحقق وإغلاق البلاغات.',
      disabledTitle: 'تسجيل دخول الموظفين معطّل حالياً',
      disabledBody:
        'المصادقة غير متاحة لأن متغيرات البيئة ADMIN_USERNAME و ADMIN_PASSWORD و TOKEN_SECRET غير مضبوطة على الخادم.',
      usernameLabel: 'اسم المستخدم',
      passwordLabel: 'كلمة المرور',
      submitButton: 'تسجيل الدخول',
      submittingButton: 'جارٍ تسجيل الدخول...',
      signedInTitle: 'مسجل الدخول حالياً',
      signedInRole: {
        staff: 'موظف',
        admin: 'مدير النظام',
      },
      goToReports: 'عرض البلاغات المحفوظة',
      goToAdmin: 'فتح لوحة الإدارة',
      errorInvalid: 'بيانات الدخول غير صحيحة.',
      errorMissingFields: 'يرجى إدخال اسم المستخدم وكلمة المرور.',
    },
    admin: {
      title: 'لوحة الإدارة',
      subtitle: 'إدارة حسابات الموظفين وبيانات العرض التجريبية على الخادم.',
      createTitle: 'إنشاء حساب موظف',
      usernameLabel: 'اسم المستخدم',
      usernamePlaceholder: 'مثال: ranger.ali',
      displayNameLabel: 'الاسم المعروض',
      displayNamePlaceholder: 'مثال: علي المنصوري',
      tempPasswordLabel: 'كلمة المرور المؤقتة',
      tempPasswordPlaceholder: '6 أحرف على الأقل',
      createButton: 'إنشاء حساب موظف',
      creatingButton: 'جارٍ الإنشاء...',
      createdNotice: 'تم إنشاء حساب الموظف.',
      staffListTitle: 'حسابات الموظفين',
      loadingStaff: 'جارٍ تحميل الحسابات...',
      statusActive: 'نشط',
      statusDisabled: 'معطّل',
      disableBtn: 'تعطيل',
      enableBtn: 'تفعيل',
      resetPasswordBtn: 'إعادة تعيين كلمة المرور',
      newPasswordLabel: 'كلمة المرور الجديدة',
      savePasswordBtn: 'حفظ كلمة المرور',
      cancelBtn: 'إلغاء',
      passwordUpdatedNotice: 'تم تحديث كلمة المرور.',
      demoTitle: 'الوضع التجريبي للإدارة',
      demoSubtitle:
        'المؤشرات البيئية المحاكاة وبلاغات العينة مقصورة على حسابات المدير فقط.',
      demoToggleLabel: 'البيانات التجريبية',
      demoStateOn: 'مفعّل',
      demoStateOff: 'متوقف',
      demoModeOnHint:
        'البيانات التجريبية مفعّلة. تظهر المناطق المحاكاة وقائمة الأولويات وبلاغات العينة في جلسة المدير هذه.',
      demoModeOffHint:
        'البيانات التجريبية متوقفة. يتم إخفاء المناطق المحاكاة وقائمة الأولويات وبلاغات العينة دون حذف أي بيانات محفوظة.',
      demoToggleError: 'تعذر تحديث إعداد البيانات التجريبية. يرجى المحاولة مجدداً.',
      demoZonesTitle: 'مؤشرات المناطق المحاكاة (6 مناطق)',
      demoZonesSubtitle:
        'جميع سلاسل NDVI و NDMI و Red-Edge ودرجات الفرز أدناه هي بيانات عرض تجريبية محاكاة.',
      openPriorityListBtn: 'فتح قائمة أولويات المناطق التجريبية',
      loadingDemoZones: 'جارٍ تحميل المناطق المحاكاة...',
      loadSamplesBtn: 'تحميل بلاغات تجريبية',
      clearSamplesBtn: 'مسح العينات',
      samplesLoadedNotice: 'تم تحميل 5 بلاغات تجريبية على الخادم.',
      samplesClearedNotice: 'تم مسح البلاغات التجريبية من الخادم.',
      sampleCountLabel: (count: number) =>
        count === 1
          ? 'بلاغ عينة واحد على الخادم'
          : `${count} بلاغات عينة على الخادم`,
    },
    priority: {
      title: 'قائمة أولويات المناطق',
      subtitle:
        'ست مناطق قرم في الظفرة مرتبة حسب درجة الفرز البيئي التجريبية (\u2066\u200E0\u2060–\u2060100\u200E\u2069).',
      visitThisWeekTitle: 'مواقع للزيارة هذا الأسبوع',
      visitThisWeekSubtitle:
        'أعلى 3 مناطق أولوية حسب درجة الفرز التجريبية مع العامل الأكبر تأثيراً في كل منطقة.',
      topFactorPrefix: 'العامل الأبرز:',
      factorShort: {
        ndviTrend: 'تراجع اتجاه NDVI',
        sameMonthAnomaly: 'فارق نفس الشهر',
        moistureRedEdge: 'انخفاض الرطوبة و Red-Edge',
        developmentProximity: 'القرب من التطوير الساحلي',
        communityReports: 'بلاغات المجتمع الحديثة',
      },
      scoreLabel: 'درجة الفرز البيئي التجريبية',
      latestNdvi: 'أحدث NDVI',
      reports90d: (count: number) =>
        count === 1 ? 'بلاغ واحد (90 يوماً)' : `${count} بلاغات (90 يوماً)`,
      inspectZone: 'عرض التفاصيل',
    },
    zoneDetail: {
      backToPriority: 'كل المناطق',
      riskScoreLabel: 'درجة الفرز البيئي التجريبية',
      trendTitle: 'المؤشرات الشهرية للغطاء النباتي والرطوبة',
      trendSubtitle: 'السلسلة الشهرية لمؤشرات NDVI و NDMI و Red-Edge',
      breakdownTitle: 'تفصيل عوامل الدرجة',
      factors: {
        ndviTrend: 'اتجاه NDVI (25%)',
        sameMonthAnomaly: 'الفارق عن خط أساس نفس الشهر (25%)',
        moistureRedEdge: 'انخفاض NDMI و Red-Edge (20%)',
        developmentProximity: 'القرب من التطوير الساحلي (15%)',
        communityReports: 'بلاغات المجتمع خلال 90 يوماً (15%)',
      },
      suggestedActionsTitle: 'الخطوات المقترحة التالية',
      suggestedActionsSubtitle:
        'إرشادات ميدانية مبنية على أعلى عاملين تأثيراً في درجة الخطورة.',
      suggestedActions: {
        ndviTrend:
          'راجع صور الغطاء النباتي الحديثة وافحص أطراف الشاطئ التي تُظهر تراجعاً مستمراً.',
        sameMonthAnomaly:
          'قارن كثافة الغطاء النباتي بخط أساس العام السابق وتحقق من علامات إجهاد الأشجار الموضعي.',
        moistureRedEdge:
          'افحص قنوات التدفق المدي ومنافذ المياه وقراءات الملوحة لرصد الإجهاد المائي.',
        developmentProximity:
          'تفقّد الأعمال الساحلية القريبة وحدود التجريف ومسارات المركبات لرصد التعديات أو الجريان السطحي.',
        communityReports:
          'جدول زيارة تحقق ميدانية خلال 7 أيام لمعاينة الملاحظات المبلّغ عنها في الموقع.',
      },
      explanationTitle: 'ملخص الأرقام',
      explanationLoading: 'جارٍ تلخيص أرقام المنطقة...',
      explanationFallbackNote: 'يتم عرض الملخص الرقمي المباشر.',
      retryExplanation: 'تحديث الملخص الذكي',
      linkedReportsTitle: 'البلاغات المجتمعية المرتبطة',
      noLinkedReports: 'لا توجد بلاغات مجتمعية مرتبطة بهذه المنطقة بعد.',
      reportHereCta: 'الإبلاغ عن مشكلة في هذه المنطقة',
      latestMetricsLabel: 'أحدث قراءة',
    },
    tips: {
      title: 'إرشادات الزوار',
      subtitle: 'خمس قواعد بسيطة لحماية أشجار القرم في الظفرة.',
      items: [
        {
          title: 'التزم بالممرات والمجاري المائية المحددة',
          body: 'تتضرر الجذور التنفسية والشتلات الصغيرة بسهولة عند الدوس على الطين الساحلي.',
        },
        {
          title: 'امنع دخول المركبات إلى المسطحات المدية',
          body: 'لا تقُد سيارات الدفع الرباعي أو تنزل القوارب الآلية فوق الضفاف الطينية ومناطق القرم.',
        },
        {
          title: 'أعد جميع المخلفات معك',
          body: 'تتشابك الأكياس البلاستيكية وخيوط الصيد مع الجذور وتؤذي الكائنات البحرية.',
        },
        {
          title: 'اترك مسافة آمنة للحياة الفطرية',
          body: 'راقب الطيور الساحلية والسرطانات والسلاحف عن بُعد دون ملاحقتها أو إطعامها.',
        },
        {
          title: 'أبلغ عن المخاطر مبكراً',
          body: 'شارك الصور والمواقع عند ملاحظة بقع زيتية أو تلف الأشجار لتتمكن الفرق المختصة من التدخل.',
        },
      ],
    },
    about: {
      title: 'حول التطبيق والحدود',
      subtitle:
        'كيف يدمج تطبيق نبض القرم مؤشرات الأقمار الصناعية التجريبية مع بلاغات الزوار.',
      screeningTitle: 'مؤشر فرز أولي — يحتاج إلى تحقق ميداني',
      screeningBody:
        'تطبيق نبض القرم هو مؤشر فرز أولي وأداة رصد مجتمعي. ارتفاع الدرجة يحدد المواقع ذات الأولوية للفحص الميداني ولا يعني تأكيد الضرر البيئي. كل تنبيه يحتاج إلى معاينة ميدانية قبل اتخاذ أي إجراء، ولا يحل التطبيق محل الرصد البيئي الرسمي.',
      tiersTitle: 'عتبات مستويات الخطورة',
      tiers: [
        {
          tier: 'low',
          range: 'أقل من 30 (\u2066\u200E0\u2060–\u206029\u200E\u2069)',
          description: 'رصد اعتيادي؛ المؤشرات قريبة من خط الأساس.',
        },
        {
          tier: 'medium',
          range: '\u2066\u200E30\u2060–\u206059\u200E\u2069',
          description: 'إشارة متوسطة؛ يُنصح بمراجعة الصور الحديثة وجدولة معاينة.',
        },
        {
          tier: 'high',
          range: '60 فأعلى (\u2066\u200E60\u2060–\u2060100\u200E\u2069)',
          description: 'أولوية فرز مرتفعة؛ يُوصى بالتحقق الميداني.',
        },
      ],
      weightsTitle: 'طريقة حساب درجة الخطورة (\u2066\u200E0\u2060–\u2060100\u200E\u2069)',
      weightsList: [
        {
          weight: '25%',
          label: 'اتجاه مؤشر NDVI',
          detail:
            'يقارن متوسط آخر 3 أشهر بمتوسط الأشهر السابقة لرصد التراجع المستمر في الغطاء النباتي.',
        },
        {
          weight: '25%',
          label: 'الفارق عن خط أساس نفس الشهر',
          detail:
            'يقارن أحدث شهر بنفس الشهر من العام السابق لتحييد التغيرات الموسمية.',
        },
        {
          weight: '20%',
          label: 'انخفاض NDMI و Red-Edge',
          detail:
            'يتابع تراجع رطوبة الغطاء النباتي (NDMI) ومؤشر الكلوروفيل (Red-Edge).',
        },
        {
          weight: '15%',
          label: 'القرب من التطوير الساحلي',
          detail:
            'يعكس القرب من أعمال البناء أو التجريف أو طرق الوصول الساحلية.',
        },
        {
          weight: '15%',
          label: 'بلاغات المجتمع (آخر 90 يوماً)',
          detail:
            'يحسب بلاغات المخاطر النشطة ضمن 25 كم (باستثناء النمو السليم والبلاغات المعالجة والخاطئة) بترجيح الخطورة (منخفضة 0.5، متوسطة 1، عالية 1.5) والتحقق (غير مؤكد 0.7، مؤكد 1.0).',
        },
      ],
      limitsTitle: 'ملاحظات منهجية وحدود الاستخدام',
      limitsNotes: [
        'أوزان العوامل (\u2066\u200E25% / 25% / 20% / 15% / 15%\u200E\u2069) محددة بتقدير خبراء لأغراض الفرز الأولي ولم يتم التحقق الميداني منها إحصائياً بعد.',
        'اتجاه مؤشر NDVI غير معدّل موسمياً، ولذلك يُستخدم مؤشر فارق نفس الشهر بجانبه لتقليل أثر التغيرات الموسمية.',
        'إحداثيات المناطق تقريبية لأغراض العرض التجريبي ولا تمثل حدوداً رسمية للمحميات أو المناطق الإدارية.',
      ],
      provenanceTitle: 'مصدر البيانات والقيود العلمية',
      provenanceItems: [
        'السلاسل الزمنية الحالية لمؤشرات NDVI و NDMI و Red-Edge هي بيانات عرض تجريبية محاكاة.',
        'إحداثيات المناطق ودرجات القرب من التطوير الساحلي تقريبية ومُعيّنة يدوياً.',
        'قياسات الملوحة غير مُنفّذة حالياً.',
        'البلاغات المجتمعية هي ملاحظات تكميلية وليست دليلاً مؤكداً على تدهور بيئي.',
        'تستخدم درجة الفرز الحالية أوزاناً محددة بتقدير خبراء ولم يتم التحقق منها علمياً.',
        'لم يتم تنفيذ أي نموذج تنبؤي مُدرَّب أو اختبار رجعي تاريخي.',
      ],
      futureDevelopment:
        'سيعمل التطوير المستقبلي على دمج بيانات الانعكاس السطحي من Sentinel-2 عبر Google Earth Engine وبيانات امتداد غابات القرم من Global Mangrove Watch لدعم الرصد الحقيقي عبر الأقمار الصناعية والتحليل التاريخي.',
      dataTitle: 'بيان مصدر البيانات',
      dataBody:
        'بيانات تجريبية. المسار الحقيقي: صور Sentinel-2 عبر Google Earth Engine.',
      serverStorageNote:
        'تُحفظ البلاغات على خادم التطبيق لهذا العرض التوضيحي وقد يُعاد ضبطها عند إعادة النشر.',
    },
    footerNote:
      'نبض القرم · الظفرة · مؤشر فرز أولي يحتاج إلى تحقق ميداني.',
  },
};
