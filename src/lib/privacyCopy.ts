import type { Language } from '../types/report.ts';

export interface PrivacyCopy {
  navLabel: string;
  footerLink: string;
  responsibleAi: {
    title: string;
    points: string[];
    shortNotice: string;
  };
  submissionNotice: {
    title: string;
    bullets: string[];
    gpsOptionalNote: string;
    clearGpsBtn: string;
    readPolicyLink: string;
    checkboxLabel: string;
    errorMissingConsent: string;
    reportIdLabel: string;
    reportIdHint: string;
  };
  policy: {
    title: string;
    subtitle: string;
    versionLabel: string;
    backBtn: string;
    legalReferenceTitle: string;
    legalReferenceBody: string;
    legalLaws: string[];
    notCertifiedNotice: string;
    sections: {
      collectedTitle: string;
      collectedIntro: string;
      collectedItems: Array<{ category: string; purpose: string; stored: string }>;
      notCollectedNote: string;
      aiTitle: string;
      aiIntro: string;
      aiItems: string[];
      hostingTitle: string;
      hostingBody: string;
      crossBorderNote: string;
      accessTitle: string;
      accessItems: Array<{ role: string; access: string }>;
      storageTitle: string;
      storageItems: string[];
      childTitle: string;
      childBody: string[];
      rightsTitle: string;
      rightsIntro: string;
      rightsItems: string[];
      rightsManualNote: string;
      contactTitle: string;
      contactIntro: string;
      contactUnconfigured: string;
    };
  };
  adminPrivacy: {
    title: string;
    subtitle: string;
    searchLabel: string;
    searchPlaceholder: string;
    emptyState: string;
    manualHandlingNote: string;
    reportIdPrefix: string;
    editBtn: string;
    noteLabel: string;
    locationLabel: string;
    coordsPresent: string;
    coordsCleared: string;
    clearCoordsCheckbox: string;
    saveChangesBtn: string;
    savingBtn: string;
    savedNotice: string;
    deleteBtn: string;
    confirmDeletePrompt: string;
    confirmDeleteBtn: string;
    cancelBtn: string;
    deletedNotice: string;
    actionError: string;
  };
  aboutPrivacyLinkTitle: string;
  aboutPrivacyLinkBody: string;
  aboutPrivacyLinkBtn: string;
}

export const PRIVACY_COPY: Record<Language, PrivacyCopy> = {
  en: {
    navLabel: 'Privacy Policy',
    footerLink: 'Privacy Policy',
    responsibleAi: {
      title: 'Responsible AI & Prototype Disclaimer',
      points: [
        'AI assessments are preliminary and may be inaccurate or incomplete.',
        'Environmental risk scores are experimental screening indicators, not confirmed evidence of environmental damage.',
        'Results require human review and, where appropriate, field verification by authorised teams.',
        'Mangrove Pulse is a conservation-support prototype. It is not an official government service, emergency service, or replacement for official environmental reporting channels.',
        'This prototype has not been independently certified for legal compliance.',
      ],
      shortNotice:
        'Preliminary AI-assisted screening only — results may be inaccurate and require human/field verification. Not an official government or emergency service.',
    },
    submissionNotice: {
      title: 'Before you submit — Privacy & AI notice',
      bullets: [
        'Your uploaded photo and selected issue category may be processed by Google Gemini AI to generate a preliminary assessment. Private notes and GPS coordinates are not sent to AI.',
        'Authorised staff and administrators can review submitted reports, including photos, private notes, and precise locations.',
        'Public views hide photos, private notes, and precise coordinates, showing only approximate/generalised area labels.',
        'Do not upload identifiable faces, vehicle license plates, personal documents, or unrelated private information.',
        'Submissions containing personal data of children under 13 are not permitted. This prototype does not provide verifiable age verification or caregiver consent.',
      ],
      gpsOptionalNote:
        'GPS location is optional and requested only if you click the button above. You may type a general area name instead.',
      clearGpsBtn: 'Clear GPS',
      readPolicyLink: 'Read the full Privacy Policy',
      checkboxLabel:
        'I have read the Privacy Policy and notice above, I understand my photo and issue category may be processed by AI and reviewed by authorised staff, and I confirm I am not submitting personal data of a child under 13.',
      errorMissingConsent:
        'Please tick the privacy acknowledgement box before submitting your report.',
      reportIdLabel: 'Report Reference ID',
      reportIdHint:
        'Keep this reference ID if you later ask the project team to review, correct, or delete this report.',
    },
    policy: {
      title: 'Privacy Policy & Data Protection Notice',
      subtitle:
        'How Mangrove Pulse collects, processes, restricts, and stores data in its current prototype implementation.',
      versionLabel: 'Notice version',
      backBtn: 'Back',
      legalReferenceTitle: 'Prototype Status & UAE Legislation Reference',
      legalReferenceBody:
        'Designed with privacy and responsible-data-handling principles in mind, with reference to applicable UAE legislation:',
      legalLaws: [
        'Federal Decree-Law No. 45 of 2021 on the Protection of Personal Data (PDPL).',
        'Federal Decree by Law No. 26 of 2025 Regarding Child Digital Safety.',
      ],
      notCertifiedNotice:
        'This prototype has not been independently audited or certified for legal compliance. Formal legal review, retention policies, and deployment controls are required before public launch.',
      sections: {
        collectedTitle: '1. Information We Collect & Why',
        collectedIntro:
          'We aim to minimise personal data collected during coastal observation reporting:',
        collectedItems: [
          {
            category: 'Issue category',
            purpose: 'Classifies the reported mangrove condition for triage and AI assessment.',
            stored: 'Stored on the server with the report.',
          },
          {
            category: 'Uploaded photo',
            purpose: 'Visual evidence for preliminary AI screening and authorised staff review.',
            stored:
              'Compressed client-side, then decoded and re-encoded server-side with EXIF/GPS/XMP/IPTC/ICC metadata stripped. Stored on the server; redacted from public API responses.',
          },
          {
            category: 'Manual location label (optional)',
            purpose: 'Provides an area landmark when GPS is not shared.',
            stored: 'Stored on the server. Public responses redact sensitive details (addresses, coordinates, plates, phones) or show the matched zone name.',
          },
          {
            category: 'GPS coordinates (optional)',
            purpose: 'Links the observation to the nearest monitored zone within 25 km and supports field teams.',
            stored: 'Only collected if you click "Use my current location (GPS)". Stored rounded to 6 decimals; restricted to authorised staff and redacted from public views.',
          },
          {
            category: 'Private visitor note (optional)',
            purpose: 'Gives authorised staff context such as tide level or hazards.',
            stored: 'Stored on the server (max 600 characters). Restricted to authorised staff, redacted from public views, and never sent to Gemini AI.',
          },
          {
            category: 'Timestamp, Report ID & consent metadata',
            purpose: 'Tracks report ordering, supports privacy requests, and records notice acknowledgement.',
            stored: 'Stored on the server (`id`, `createdAt`, `privacyConsentAt`, `privacyNoticeVersion`).',
          },
          {
            category: 'Language preference & staff session tokens',
            purpose: 'Remembers EN/AR selection and maintains staff/admin sign-in.',
            stored: 'In your browser: `localStorage` stores only language preference; `sessionStorage` stores only the staff/admin Bearer token (cleared on logout).',
          },
          {
            category: 'Staff / Admin account data',
            purpose: 'Authenticates authorised team members.',
            stored: 'Username, display name, role, active status, creation date, and scrypt-hashed password with salt.',
          },
        ],
        notCollectedNote:
          'Public report submissions do not ask for names, email addresses, phone numbers, Emirates ID, or user accounts. Caller IP addresses are held briefly in memory for rate limiting only and are not saved inside report records.',
        aiTitle: '2. AI Processing (Google Gemini)',
        aiIntro:
          'When `GEMINI_API_KEY` is configured on the server, Mangrove Pulse calls the Google Gemini API (`@google/genai` Interactions API) with the following data minimisation safeguards:',
        aiItems: [
          'Report analysis (`POST /api/analyze-report`) sends only the EXIF-stripped normalized image, the selected issue category, and the target language (`en` or `ar`).',
          'Private visitor notes, manual location labels, GPS coordinates, names, emails, and phone numbers are never sent to Gemini.',
          'Requests pass `store: false` to the Interactions API; however, we cannot independently verify provider-side processing internals or retention policies.',
          'AI outputs are screened against Unicode/Arabic and English patterns for coordinates, phone numbers, URLs, emails, addresses, and UAE-style vehicle plates before signing and publishing.',
          'Admin-only Demo Mode zone explanations (`POST /api/explain-zone`) send only the zone name, language, and numeric demonstration metrics.',
          'If AI is unavailable, times out, or fails safety screening, a static labeled fallback guide is returned instead.',
        ],
        hostingTitle: '3. External Services & Cross-Border Processing',
        hostingBody:
          'Submitted report data is processed by the hosting provider running this application server and, when AI analysis is enabled, the image and issue category are sent to Google Gemini.',
        crossBorderNote:
          'Processing or storage may take place outside the United Arab Emirates (for example, the development preview environment runs on `europe-west2.run.app`). Neither UAE data residency nor Google Gemini’s exact processing region or provider data-use guarantees can be verified from this application codebase.',
        accessTitle: '4. Who Can Access Data',
        accessItems: [
          {
            role: 'Public visitors (signed out)',
            access:
              'Can view only issue category, timestamp, linked zone, status, responder count, verification status, screened assessment, and approximate/generalised area label. Cannot access photos, private notes, exact GPS coordinates, or staff names.',
          },
          {
            role: 'Authorised staff',
            access:
              'Can view full report details including normalized photos, exact GPS coordinates, private notes, and respond/verify/clear actions.',
          },
          {
            role: 'Administrators',
            access:
              'Same report access as staff, plus staff account management, Demo Data controls, and manual report privacy correction/redaction and permanent deletion tools.',
          },
        ],
        storageTitle: '5. Storage, Security Safeguards & Retention Limitations',
        storageItems: [
          'Implemented safeguards: server-side `sharp` image decoding with pixel/dimension limits and EXIF/GPS stripping; scrypt password hashing; domain-separated HMAC-signed tokens (12-hour max expiry) with server-side logout revocation and account-version invalidation; configurable `TRUST_PROXY` and bounded in-memory IP rate limiting; role-based access control on staff/admin routes; public API redaction.',
          'Current storage backend limitation: data is stored in local JSON files (`reports.json`, `users.json`, `demo-sessions.json`, `revoked-sessions.json`) with `0o600` file permissions and atomic writes. It is not durable across multi-instance deployments or ephemeral container restarts.',
          'Encryption at rest: application-level encryption at rest is NOT currently implemented.',
          'Retention limitation: there is NO automatic expiry or deletion schedule for saved reports. Reports remain stored until manually deleted by an administrator or reset by hosting redeployment. Only expired session-revocation and Demo Mode session records are pruned automatically. A formal retention period must be defined and implemented before public deployment.',
        ],
        childTitle: '6. Child Privacy (UAE Federal Decree by Law No. 26 of 2025)',
        childBody: [
          'We reference Federal Decree by Law No. 26 of 2025 Regarding Child Digital Safety and do not intentionally collect unnecessary personal information from children.',
          'Personal-data submissions by children under 13 are not permitted until an appropriate, verifiable caregiver-consent and withdrawal workflow is implemented.',
          'Important limitation: a simple self-declaration checkbox on the report form is NOT verifiable age verification or verifiable parental/caregiver consent. Formal age-assurance safeguards must be reviewed and implemented before public deployment.',
        ],
        rightsTitle: '7. Data Rights & Privacy Requests',
        rightsIntro:
          'You may contact the project team to request:',
        rightsItems: [
          'Access to information held about a report you submitted.',
          'Correction or redaction of a manual location label, GPS coordinates, or private note.',
          'Permanent deletion of a submitted report (including its stored photo, note, and coordinates).',
          'Restriction of processing or withdrawal of consent for future processing.',
        ],
        rightsManualNote:
          'Requests are not automated self-service. Please include your Report Reference ID (shown after submission) so an authorised administrator can locate the record and fulfill the request manually through the Admin dashboard. Privacy-request communications are not published in public views.',
        contactTitle: '8. Privacy Contact',
        contactIntro:
          'For privacy questions or data-rights requests relating to this instance, contact:',
        contactUnconfigured:
          'No privacy contact email is currently configured on this instance. Before public deployment, the operator must set the PRIVACY_CONTACT_EMAIL environment variable so visitors have a verified contact channel.',
      },
    },
    adminPrivacy: {
      title: 'Report Data Rights & Deletion',
      subtitle:
        'Manually locate reports by Reference ID, zone, or text to fulfill access, correction, redaction, or deletion requests.',
      searchLabel: 'Find report',
      searchPlaceholder: 'Search by report ID, zone, location, or note...',
      emptyState: 'No reports match your search.',
      manualHandlingNote:
        'Privacy requests are handled manually by administrators. Permanent deletion removes the report record, stored photo, private note, and GPS coordinates from server storage.',
      reportIdPrefix: 'ID',
      editBtn: 'Edit / Redact',
      noteLabel: 'Private note',
      locationLabel: 'Location label',
      coordsPresent: 'Exact GPS stored',
      coordsCleared: 'No GPS coordinates stored',
      clearCoordsCheckbox: 'Remove exact GPS coordinates from this report',
      saveChangesBtn: 'Save redaction / correction',
      savingBtn: 'Saving...',
      savedNotice: 'Report updated.',
      deleteBtn: 'Delete permanently',
      confirmDeletePrompt: 'Permanently delete this report and its photo?',
      confirmDeleteBtn: 'Confirm delete',
      cancelBtn: 'Cancel',
      deletedNotice: 'Report permanently deleted.',
      actionError: 'Could not update or delete the report. Please try again.',
    },
    aboutPrivacyLinkTitle: 'Privacy & Data Protection',
    aboutPrivacyLinkBody:
      'Review what information is collected, what is sent to Gemini AI, storage and retention limitations, child-safety notes, and how privacy requests are handled.',
    aboutPrivacyLinkBtn: 'Open Privacy Policy',
  },
  ar: {
    navLabel: 'سياسة الخصوصية',
    footerLink: 'سياسة الخصوصية',
    responsibleAi: {
      title: 'الذكاء الاصطناعي المسؤول وإخلاء مسؤولية النموذج الأولي',
      points: [
        'تقييمات الذكاء الاصطناعي أولية وقد تكون غير دقيقة أو غير مكتملة.',
        'درجات المخاطر البيئية هي مؤشرات فرز تجريبية وليست دليلاً مؤكداً على وقوع ضرر بيئي.',
        'تتطلب النتائج مراجعة بشرية، وتحققاً ميدانياً من فرق مختصة عند الحاجة.',
        '«نبض القرم» نموذج أولي داعم لجهود الحفاظ على البيئة، وليس خدمة حكومية رسمية أو خدمة طوارئ أو بديلاً عن قنوات الإبلاغ البيئي الرسمية.',
        'لم يتم اعتماد هذا النموذج الأولي بشكل مستقل للامتثال القانوني.',
      ],
      shortNotice:
        'فرز أولي بمساعدة الذكاء الاصطناعي فقط — قد تكون النتائج غير دقيقة وتتطلب مراجعة بشرية وتحققاً ميدانياً. ليس خدمة حكومية رسمية أو خدمة طوارئ.',
    },
    submissionNotice: {
      title: 'قبل الإرسال — إشعار الخصوصية والذكاء الاصطناعي',
      bullets: [
        'قد تتم معالجة الصورة المرفوعة وفئة البلاغ المختارة بواسطة خدمة Google Gemini لإعداد تقييم أولي. لا تُرسل الملاحظات الخاصة أو إحداثيات GPS إلى الذكاء الاصطناعي.',
        'يمكن للموظفين المصرح لهم والمسؤولين مراجعة البلاغات المرسلة، بما في ذلك الصور والملاحظات الخاصة والمواقع الدقيقة.',
        'تُخفي الواجهة العامة الصور والملاحظات الخاصة والإحداثيات الدقيقة، وتعرض فقط تسمية منطقة تقريبية أو عامة.',
        'يرجى عدم رفع صور تتضمن وجوهاً يمكن التعرف عليها أو لوحات مركبات أو وثائق شخصية أو معلومات خاصة غير ذات صلة.',
        'لا يُسمح بإرسال بيانات شخصية تخص أطفالاً دون سن 13 عاماً. لا يوفر هذا النموذج الأولي تحققاً قابلاً للإثبات من العمر أو موافقة ولي الأمر.',
      ],
      gpsOptionalNote:
        'موقع GPS اختياري ولا يُطلب إلا عند الضغط على الزر أعلاه. يمكنك كتابة اسم منطقة عام بدلاً من ذلك.',
      clearGpsBtn: 'مسح GPS',
      readPolicyLink: 'اقرأ سياسة الخصوصية الكاملة',
      checkboxLabel:
        'لقد قرأت سياسة الخصوصية والإشعار أعلاه، وأفهم أن صورتي وفئة البلاغ قد تتم معالجتهما بالذكاء الاصطناعي ومراجعتهما من موظفين مصرح لهم، وأؤكد أنني لا أرسل بيانات شخصية لطفل دون سن 13 عاماً.',
      errorMissingConsent:
        'يرجى تأشير مربع الإقرار بإشعار الخصوصية قبل إرسال البلاغ.',
      reportIdLabel: 'الرقم المرجعي للبلاغ',
      reportIdHint:
        'احتفظ بهذا الرقم المرجعي إذا رغبت لاحقاً في طلب مراجعة البلاغ أو تصحيحه أو حذفه.',
    },
    policy: {
      title: 'سياسة الخصوصية وإشعار حماية البيانات',
      subtitle:
        'كيفية جمع البيانات ومعالجتها وتقييد الوصول إليها وتخزينها في التنفيذ الحالي للنموذج الأولي لنبض القرم.',
      versionLabel: 'إصدار الإشعار',
      backBtn: 'رجوع',
      legalReferenceTitle: 'حالة النموذج الأولي والمرجعية التشريعية في الإمارات',
      legalReferenceBody:
        'صُمم التطبيق بمراعاة مبادئ الخصوصية والتعامل المسؤول مع البيانات، مع الاسترشاد بالتشريعات المعمول بها في دولة الإمارات العربية المتحدة:',
      legalLaws: [
        'المرسوم بقانون اتحادي رقم 45 لسنة 2021 بشأن حماية البيانات الشخصية.',
        'المرسوم بقانون اتحادي رقم 26 لسنة 2025 بشأن السلامة الرقمية للطفل.',
      ],
      notCertifiedNotice:
        'لم يتم تدقيق هذا النموذج الأولي أو اعتماده بشكل مستقل للامتثال القانوني. يلزم إجراء مراجعة قانونية رسمية ووضع سياسات احتفاظ وضوابط تشغيل قبل الإطلاق العام.',
      sections: {
        collectedTitle: '1. المعلومات التي نجمعها وأسباب جمعها',
        collectedIntro:
          'نهدف إلى تقليل البيانات الشخصية المجمعة أثناء الإبلاغ عن الملاحظات الساحلية:',
        collectedItems: [
          {
            category: 'فئة البلاغ',
            purpose: 'لتصنيف حالة أشجار القرم المبلّغ عنها لأغراض الفرز والتقييم الأولي بالذكاء الاصطناعي.',
            stored: 'تُحفظ على الخادم مع البلاغ.',
          },
          {
            category: 'الصورة المرفوعة',
            purpose: 'كدليل بصري للفرز الأولي بالذكاء الاصطناعي ومراجعة الموظفين المصرح لهم.',
            stored:
              'تُضغط على جهاز المستخدم، ثم تُفك وتُعاد ترميزها على الخادم مع إزالة بيانات EXIF وGPS وXMP وIPTC وICC. تُحفظ على الخادم وتُحجب عن استجابات الواجهة العامة.',
          },
          {
            category: 'اسم الموقع اليدوي (اختياري)',
            purpose: 'لتوفير معلم أو اسم منطقة عند عدم مشاركة GPS.',
            stored: 'يُحفظ على الخادم. تقوم الواجهة العامة بحجب التفاصيل الحساسة (العناوين والإحداثيات واللوحات وأرقام الهاتف) أو عرض اسم المنطقة المرتبطة.',
          },
          {
            category: 'إحداثيات GPS (اختياري)',
            purpose: 'لربط الملاحظة بأقرب منطقة مرصودة ضمن 25 كم ومساعدة الفرق الميدانية.',
            stored: 'تُجمع فقط عند الضغط على زر "استخدام موقعي الحالي (GPS)". تُحفظ مقربة إلى 6 خانات عشرية وتقتصر على الموظفين المصرح لهم وتُحجب عن الجمهور.',
          },
          {
            category: 'ملاحظة الزائر الخاصة (اختياري)',
            purpose: 'لتقديم سياق إضافي للموظفين المصرح لهم مثل حالة المد أو المخاطر.',
            stored: 'تُحفظ على الخادم (بحد أقصى 600 حرف). تقتصر على الموظفين المصرح لهم، وتُحجب عن الجمهور، ولا تُرسل مطلقاً إلى Gemini.',
          },
          {
            category: 'الطابع الزمني ورقم البلاغ وبيانات الإقرار',
            purpose: 'لترتيب البلاغات ودعم طلبات الخصوصية وتوثيق الإقرار بالإشعار.',
            stored: 'تُحفظ على الخادم (`id` و`createdAt` و`privacyConsentAt` و`privacyNoticeVersion`).',
          },
          {
            category: 'تفضيل اللغة ورمز جلسة الموظفين',
            purpose: 'لتذكر اختيار اللغة الإنجليزية أو العربية والحفاظ على تسجيل دخول الموظفين.',
            stored: 'في المتصفح: يحفظ `localStorage` تفضيل اللغة فقط، ويحفظ `sessionStorage` رمز جلسة الموظفين/المسؤول فقط (ويُمسح عند تسجيل الخروج).',
          },
          {
            category: 'بيانات حسابات الموظفين والمسؤولين',
            purpose: 'للتحقق من هوية أعضاء الفريق المصرح لهم.',
            stored: 'اسم المستخدم، الاسم المعروض، الدور، حالة التفعيل، تاريخ الإنشاء، وكلمة مرور مجزأة باستخدام `scrypt` مع `salt`.',
          },
        ],
        notCollectedNote:
          'لا تطلب البلاغات العامة أسماء أو عناوين بريد إلكتروني أو أرقام هواتف أو بطاقة هوية أو حسابات مستخدمين. تُحتفظ عناوين IP مؤقتاً في الذاكرة لتحديد معدل الطلبات فقط ولا تُحفظ داخل سجلات البلاغات.',
        aiTitle: '2. المعالجة بالذكاء الاصطناعي (Google Gemini)',
        aiIntro:
          'عند تهيئة `GEMINI_API_KEY` على الخادم، يستدعي نبض القرم واجهة Google Gemini (`@google/genai` Interactions API) مع ضوابط تقليل البيانات التالية:',
        aiItems: [
          'يرسل تحليل البلاغ (`POST /api/analyze-report`) فقط الصورة المعاد ترميزها منزوعة البيانات الوصفية، وفئة البلاغ المختارة، ولغة الإجابة (`en` أو `ar`).',
          'لا تُرسل الملاحظات الخاصة أو تسميات الموقع اليدوية أو إحداثيات GPS أو الأسماء أو البريد الإلكتروني أو أرقام الهواتف إلى Gemini.',
          'تُرسل الطلبات مع الخيار `store: false`، ولكن لا يمكننا التحقق بشكل مستقل من آليات المعالجة الداخلية أو سياسات الاحتفاظ لدى مزود الخدمة.',
          'تُفحص مخرجات الذكاء الاصطناعي باستخدام أنماط إنجليزية وعربية موحّدة لرصد الإحداثيات أو الهواتف أو الروابط أو البريد الإلكتروني أو العناوين أو لوحات المركبات قبل توقيعها ونشرها.',
          'في وضع البيانات التجريبية الخاص بالمسؤول فقط (`POST /api/explain-zone`)، يُرسل فقط اسم المنطقة واللغة والمؤشرات الرقمية التجريبية.',
          'إذا تعذر الاتصال بالذكاء الاصطناعي أو انتهت المهلة أو فشل الفحص الأمني، يُعرض دليل احتياطي ثابت وموسوم بوضوح.',
        ],
        hostingTitle: '3. الخدمات الخارجية والمعالجة العابرة للحدود',
        hostingBody:
          'تتم معالجة بيانات البلاغات لدى مزود الاستضافة الذي يشغّل خادم التطبيق، وعند تفعيل التحليل الذكي تُرسل الصورة وفئة البلاغ إلى Google Gemini.',
        crossBorderNote:
          'قد تتم المعالجة أو التخزين خارج دولة الإمارات العربية المتحدة (على سبيل المثال، تعمل بيئة المعاينة الحالية على `europe-west2.run.app`). لا يمكن التحقق من داخل الشيفرة المصدرية لهذا التطبيق من إقامة البيانات داخل الإمارات أو من منطقة المعالجة الفعلية لدى Google Gemini أو ضمانات استخدام البيانات لدى المزود.',
        accessTitle: '4. من يمكنه الوصول إلى البيانات',
        accessItems: [
          {
            role: 'الزوار العموميون (دون تسجيل دخول)',
            access:
              'يرون فقط فئة البلاغ، الطابع الزمني، المنطقة المرتبطة، الحالة، عدد المستجيبين، حالة التحقق، التقييم المفحوص، وتسمية منطقة تقريبية أو عامة. لا يمكنهم رؤية الصور أو الملاحظات الخاصة أو إحداثيات GPS الدقيقة أو أسماء الموظفين.',
          },
          {
            role: 'الموظفون المصرح لهم',
            access:
              'يمكنهم عرض تفاصيل البلاغ الكاملة بما فيها الصورة المنزوعة البيانات الوصفية وإحداثيات GPS الدقيقة والملاحظات الخاصة وتنفيذ إجراءات الاستجابة والتحقق والإغلاق.',
          },
          {
            role: 'المسؤولون',
            access:
              'يمتلكون صلاحيات عرض البلاغات نفسها إضافةً إلى إدارة حسابات الموظفين وإعدادات البيانات التجريبية وأدوات تصحيح/حجب بيانات البلاغات وحذفها نهائياً.',
          },
        ],
        storageTitle: '5. التخزين وضوابط الأمان وقيود الاحتفاظ',
        storageItems: [
          'الضوابط المنفذة: فك ترميز الصور على الخادم عبر `sharp` مع حدود للأبعاد والبكسلات وإزالة EXIF/GPS؛ تجزئة كلمات المرور عبر `scrypt`؛ رموز جلسات موقّعة بـ HMAC (بصلاحية قصوى 12 ساعة) مع إلغاء عند تسجيل الخروج وإبطال عند تغيير الحساب؛ إعداد `TRUST_PROXY` وتحديد معدل الطلبات في الذاكرة؛ والتحكم بالوصول حسب الدور وحجب البيانات في الواجهة العامة.',
          'قيد التخزين الحالي: تُحفظ البيانات في ملفات JSON محلية (`reports.json` و`users.json` و`demo-sessions.json` و`revoked-sessions.json`) بصلاحيات `0o600` وكتابة ذرّية. هذا التخزين غير مناسب للتوسع متعدد النسخ أو إعادة التشغيل المؤقتة للحاويات.',
          'التشفير أثناء التخزين: لا يوجد حالياً تشفير على مستوى التطبيق للبيانات المحفوظة على القرص.',
          'قيد الاحتفاظ: لا توجد مدة احتفاظ أو جدول حذف تلقائي للبلاغات المحفوظة. تبقى البلاغات محفوظة حتى يحذفها مسؤول يدوياً أو تُعاد تهيئتها عند إعادة النشر. تُنظّف تلقائياً فقط سجلات الجلسات الملغاة وجلسات الوضع التجريبي المنتهية. يجب تحديد وتنفيذ مدة احتفاظ رسمية قبل الإطلاق العام.',
        ],
        childTitle: '6. خصوصية الطفل (المرسوم بقانون اتحادي رقم 26 لسنة 2025)',
        childBody: [
          'نسترشد بالمرسوم بقانون اتحادي رقم 26 لسنة 2025 بشأن السلامة الرقمية للطفل، ولا نجمع عن قصد بيانات شخصية غير ضرورية من الأطفال.',
          'لا يُسمح بإرسال بيانات شخصية من أطفال دون سن 13 عاماً إلى أن يتم تنفيذ آلية مناسبة وقابلة للإثبات لموافقة ولي الأمر وسحبها.',
          'قيد مهم: إن مجرد مربع إقرار ذاتي في نموذج البلاغ لا يُعد تحققاً قابلاً للإثبات من العمر أو موافقة موثّقة من ولي الأمر. يجب مراجعة وتنفيذ ضوابط التحقق من العمر قبل الإطلاق العام.',
        ],
        rightsTitle: '7. حقوق البيانات وطلبات الخصوصية',
        rightsIntro:
          'يمكنك التواصل مع فريق المشروع لتقديم أي من الطلبات التالية:',
        rightsItems: [
          'الوصول إلى المعلومات المحفوظة عن بلاغ قمت بإرساله.',
          'تصحيح أو حجب تسمية الموقع اليدوية أو إحداثيات GPS أو الملاحظة الخاصة.',
          'الحذف النهائي لبلاغ مرسل (بما في ذلك الصورة والملاحظة والإحداثيات المحفوظة).',
          'تقييد المعالجة أو سحب الموافقة على المعالجة المستقبلية.',
        ],
        rightsManualNote:
          'الطلبات ليست خدمة ذاتية تلقائية. يرجى تزويدنا بالرقم المرجعي للبلاغ (المعروض بعد الإرسال) ليتمكن مسؤول مصرح له من العثور على السجل ومعالجة الطلب يدوياً عبر لوحة المسؤول. لا تُعرض طلبات الخصوصية في الواجهة العامة.',
        contactTitle: '8. التواصل بشأن الخصوصية',
        contactIntro:
          'للاستفسارات المتعلقة بالخصوصية أو طلبات حقوق البيانات الخاصة بهذه النسخة، يرجى التواصل عبر:',
        contactUnconfigured:
          'لم يتم ضبط بريد إلكتروني للتواصل بشأن الخصوصية في هذه النسخة حالياً. قبل الإطلاق العام، يجب على المشغّل ضبط متغير البيئة PRIVACY_CONTACT_EMAIL لتوفير قناة تواصل موثقة.',
      },
    },
    adminPrivacy: {
      title: 'حقوق بيانات البلاغات والحذف',
      subtitle:
        'ابحث عن البلاغات يدوياً بالرقم المرجعي أو المنطقة أو النص لتنفيذ طلبات الوصول أو التصحيح أو الحجب أو الحذف.',
      searchLabel: 'البحث عن بلاغ',
      searchPlaceholder: 'ابحث بالرقم المرجعي أو المنطقة أو الموقع أو الملاحظة...',
      emptyState: 'لا توجد بلاغات مطابقة للبحث.',
      manualHandlingNote:
        'تتم معالجة طلبات الخصوصية يدوياً بواسطة المسؤولين. يؤدي الحذف النهائي إلى إزالة سجل البلاغ والصورة المحفوظة والملاحظة الخاصة وإحداثيات GPS من تخزين الخادم.',
      reportIdPrefix: 'المرجع',
      editBtn: 'تعديل / حجب',
      noteLabel: 'الملاحظة الخاصة',
      locationLabel: 'تسمية الموقع',
      coordsPresent: 'إحداثيات GPS دقيقة محفوظة',
      coordsCleared: 'لا توجد إحداثيات GPS محفوظة',
      clearCoordsCheckbox: 'إزالة إحداثيات GPS الدقيقة من هذا البلاغ',
      saveChangesBtn: 'حفظ التعديل / الحجب',
      savingBtn: 'جارٍ الحفظ...',
      savedNotice: 'تم تحديث البلاغ.',
      deleteBtn: 'حذف نهائي',
      confirmDeletePrompt: 'هل تريد حذف هذا البلاغ وصورته نهائياً؟',
      confirmDeleteBtn: 'تأكيد الحذف',
      cancelBtn: 'إلغاء',
      deletedNotice: 'تم حذف البلاغ نهائياً.',
      actionError: 'تعذر تحديث البلاغ أو حذفه. يرجى المحاولة مرة أخرى.',
    },
    aboutPrivacyLinkTitle: 'الخصوصية وحماية البيانات',
    aboutPrivacyLinkBody:
      'اطّلع على البيانات التي تُجمع، وما يُرسل إلى Gemini AI، وقيود التخزين والاحتفاظ، وملاحظات سلامة الطفل، وآلية معالجة طلبات الخصوصية.',
    aboutPrivacyLinkBtn: 'فتح سياسة الخصوصية',
  },
};
