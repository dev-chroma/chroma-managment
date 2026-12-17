// =============================================================================
// CHROMADIARIES WORKSPACE - COMPREHENSIVE 12-SECTION WRITINGS REPORT ENGINE
// Auto-calculates live workspace metrics + supports ADD (+) or OVERRIDE (=)
// for ALL metrics + generates rich vector SVG graphs in Executive PDF & Excel
// =============================================================================

import { Task, TaskStatus, Profile, TaskActivityLog, AuthorProfile } from '@/types/database';
import { calculateAgeFromDob } from '@/lib/utils';
import { evaluateTaskTiming } from './workload-engine';
import { downloadExcelCsv } from './export-service';
import { CHROMA_LOGO_BASE64, GM_SIGN_BASE64 } from '@/lib/assets/brand-assets';
import {
  format,
  parseISO,
  isSameDay,
  isSameWeek,
  isSameMonth,
  subMonths,
  subWeeks,
  startOfWeek,
} from 'date-fns';

export type ReportInputMode = 'add' | 'override';

export interface WritingsReportManualInput {
  inputMode: ReportInputMode; // 'add' = add to existing workspace data, 'override' = replace workspace data

  // 1. Overall Writing Statistics
  totalSubmitted: string;
  totalPublished: string;
  totalSelected: string;
  totalRejected: string;
  totalUnderReview: string;
  totalUnderEditing: string;
  totalAwaitingPublication: string;
  returnedForRevision: string;
  resubmittedWritings: string;
  totalPending: string;

  // 2. Author Statistics
  totalRegisteredAuthors: string;
  totalPublishedAuthors: string;
  totalActiveAuthors: string;
  totalFirstTimeAuthors: string;
  totalReturningAuthors: string;
  authorsWithMultiplePublications: string;

  // 3. Time-based Analysis
  dailySubmissionsToday: string;
  weeklySubmissions: string;
  monthlySubmissions: string;
  weeklyPublications: string;
  monthlyPublications: string;
  monthlyRejections: string;
  monthlyNewAuthors: string;
  prevMonthSubmissions: string;
  prevWeekSubmissions: string;
  monthlyTarget: string;

  // 4. Category-wise Counts
  catPoems: string;
  catShortStories: string;
  catArticles: string;
  catEssays: string;
  catBookReviews: string;
  catReflections: string;
  catExperiences: string;
  catOtherCreative: string;

  // 5. Geographical
  extraDistrictsCount: string;
  extraInstitutionsCount: string;
  districtBreakdownNote: string;
  stateBreakdownNote: string;
  countryBreakdownNote: string;
  institutionBreakdownNote: string;

  // 6. Age-wise
  ageBelow10: string;
  age10To12: string;
  age13To15: string;
  age16To17: string;
  averageAuthorAge: string;
  youngestPublishedAuthor: string;

  // 7. Editorial Performance
  totalReviewed: string;
  totalEdited: string;
  avgReviewTimeHours: string;
  avgEditingTimeHours: string;
  avgPublicationTimeHours: string;
  pendingWorkload: string;
  weeklyProductivity: string;
  overdueWritings: string;

  // 9. Writing Engagement Analytics
  totalWritingViews: string;
  totalUniqueReaders: string;
  mostReadWritings: string;
  mostReadCategory: string;
  totalLikes: string;
  totalComments: string;
  totalShares: string;
  averageReadingTimeMinutes: string;

  // 10. Rejection Analysis
  rejGrammarLanguage: string;
  rejPlagiarism: string;
  rejAiGenerated: string;
  rejIncomplete: string;
  rejLackOfOriginality: string;
  rejAgeEligibility: string;
  rejGuidelineViolation: string;
  rejInsufficientQuality: string;

  // 11. Literary Output
  totalWordsSubmitted: string;
  totalWordsPublished: string;
  longestPublishedWriting: string;
  shortestPublishedWriting: string;
  totalCreativeCollections: string;
  totalFeaturedWritings: string;
}

export const EMPTY_WRITINGS_MANUAL_INPUT: WritingsReportManualInput = {
  inputMode: 'add',
  totalSubmitted: '',
  totalPublished: '',
  totalSelected: '',
  totalRejected: '',
  totalUnderReview: '',
  totalUnderEditing: '',
  totalAwaitingPublication: '',
  returnedForRevision: '',
  resubmittedWritings: '',
  totalPending: '',
  totalRegisteredAuthors: '',
  totalPublishedAuthors: '',
  totalActiveAuthors: '',
  totalFirstTimeAuthors: '',
  totalReturningAuthors: '',
  authorsWithMultiplePublications: '',
  dailySubmissionsToday: '',
  weeklySubmissions: '',
  monthlySubmissions: '',
  weeklyPublications: '',
  monthlyPublications: '',
  monthlyRejections: '',
  monthlyNewAuthors: '',
  prevMonthSubmissions: '',
  prevWeekSubmissions: '',
  monthlyTarget: '',
  catPoems: '',
  catShortStories: '',
  catArticles: '',
  catEssays: '',
  catBookReviews: '',
  catReflections: '',
  catExperiences: '',
  catOtherCreative: '',
  extraDistrictsCount: '',
  extraInstitutionsCount: '',
  districtBreakdownNote: '',
  stateBreakdownNote: '',
  countryBreakdownNote: '',
  institutionBreakdownNote: '',
  ageBelow10: '',
  age10To12: '',
  age13To15: '',
  age16To17: '',
  averageAuthorAge: '',
  youngestPublishedAuthor: '',
  totalReviewed: '',
  totalEdited: '',
  avgReviewTimeHours: '',
  avgEditingTimeHours: '',
  avgPublicationTimeHours: '',
  pendingWorkload: '',
  weeklyProductivity: '',
  overdueWritings: '',
  totalWritingViews: '',
  totalUniqueReaders: '',
  mostReadWritings: '',
  mostReadCategory: '',
  totalLikes: '',
  totalComments: '',
  totalShares: '',
  averageReadingTimeMinutes: '',
  rejGrammarLanguage: '',
  rejPlagiarism: '',
  rejAiGenerated: '',
  rejIncomplete: '',
  rejLackOfOriginality: '',
  rejAgeEligibility: '',
  rejGuidelineViolation: '',
  rejInsufficientQuality: '',
  totalWordsSubmitted: '',
  totalWordsPublished: '',
  longestPublishedWriting: '',
  shortestPublishedWriting: '',
  totalCreativeCollections: '',
  totalFeaturedWritings: '',
};

export interface ComputedWritingsReport {
  periodLabel: string;
  generatedAt: string;
  inputMode: ReportInputMode;

  // Raw live workspace baseline (for showing "Workspace: X -> Final: Y" in modal)
  base: {
    totalSubmitted: number;
    totalPublished: number;
    totalSelected: number;
    totalRejected: number;
    totalUnderReview: number;
    totalUnderEditing: number;
    totalAwaitingPublication: number;
    returnedForRevision: number;
    totalPending: number;
    totalRegisteredAuthors: number;
    totalPublishedAuthors: number;
    totalActiveAuthors: number;
    totalFirstTimeAuthors: number;
    totalReturningAuthors: number;
    authorsWithMultiplePublications: number;
    dailySubmissionsToday: number;
    weeklySubmissions: number;
    monthlySubmissions: number;
    weeklyPublications: number;
    monthlyPublications: number;
    monthlyRejections: number;
    monthlyNewAuthors: number;
    prevMonthSubmissions: number;
    prevWeekSubmissions: number;
    monthlyTarget: number;
    catPoems: number;
    catShortStories: number;
    catArticles: number;
    catEssays: number;
    catBookReviews: number;
    catReflections: number;
    catExperiences: number;
    catOtherCreative: number;
    institutionsCount: number;
    districtsCount: number;
    ageBelow10: number;
    age10To12: number;
    age13To15: number;
    age16To17: number;
    totalReviewed: number;
    totalEdited: number;
    pendingWorkload: number;
    weeklyProductivity: number;
    overdueWritings: number;
    rejGrammarLanguage: number;
    rejPlagiarism: number;
    rejAiGenerated: number;
    rejIncomplete: number;
    rejLackOfOriginality: number;
    rejAgeEligibility: number;
    rejGuidelineViolation: number;
    rejInsufficientQuality: number;
  };

  // 1. Overall Writing Statistics
  overall: {
    totalSubmitted: number;
    totalPublished: number;
    totalSelected: number;
    totalRejected: number;
    totalUnderReview: number;
    totalUnderEditing: number;
    totalAwaitingPublication: number;
    totalReturnedForRevision: number;
    totalResubmitted: number;
    totalPending: number;
  };

  // 2. Author Statistics
  authors: {
    totalRegistered: number;
    totalPublishedAuthors: number;
    totalActiveAuthors: number;
    totalFirstTimeAuthors: number;
    totalReturningAuthors: number;
    authorsWithMultiplePublications: number;
    avgWritingsPerAuthor: number;
    top10Contributors: Array<{ name: string; submitted: number; published: number; rejected: number }>;
  };

  // 3. Time-based Analysis
  timeBased: {
    dailySubmissionsToday: number;
    dailySubmissionsAvg: number;
    weeklySubmissions: number;
    monthlySubmissions: number;
    weeklyPublications: number;
    monthlyPublications: number;
    monthlyRejections: number;
    monthlyNewAuthors: number;
    monthOnMonthGrowthPct: number;
    highestSubmissionMonth: string;
    highestPublicationWeek: string;
    prevMonthSubmissions: number;
    prevMonthPublications: number;
    prevWeekSubmissions: number;
    prevWeekPublications: number;
    monthlyTrend: Array<{ month: string; submitted: number; published: number; rejected: number }>;
  };

  // 4. Category-wise Analysis
  categories: {
    poems: number;
    shortStories: number;
    articles: number;
    essays: number;
    bookReviews: number;
    reflections: number;
    experiences: number;
    otherCreative: number;
    mostPopularCategory: string;
    breakdown: Array<{
      name: string;
      submitted: number;
      selected: number;
      published: number;
      rejected: number;
      acceptanceRatePct: number;
    }>;
  };

  // 5. Geographical Analysis
  geographical: {
    districts: Array<{ name: string; count: number }>;
    states: Array<{ name: string; count: number }>;
    countries: Array<{ name: string; count: number }>;
    institutions: Array<{ name: string; count: number }>;
    institutionsCount: number;
    districtsCount: number;
  };

  // 6. Age-wise Analysis
  ageWise: {
    below10: number;
    age10To12: number;
    age13To15: number;
    age16To17: number;
    averageAge: string;
    youngestPublishedAuthor: string;
  };

  // 7. Editorial Performance
  editorial: {
    totalReviewed: number;
    totalEdited: number;
    avgReviewTime: string;
    avgEditingTime: string;
    avgPublicationTime: string;
    editorStats: Array<{
      id: string;
      name: string;
      assigned: number;
      published: number;
      rejected: number;
      completed: number;
      pending: number;
      completionRatePct: number;
    }>;
    pendingWorkload: number;
    weeklyProductivity: number;
    overdueWritings: number;
  };

  // 8. Performance Percentages
  percentages: {
    selectionRate: number;
    rejectionRate: number;
    publicationRate: number;
    pendingRate: number;
    resubmissionRate: number;
    authorRetentionRate: number;
    submissionGrowthRate: number;
    publicationGrowthRate: number;
    editorialCompletionRate: number;
  };

  // 9. Writing Engagement Analytics
  engagement: {
    totalViews: number;
    uniqueReaders: number;
    avgViewsPerWriting: number;
    mostReadWritings: string;
    mostReadCategory: string;
    totalLikes: number;
    totalComments: number;
    totalShares: number;
    avgReadingTime: string;
  };

  // 10. Rejection Analysis
  rejection: {
    grammarLanguage: number;
    plagiarism: number;
    aiGenerated: number;
    incomplete: number;
    lackOfOriginality: number;
    ageEligibility: number;
    guidelineViolations: number;
    insufficientQuality: number;
  };

  // 11. Literary Output
  literaryOutput: {
    totalWordsSubmitted: number;
    totalWordsPublished: number;
    avgWordCountPerWriting: number;
    longestPublishedWriting: string;
    shortestPublishedWriting: string;
    totalCollections: number;
    totalFeatured: number;
  };

  // 12. Comparative Analysis
  comparative: {
    submittedVsPublished: { submitted: number; published: number; pct: number };
    selectedVsRejected: { selected: number; rejected: number };
    completedVsPending: { completed: number; pending: number };
    newVsReturningAuthors: { newAuthors: number; returningAuthors: number };
    monthlyTargetVsAchievement: { target: number; achieved: number; pct: number };
    prevMonthVsCurrentMonth: { prev: number; current: number; growthPct: number };
    prevWeekVsCurrentWeek: { prev: number; current: number; growthPct: number };
    categorySubmissionVsPublication: Array<{ category: string; submitted: number; published: number; ratePct: number }>;
  };
}

function parseIntOrZero(val?: string | number | null): number {
  if (val === undefined || val === null || val === '') return 0;
  const n = Number(String(val).replace(/[^0-9.-]/g, ''));
  return isNaN(n) ? 0 : Math.max(0, Math.round(n));
}

function parseOptionalInt(val?: string | null): number | null {
  if (!val || !val.trim()) return null;
  const n = Number(val.replace(/[^0-9.-]/g, ''));
  return isNaN(n) ? null : Math.max(0, Math.round(n));
}

function combineCount(baseVal: number, manualRaw: string | undefined, mode: ReportInputMode): number {
  const parsed = parseOptionalInt(manualRaw);
  if (parsed === null) return baseVal;
  return mode === 'add' ? Math.max(0, baseVal + parsed) : parsed;
}

function formatDurationHours(hours: number | null): string {
  if (hours === null || isNaN(hours) || hours <= 0) return 'N/A';
  if (hours < 24) return `${hours.toFixed(1)} hrs`;
  return `${(hours / 24).toFixed(1)} days`;
}

function mapToStandardCategory(rawCat?: string | null): string {
  const c = (rawCat || '').trim().toLowerCase();
  if (!c) return 'Other Creative Writings';
  if (c.includes('poem') || c.includes('poetry')) return 'Poems';
  if (c.includes('short stor') || c === 'story' || c.includes('fiction')) return 'Short Stories';
  if (c.includes('article')) return 'Articles';
  if (c.includes('essay')) return 'Essays';
  if (c.includes('review')) return 'Book Reviews';
  if (c.includes('reflect')) return 'Reflections';
  if (c.includes('experience') || c.includes('travelogue') || c.includes('memoir')) return 'Experiences';
  return 'Other Creative Writings';
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseNotePairs(note?: string): Array<{ name: string; count: number }> {
  if (!note || !note.trim()) return [];
  return note
    .split(/[\n,;]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(.+?)[:\-–=]\s*(\d+)$/);
      if (m) return { name: m[1].trim(), count: parseInt(m[2], 10) || 1 };
      return { name: part, count: 1 };
    });
}

export function computeWritingsReportData(params: {
  editingTasks: Task[];
  allEditingTasks: Task[];
  statuses: TaskStatus[];
  activityLogs: TaskActivityLog[];
  editors: Profile[];
  savedAuthors: AuthorProfile[];
  weeklyTargetPerEditor: number;
  periodLabel: string;
  manual: WritingsReportManualInput;
}): ComputedWritingsReport {
  const {
    editingTasks,
    allEditingTasks,
    statuses,
    activityLogs,
    editors,
    savedAuthors,
    weeklyTargetPerEditor,
    periodLabel,
    manual,
  } = params;

  const mode: ReportInputMode = manual.inputMode === 'override' ? 'override' : 'add';
  const now = new Date();
  const prevMonthDate = subMonths(now, 1);
  const prevWeekDate = subWeeks(now, 1);

  const statusMap = new Map<string, TaskStatus>(statuses.map((s) => [s.id, s]));
  const authorDirectoryMap = new Map<string, AuthorProfile>();
  for (const a of savedAuthors) {
    authorDirectoryMap.set(a.full_name.trim().toLowerCase(), a);
  }

  let basePublished = 0;
  let baseSelected = 0;
  let baseRejected = 0;
  let baseUnderReview = 0;
  let baseUnderEditing = 0;
  let baseAwaitingPublication = 0;
  let basePending = 0;
  let baseReturnedForRevision = 0;
  let baseReviewed = 0;
  let baseEdited = 0;
  let baseOverdueWritings = 0;
  let baseWeeklyProductivity = 0;

  const autoRej = {
    grammarLanguage: 0,
    plagiarism: 0,
    aiGenerated: 0,
    incomplete: 0,
    lackOfOriginality: 0,
    ageEligibility: 0,
    guidelineViolations: 0,
    insufficientQuality: 0,
  };

  const authorCounts = new Map<
    string,
    { displayName: string; submitted: number; published: number; rejected: number; firstSubmittedAt: number }
  >();

  const stdCatOrder = [
    'Poems',
    'Short Stories',
    'Articles',
    'Essays',
    'Book Reviews',
    'Reflections',
    'Experiences',
    'Other Creative Writings',
  ];
  const catStats = new Map<
    string,
    { submitted: number; selected: number; published: number; rejected: number }
  >(stdCatOrder.map((c) => [c, { submitted: 0, selected: 0, published: 0, rejected: 0 }]));

  const districtMap = new Map<string, number>();
  const stateMap = new Map<string, number>();
  const countryMap = new Map<string, number>();
  const institutionMap = new Map<string, number>();
  let autoAgeBelow10 = 0;
  let autoAge10To12 = 0;
  let autoAge13To15 = 0;
  let autoAge16To17 = 0;
  const ageSamples: number[] = [];
  let youngestPub: { name: string; age: number } | null = null;

  const reviewHoursList: number[] = [];
  const editingHoursList: number[] = [];
  const publicationHoursList: number[] = [];

  const logsByTask = new Map<string, TaskActivityLog[]>();
  for (const log of activityLogs) {
    if (!logsByTask.has(log.task_id)) logsByTask.set(log.task_id, []);
    logsByTask.get(log.task_id)!.push(log);
  }

  for (const t of editingTasks) {
    const st = statusMap.get(t.status_id);
    const slug = (st?.slug || '').toLowerCase();
    const name = (st?.name || '').toLowerCase();

    const isPublished = slug === 'published' || name === 'published';
    const isRejected = slug === 'rejected' || name === 'rejected' || st?.status_type === 'rejected';
    const isPending = slug === 'pending' || name === 'pending';
    const isReviewed = slug === 'reviewed' || name === 'reviewed';
    const isEditing = slug === 'editing' || name === 'editing';
    const isEdited = slug === 'edited' || name === 'edited';
    const isAwaiting = slug === 'final-stage' || slug === 'finaled' || name.includes('final');
    const isSelected = isPublished || isAwaiting || isEdited;

    if (isPublished) basePublished++;
    if (isRejected) baseRejected++;
    if (isPending) basePending++;
    if (isReviewed) baseUnderReview++;
    if (isEditing || isEdited) baseUnderEditing++;
    if (isAwaiting) baseAwaitingPublication++;
    if (isSelected) baseSelected++;

    if (!isPending) baseReviewed++;
    if (isEdited || isAwaiting || isPublished) baseEdited++;

    const timing = evaluateTaskTiming(t, statuses, 'editing');
    if (timing.isOverdue) baseOverdueWritings++;
    if (timing.isFinished) {
      const doneAt = t.completed_at ? parseISO(t.completed_at) : parseISO(t.updated_at);
      if (isSameWeek(doneAt, now, { weekStartsOn: 1 })) {
        baseWeeklyProductivity++;
      }
    }

    const rejText = (t.rejection_reason || '').toLowerCase();
    if (rejText.includes('revision') || rejText.includes('revise') || rejText.includes('return')) {
      baseReturnedForRevision++;
    }

    if (isRejected) {
      if (rejText.includes('plagiar') || rejText.includes('copy') || rejText.includes('copied')) {
        autoRej.plagiarism++;
      } else if (rejText.includes('ai') || rejText.includes('chatgpt') || rejText.includes('generated')) {
        autoRej.aiGenerated++;
      } else if (rejText.includes('grammar') || rejText.includes('language') || rejText.includes('spell')) {
        autoRej.grammarLanguage++;
      } else if (rejText.includes('incomplete') || rejText.includes('unfinished') || rejText.includes('short')) {
        autoRej.incomplete++;
      } else if (rejText.includes('original') || rejText.includes('cliche')) {
        autoRej.lackOfOriginality++;
      } else if (rejText.includes('age') || rejText.includes('eligib')) {
        autoRej.ageEligibility++;
      } else if (rejText.includes('guideline') || rejText.includes('policy') || rejText.includes('violat')) {
        autoRej.guidelineViolations++;
      } else {
        autoRej.insufficientQuality++;
      }
    }

    const createdMs = new Date(t.created_at).getTime();
    if (isPublished && t.completed_at) {
      const hrs = (new Date(t.completed_at).getTime() - createdMs) / 3600000;
      if (hrs > 0 && hrs < 24 * 365) publicationHoursList.push(hrs);
    }

    const tLogs = (logsByTask.get(t.id) || [])
      .slice()
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    let reviewedAtMs: number | null = null;
    let editedAtMs: number | null = null;
    for (const lg of tLogs) {
      const targetSt = lg.new_status_id ? statusMap.get(lg.new_status_id) : undefined;
      const tSlug = (targetSt?.slug || '').toLowerCase();
      const ts = new Date(lg.created_at).getTime();
      if (tSlug === 'reviewed' && reviewedAtMs === null) reviewedAtMs = ts;
      if (tSlug === 'edited' && editedAtMs === null) editedAtMs = ts;
    }
    if (reviewedAtMs && reviewedAtMs > createdMs) {
      reviewHoursList.push((reviewedAtMs - createdMs) / 3600000);
    }
    if (editedAtMs && reviewedAtMs && editedAtMs > reviewedAtMs) {
      editingHoursList.push((editedAtMs - reviewedAtMs) / 3600000);
    }

    const stdCat = mapToStandardCategory(t.category || t.custom_fields?.category);
    const cEntry = catStats.get(stdCat)!;
    cEntry.submitted++;
    if (isSelected) cEntry.selected++;
    if (isPublished) cEntry.published++;
    if (isRejected) cEntry.rejected++;

    const rawAuthor = (t.author_name || '').trim();
    if (rawAuthor) {
      const aKey = rawAuthor.toLowerCase();
      const existing = authorCounts.get(aKey) || {
        displayName: rawAuthor,
        submitted: 0,
        published: 0,
        rejected: 0,
        firstSubmittedAt: createdMs,
      };
      existing.submitted++;
      if (isPublished) existing.published++;
      if (isRejected) existing.rejected++;
      if (createdMs < existing.firstSubmittedAt) existing.firstSubmittedAt = createdMs;
      authorCounts.set(aKey, existing);

      const dirAuthor = authorDirectoryMap.get(aKey);
      if (dirAuthor) {
        if (dirAuthor.district) {
          districtMap.set(dirAuthor.district.trim(), (districtMap.get(dirAuthor.district.trim()) || 0) + 1);
        }
        if (dirAuthor.state) {
          stateMap.set(dirAuthor.state.trim(), (stateMap.get(dirAuthor.state.trim()) || 0) + 1);
        }
        if (dirAuthor.country) {
          countryMap.set(dirAuthor.country.trim(), (countryMap.get(dirAuthor.country.trim()) || 0) + 1);
        }
        if (dirAuthor.institution) {
          institutionMap.set(dirAuthor.institution.trim(), (institutionMap.get(dirAuthor.institution.trim()) || 0) + 1);
        }
        const resolvedAge =
          dirAuthor.age && dirAuthor.age > 0
            ? dirAuthor.age
            : calculateAgeFromDob(dirAuthor.dob);
        if (resolvedAge && resolvedAge > 0) {
          ageSamples.push(resolvedAge);
          if (resolvedAge < 10) autoAgeBelow10++;
          else if (resolvedAge <= 12) autoAge10To12++;
          else if (resolvedAge <= 15) autoAge13To15++;
          else if (resolvedAge <= 17) autoAge16To17++;

          if (isPublished) {
            if (!youngestPub || resolvedAge < youngestPub.age) {
              youngestPub = { name: dirAuthor.full_name, age: resolvedAge };
            }
          }
        }
      }
    }
  }

  // Fallback to saved directory authors if no matching tasks carried age/geo yet
  if (ageSamples.length === 0 && savedAuthors.length > 0) {
    for (const a of savedAuthors) {
      const resolvedAge =
        a.age && a.age > 0 ? a.age : calculateAgeFromDob(a.dob);
      if (resolvedAge && resolvedAge > 0) {
        ageSamples.push(resolvedAge);
        if (resolvedAge < 10) autoAgeBelow10++;
        else if (resolvedAge <= 12) autoAge10To12++;
        else if (resolvedAge <= 15) autoAge13To15++;
        else if (resolvedAge <= 17) autoAge16To17++;
      }
      if (a.district && !districtMap.size) districtMap.set(a.district.trim(), 0);
      if (a.state && !stateMap.size) stateMap.set(a.state.trim(), 0);
      if (a.country && !countryMap.size) countryMap.set(a.country.trim(), 0);
      if (a.institution && !institutionMap.size) institutionMap.set(a.institution.trim(), 0);
    }
  }

  // Base Author metrics
  const authorList = Array.from(authorCounts.values());
  const baseActiveAuthors = authorList.length;
  const basePublishedAuthors = authorList.filter((a) => a.published > 0).length;
  const baseFirstTimeAuthors = authorList.filter((a) => a.submitted === 1).length;
  const baseReturningAuthors = authorList.filter((a) => a.submitted >= 2).length;
  const baseMultiPubAuthors = authorList.filter((a) => a.published >= 2).length;
  const baseRegisteredAuthors = Math.max(savedAuthors.length, baseActiveAuthors);

  // Base Time-based metrics + 6-month trend
  let baseDailyToday = 0;
  let baseWeeklySub = 0;
  let basePrevWeekSub = 0;
  let baseMonthlySub = 0;
  let basePrevMonthSub = 0;
  let baseWeeklyPub = 0;
  let basePrevWeekPub = 0;
  let baseMonthlyPub = 0;
  let basePrevMonthPub = 0;
  let baseMonthlyRej = 0;

  const monthSubCounts = new Map<string, number>();
  const weekPubCounts = new Map<string, number>();
  const authorEarliestMonth = new Map<string, Date>();
  const distinctDays = new Set<string>();

  // Prepare last 6 months buckets
  const last6Months: Array<{ key: string; label: string; date: Date; submitted: number; published: number; rejected: number }> = [];
  for (let i = 5; i >= 0; i--) {
    const d = subMonths(now, i);
    last6Months.push({
      key: format(d, 'yyyy-MM'),
      label: format(d, 'MMM yy'),
      date: d,
      submitted: 0,
      published: 0,
      rejected: 0,
    });
  }
  const trendMap = new Map(last6Months.map((m) => [m.key, m]));

  for (const t of allEditingTasks) {
    const created = parseISO(t.created_at);
    const st = statusMap.get(t.status_id);
    const slug = (st?.slug || '').toLowerCase();
    const isPub = slug === 'published' || (st?.name || '').toLowerCase() === 'published';
    const isRej = slug === 'rejected' || st?.status_type === 'rejected';

    distinctDays.add(format(created, 'yyyy-MM-dd'));
    if (isSameDay(created, now)) baseDailyToday++;
    if (isSameWeek(created, now, { weekStartsOn: 1 })) baseWeeklySub++;
    if (isSameWeek(created, prevWeekDate, { weekStartsOn: 1 })) basePrevWeekSub++;
    if (isSameMonth(created, now)) baseMonthlySub++;
    if (isSameMonth(created, prevMonthDate)) basePrevMonthSub++;

    const mKey = format(created, 'MMM yyyy');
    monthSubCounts.set(mKey, (monthSubCounts.get(mKey) || 0) + 1);

    const trendBucket = trendMap.get(format(created, 'yyyy-MM'));
    if (trendBucket) trendBucket.submitted++;

    const aKey = (t.author_name || '').trim().toLowerCase();
    if (aKey) {
      const prevFirst = authorEarliestMonth.get(aKey);
      if (!prevFirst || created < prevFirst) authorEarliestMonth.set(aKey, created);
    }

    const doneDate = t.completed_at ? parseISO(t.completed_at) : parseISO(t.updated_at);
    if (isPub) {
      if (isSameWeek(doneDate, now, { weekStartsOn: 1 })) baseWeeklyPub++;
      if (isSameWeek(doneDate, prevWeekDate, { weekStartsOn: 1 })) basePrevWeekPub++;
      if (isSameMonth(doneDate, now)) baseMonthlyPub++;
      if (isSameMonth(doneDate, prevMonthDate)) basePrevMonthPub++;

      const doneBucket = trendMap.get(format(doneDate, 'yyyy-MM'));
      if (doneBucket) doneBucket.published++;

      const wStart = startOfWeek(doneDate, { weekStartsOn: 1 });
      const wKey = `Week of ${format(wStart, 'MMM dd, yyyy')}`;
      weekPubCounts.set(wKey, (weekPubCounts.get(wKey) || 0) + 1);
    }
    if (isRej) {
      if (isSameMonth(doneDate, now)) baseMonthlyRej++;
      const doneBucket = trendMap.get(format(doneDate, 'yyyy-MM'));
      if (doneBucket) doneBucket.rejected++;
    }
  }

  let baseMonthlyNewAuthors = 0;
  for (const firstDate of authorEarliestMonth.values()) {
    if (isSameMonth(firstDate, now)) baseMonthlyNewAuthors++;
  }

  const baseSubmitted = editingTasks.length;
  const basePendingWorkload = Math.max(0, baseSubmitted - (basePublished + baseRejected));
  const baseMonthlyTarget = Math.max(1, editors.length) * weeklyTargetPerEditor * 4;

  // Apply ADD (+) or OVERRIDE (=) across ALL sections!
  // Section 1: Overall
  const totalSubmitted = combineCount(baseSubmitted, manual.totalSubmitted, mode);
  const totalPublished = combineCount(basePublished, manual.totalPublished, mode);
  const totalSelected = combineCount(baseSelected, manual.totalSelected, mode);
  const totalRejected = combineCount(baseRejected, manual.totalRejected, mode);
  const totalUnderReview = combineCount(baseUnderReview, manual.totalUnderReview, mode);
  const totalUnderEditing = combineCount(baseUnderEditing, manual.totalUnderEditing, mode);
  const totalAwaitingPublication = combineCount(baseAwaitingPublication, manual.totalAwaitingPublication, mode);
  const totalReturnedForRevision = combineCount(baseReturnedForRevision, manual.returnedForRevision, mode);
  const totalResubmitted = parseIntOrZero(manual.resubmittedWritings);
  const totalPending = combineCount(basePending, manual.totalPending, mode);

  // Section 2: Authors
  const totalRegisteredAuthors = combineCount(baseRegisteredAuthors, manual.totalRegisteredAuthors, mode);
  const totalPublishedAuthors = combineCount(basePublishedAuthors, manual.totalPublishedAuthors, mode);
  const totalActiveAuthors = combineCount(baseActiveAuthors, manual.totalActiveAuthors, mode);
  const totalFirstTimeAuthors = combineCount(baseFirstTimeAuthors, manual.totalFirstTimeAuthors, mode);
  const totalReturningAuthors = combineCount(baseReturningAuthors, manual.totalReturningAuthors, mode);
  const authorsWithMultiplePublications = combineCount(
    baseMultiPubAuthors,
    manual.authorsWithMultiplePublications,
    mode
  );
  const avgWritingsPerAuthor =
    totalActiveAuthors > 0 ? Number((totalSubmitted / totalActiveAuthors).toFixed(2)) : 0;

  const top10Contributors = authorList
    .slice()
    .sort((a, b) => b.submitted - a.submitted || b.published - a.published)
    .slice(0, 10)
    .map((a) => ({
      name: a.displayName,
      submitted: a.submitted,
      published: a.published,
      rejected: a.rejected,
    }));

  // Section 3: Time-based
  const dailySubmissionsToday = combineCount(baseDailyToday, manual.dailySubmissionsToday, mode);
  const weeklySubmissions = combineCount(baseWeeklySub, manual.weeklySubmissions, mode);
  const monthlySubmissions = combineCount(baseMonthlySub, manual.monthlySubmissions, mode);
  const weeklyPublications = combineCount(baseWeeklyPub, manual.weeklyPublications, mode);
  const monthlyPublications = combineCount(baseMonthlyPub, manual.monthlyPublications, mode);
  const monthlyRejections = combineCount(baseMonthlyRej, manual.monthlyRejections, mode);
  const monthlyNewAuthors = combineCount(baseMonthlyNewAuthors, manual.monthlyNewAuthors, mode);
  const prevMonthSubmissions = combineCount(basePrevMonthSub, manual.prevMonthSubmissions, mode);
  const prevWeekSubmissions = combineCount(basePrevWeekSub, manual.prevWeekSubmissions, mode);

  // Reflect manual monthly adjustments in current month's trend bucket so the chart stays in sync!
  const currentMonthBucket = last6Months[last6Months.length - 1];
  if (currentMonthBucket) {
    currentMonthBucket.submitted = monthlySubmissions;
    currentMonthBucket.published = monthlyPublications;
    currentMonthBucket.rejected = monthlyRejections;
  }
  const prevMonthBucket = last6Months[last6Months.length - 2];
  if (prevMonthBucket && parseOptionalInt(manual.prevMonthSubmissions) !== null) {
    prevMonthBucket.submitted = prevMonthSubmissions;
  }

  const dailySubmissionsAvg =
    distinctDays.size > 0
      ? Number((Math.max(allEditingTasks.length, totalSubmitted) / distinctDays.size).toFixed(2))
      : dailySubmissionsToday;

  const monthOnMonthGrowthPct =
    prevMonthSubmissions > 0
      ? Math.round(((monthlySubmissions - prevMonthSubmissions) / prevMonthSubmissions) * 100)
      : monthlySubmissions > 0
      ? 100
      : 0;

  const pubGrowthPct =
    basePrevMonthPub > 0
      ? Math.round(((monthlyPublications - basePrevMonthPub) / basePrevMonthPub) * 100)
      : monthlyPublications > 0
      ? 100
      : 0;

  const weekGrowthPct =
    prevWeekSubmissions > 0
      ? Math.round(((weeklySubmissions - prevWeekSubmissions) / prevWeekSubmissions) * 100)
      : weeklySubmissions > 0
      ? 100
      : 0;

  const highestMonthEntry = Array.from(monthSubCounts.entries()).sort((a, b) => b[1] - a[1])[0];
  const highestSubmissionMonth = highestMonthEntry ? `${highestMonthEntry[0]} (${highestMonthEntry[1]})` : 'N/A';
  const highestWeekEntry = Array.from(weekPubCounts.entries()).sort((a, b) => b[1] - a[1])[0];
  const highestPublicationWeek = highestWeekEntry ? `${highestWeekEntry[0]} (${highestWeekEntry[1]})` : 'N/A';

  // Section 4: Categories
  const catManualMap: Record<string, string> = {
    Poems: manual.catPoems,
    'Short Stories': manual.catShortStories,
    Articles: manual.catArticles,
    Essays: manual.catEssays,
    'Book Reviews': manual.catBookReviews,
    Reflections: manual.catReflections,
    Experiences: manual.catExperiences,
    'Other Creative Writings': manual.catOtherCreative,
  };

  const catBreakdown = stdCatOrder.map((name) => {
    const s = catStats.get(name)!;
    const submitted = combineCount(s.submitted, catManualMap[name], mode);
    const acceptanceRatePct = submitted > 0 ? Math.round((s.selected / submitted) * 100) : 0;
    return {
      name,
      submitted,
      selected: s.selected,
      published: s.published,
      rejected: s.rejected,
      acceptanceRatePct,
    };
  });
  const topCat = catBreakdown.slice().sort((a, b) => b.submitted - a.submitted)[0];
  const mostPopularCategory = topCat && topCat.submitted > 0 ? `${topCat.name} (${topCat.submitted})` : 'N/A';

  // Section 5: Geography
  const baseDistrictsCount = districtsCountFromMap(districtMap);
  const baseInstitutionsCount = districtsCountFromMap(institutionMap);

  for (const p of parseNotePairs(manual.districtBreakdownNote)) {
    districtMap.set(p.name, mode === 'add' ? (districtMap.get(p.name) || 0) + p.count : p.count);
  }
  for (const p of parseNotePairs(manual.stateBreakdownNote)) {
    stateMap.set(p.name, mode === 'add' ? (stateMap.get(p.name) || 0) + p.count : p.count);
  }
  for (const p of parseNotePairs(manual.countryBreakdownNote)) {
    countryMap.set(p.name, mode === 'add' ? (countryMap.get(p.name) || 0) + p.count : p.count);
  }
  for (const p of parseNotePairs(manual.institutionBreakdownNote)) {
    institutionMap.set(p.name, mode === 'add' ? (institutionMap.get(p.name) || 0) + p.count : p.count);
  }

  const districtsArr = Array.from(districtMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
  const statesArr = Array.from(stateMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
  const countriesArr = Array.from(countryMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
  const institutionsArr = Array.from(institutionMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const institutionsCount = combineCount(institutionsArr.length, manual.extraInstitutionsCount, mode);
  const districtsCount = combineCount(districtsArr.length, manual.extraDistrictsCount, mode);

  // Section 6: Age-wise
  const below10 = combineCount(autoAgeBelow10, manual.ageBelow10, mode);
  const age10To12 = combineCount(autoAge10To12, manual.age10To12, mode);
  const age13To15 = combineCount(autoAge13To15, manual.age13To15, mode);
  const age16To17 = combineCount(autoAge16To17, manual.age16To17, mode);
  const computedAvgAge =
    ageSamples.length > 0
      ? `${(ageSamples.reduce((acc, n) => acc + n, 0) / ageSamples.length).toFixed(1)} yrs`
      : 'N/A';
  const averageAge = manual.averageAuthorAge.trim() ? `${manual.averageAuthorAge.trim()} yrs` : computedAvgAge;
  const youngestPublishedAuthor = manual.youngestPublishedAuthor.trim()
    ? manual.youngestPublishedAuthor.trim()
    : youngestPub
    ? `${youngestPub.name} (${youngestPub.age} yrs)`
    : 'N/A';

  // Section 7: Editorial Performance
  const avgReviewHrs =
    reviewHoursList.length > 0 ? reviewHoursList.reduce((a, b) => a + b, 0) / reviewHoursList.length : null;
  const avgEditHrs =
    editingHoursList.length > 0 ? editingHoursList.reduce((a, b) => a + b, 0) / editingHoursList.length : null;
  const avgPubHrs =
    publicationHoursList.length > 0
      ? publicationHoursList.reduce((a, b) => a + b, 0) / publicationHoursList.length
      : null;

  const totalReviewed = combineCount(baseReviewed, manual.totalReviewed, mode);
  const totalEdited = combineCount(baseEdited, manual.totalEdited, mode);
  const avgReviewTime = manual.avgReviewTimeHours.trim() || formatDurationHours(avgReviewHrs);
  const avgEditingTime = manual.avgEditingTimeHours.trim() || formatDurationHours(avgEditHrs);
  const avgPublicationTime = manual.avgPublicationTimeHours.trim() || formatDurationHours(avgPubHrs);

  const totalCompleted = totalPublished + totalRejected;
  const derivedPendingWorkload = Math.max(0, totalSubmitted - totalCompleted);
  const pendingEditorialWorkload =
    parseOptionalInt(manual.pendingWorkload) !== null
      ? combineCount(basePendingWorkload, manual.pendingWorkload, mode)
      : derivedPendingWorkload;
  const weeklyProductivity = combineCount(baseWeeklyProductivity, manual.weeklyProductivity, mode);
  const overdueWritings = combineCount(baseOverdueWritings, manual.overdueWritings, mode);

  const editorStats = editors.map((ed) => {
    const edTasks = editingTasks.filter((t) => t.assigned_to === ed.id || t.assigned_to === ed.username);
    let pub = 0;
    let rej = 0;
    for (const et of edTasks) {
      const st = statusMap.get(et.status_id);
      const slug = (st?.slug || '').toLowerCase();
      if (slug === 'published') pub++;
      else if (slug === 'rejected' || st?.status_type === 'rejected') rej++;
    }
    const comp = pub + rej;
    return {
      id: ed.id,
      name: ed.full_name,
      assigned: edTasks.length,
      published: pub,
      rejected: rej,
      completed: comp,
      pending: Math.max(0, edTasks.length - comp),
      completionRatePct: edTasks.length > 0 ? Math.round((comp / edTasks.length) * 100) : 0,
    };
  });

  // Section 8: Performance Percentages (all recalculated dynamically from final combined numbers!)
  const selectionRate = totalSubmitted > 0 ? Math.min(100, Math.round((totalSelected / totalSubmitted) * 100)) : 0;
  const rejectionRate = totalSubmitted > 0 ? Math.min(100, Math.round((totalRejected / totalSubmitted) * 100)) : 0;
  const publicationRate = totalSubmitted > 0 ? Math.min(100, Math.round((totalPublished / totalSubmitted) * 100)) : 0;
  const pendingRate = totalSubmitted > 0 ? Math.min(100, Math.round((totalPending / totalSubmitted) * 100)) : 0;
  const resubmissionRate =
    totalReturnedForRevision > 0
      ? Math.min(100, Math.round((totalResubmitted / totalReturnedForRevision) * 100))
      : totalSubmitted > 0 && totalResubmitted > 0
      ? Math.min(100, Math.round((totalResubmitted / totalSubmitted) * 100))
      : 0;
  const authorRetentionRate =
    totalActiveAuthors > 0 ? Math.min(100, Math.round((totalReturningAuthors / totalActiveAuthors) * 100)) : 0;
  const editorialCompletionRate =
    totalSubmitted > 0 ? Math.min(100, Math.round((totalCompleted / totalSubmitted) * 100)) : 0;

  // Section 9: Engagement
  const totalViews = parseIntOrZero(manual.totalWritingViews);
  const uniqueReaders = parseIntOrZero(manual.totalUniqueReaders);
  const avgViewsPerWriting =
    totalPublished > 0 && totalViews > 0
      ? Math.round(totalViews / totalPublished)
      : totalSubmitted > 0 && totalViews > 0
      ? Math.round(totalViews / totalSubmitted)
      : 0;
  const totalLikes = parseIntOrZero(manual.totalLikes);
  const totalComments = parseIntOrZero(manual.totalComments);
  const totalShares = parseIntOrZero(manual.totalShares);
  const avgReadingTime = manual.averageReadingTimeMinutes.trim()
    ? `${manual.averageReadingTimeMinutes.trim()} min`
    : 'N/A';

  // Section 10: Rejection Analysis
  const rejection = {
    grammarLanguage: combineCount(autoRej.grammarLanguage, manual.rejGrammarLanguage, mode),
    plagiarism: combineCount(autoRej.plagiarism, manual.rejPlagiarism, mode),
    aiGenerated: combineCount(autoRej.aiGenerated, manual.rejAiGenerated, mode),
    incomplete: combineCount(autoRej.incomplete, manual.rejIncomplete, mode),
    lackOfOriginality: combineCount(autoRej.lackOfOriginality, manual.rejLackOfOriginality, mode),
    ageEligibility: combineCount(autoRej.ageEligibility, manual.rejAgeEligibility, mode),
    guidelineViolations: combineCount(autoRej.guidelineViolations, manual.rejGuidelineViolation, mode),
    insufficientQuality: combineCount(autoRej.insufficientQuality, manual.rejInsufficientQuality, mode),
  };

  // Section 11: Literary Output
  const totalWordsSubmitted = parseIntOrZero(manual.totalWordsSubmitted);
  const totalWordsPublished = parseIntOrZero(manual.totalWordsPublished);
  const avgWordCountPerWriting =
    totalSubmitted > 0 && totalWordsSubmitted > 0
      ? Math.round(totalWordsSubmitted / totalSubmitted)
      : totalPublished > 0 && totalWordsPublished > 0
      ? Math.round(totalWordsPublished / totalPublished)
      : 0;

  // Section 12: Comparative
  const monthlyTarget =
    parseOptionalInt(manual.monthlyTarget) !== null
      ? parseOptionalInt(manual.monthlyTarget)!
      : baseMonthlyTarget;
  const monthlyAchievementPct =
    monthlyTarget > 0 ? Math.round((monthlyPublications / monthlyTarget) * 100) : 0;

  return {
    periodLabel,
    generatedAt: format(now, 'EEEE, dd MMM yyyy • HH:mm'),
    inputMode: mode,
    base: {
      totalSubmitted: baseSubmitted,
      totalPublished: basePublished,
      totalSelected: baseSelected,
      totalRejected: baseRejected,
      totalUnderReview: baseUnderReview,
      totalUnderEditing: baseUnderEditing,
      totalAwaitingPublication: baseAwaitingPublication,
      returnedForRevision: baseReturnedForRevision,
      totalPending: basePending,
      totalRegisteredAuthors: baseRegisteredAuthors,
      totalPublishedAuthors: basePublishedAuthors,
      totalActiveAuthors: baseActiveAuthors,
      totalFirstTimeAuthors: baseFirstTimeAuthors,
      totalReturningAuthors: baseReturningAuthors,
      authorsWithMultiplePublications: baseMultiPubAuthors,
      dailySubmissionsToday: baseDailyToday,
      weeklySubmissions: baseWeeklySub,
      monthlySubmissions: baseMonthlySub,
      weeklyPublications: baseWeeklyPub,
      monthlyPublications: baseMonthlyPub,
      monthlyRejections: baseMonthlyRej,
      monthlyNewAuthors: baseMonthlyNewAuthors,
      prevMonthSubmissions: basePrevMonthSub,
      prevWeekSubmissions: basePrevWeekSub,
      monthlyTarget: baseMonthlyTarget,
      catPoems: catStats.get('Poems')!.submitted,
      catShortStories: catStats.get('Short Stories')!.submitted,
      catArticles: catStats.get('Articles')!.submitted,
      catEssays: catStats.get('Essays')!.submitted,
      catBookReviews: catStats.get('Book Reviews')!.submitted,
      catReflections: catStats.get('Reflections')!.submitted,
      catExperiences: catStats.get('Experiences')!.submitted,
      catOtherCreative: catStats.get('Other Creative Writings')!.submitted,
      institutionsCount: baseInstitutionsCount,
      districtsCount: baseDistrictsCount,
      ageBelow10: autoAgeBelow10,
      age10To12: autoAge10To12,
      age13To15: autoAge13To15,
      age16To17: autoAge16To17,
      totalReviewed: baseReviewed,
      totalEdited: baseEdited,
      pendingWorkload: basePendingWorkload,
      weeklyProductivity: baseWeeklyProductivity,
      overdueWritings: baseOverdueWritings,
      rejGrammarLanguage: autoRej.grammarLanguage,
      rejPlagiarism: autoRej.plagiarism,
      rejAiGenerated: autoRej.aiGenerated,
      rejIncomplete: autoRej.incomplete,
      rejLackOfOriginality: autoRej.lackOfOriginality,
      rejAgeEligibility: autoRej.ageEligibility,
      rejGuidelineViolation: autoRej.guidelineViolations,
      rejInsufficientQuality: autoRej.insufficientQuality,
    },
    overall: {
      totalSubmitted,
      totalPublished,
      totalSelected,
      totalRejected,
      totalUnderReview,
      totalUnderEditing,
      totalAwaitingPublication,
      totalReturnedForRevision,
      totalResubmitted,
      totalPending,
    },
    authors: {
      totalRegistered: totalRegisteredAuthors,
      totalPublishedAuthors,
      totalActiveAuthors,
      totalFirstTimeAuthors,
      totalReturningAuthors,
      authorsWithMultiplePublications,
      avgWritingsPerAuthor,
      top10Contributors,
    },
    timeBased: {
      dailySubmissionsToday,
      dailySubmissionsAvg,
      weeklySubmissions,
      monthlySubmissions,
      weeklyPublications,
      monthlyPublications,
      monthlyRejections,
      monthlyNewAuthors,
      monthOnMonthGrowthPct,
      highestSubmissionMonth,
      highestPublicationWeek,
      prevMonthSubmissions,
      prevMonthPublications: basePrevMonthPub,
      prevWeekSubmissions,
      prevWeekPublications: basePrevWeekPub,
      monthlyTrend: last6Months.map((m) => ({
        month: m.label,
        submitted: m.submitted,
        published: m.published,
        rejected: m.rejected,
      })),
    },
    categories: {
      poems: catBreakdown.find((c) => c.name === 'Poems')!.submitted,
      shortStories: catBreakdown.find((c) => c.name === 'Short Stories')!.submitted,
      articles: catBreakdown.find((c) => c.name === 'Articles')!.submitted,
      essays: catBreakdown.find((c) => c.name === 'Essays')!.submitted,
      bookReviews: catBreakdown.find((c) => c.name === 'Book Reviews')!.submitted,
      reflections: catBreakdown.find((c) => c.name === 'Reflections')!.submitted,
      experiences: catBreakdown.find((c) => c.name === 'Experiences')!.submitted,
      otherCreative: catBreakdown.find((c) => c.name === 'Other Creative Writings')!.submitted,
      mostPopularCategory,
      breakdown: catBreakdown,
    },
    geographical: {
      districts: districtsArr,
      states: statesArr,
      countries: countriesArr,
      institutions: institutionsArr,
      institutionsCount,
      districtsCount,
    },
    ageWise: {
      below10,
      age10To12,
      age13To15,
      age16To17,
      averageAge,
      youngestPublishedAuthor,
    },
    editorial: {
      totalReviewed,
      totalEdited,
      avgReviewTime,
      avgEditingTime,
      avgPublicationTime,
      editorStats,
      pendingWorkload: pendingEditorialWorkload,
      weeklyProductivity,
      overdueWritings,
    },
    percentages: {
      selectionRate,
      rejectionRate,
      publicationRate,
      pendingRate,
      resubmissionRate,
      authorRetentionRate,
      submissionGrowthRate: monthOnMonthGrowthPct,
      publicationGrowthRate: pubGrowthPct,
      editorialCompletionRate,
    },
    engagement: {
      totalViews,
      uniqueReaders,
      avgViewsPerWriting,
      mostReadWritings: manual.mostReadWritings.trim() || 'N/A',
      mostReadCategory: manual.mostReadCategory.trim() || mostPopularCategory,
      totalLikes,
      totalComments,
      totalShares,
      avgReadingTime,
    },
    rejection,
    literaryOutput: {
      totalWordsSubmitted,
      totalWordsPublished,
      avgWordCountPerWriting,
      longestPublishedWriting: manual.longestPublishedWriting.trim() || 'N/A',
      shortestPublishedWriting: manual.shortestPublishedWriting.trim() || 'N/A',
      totalCollections: parseIntOrZero(manual.totalCreativeCollections),
      totalFeatured: parseIntOrZero(manual.totalFeaturedWritings),
    },
    comparative: {
      submittedVsPublished: { submitted: totalSubmitted, published: totalPublished, pct: publicationRate },
      selectedVsRejected: { selected: totalSelected, rejected: totalRejected },
      completedVsPending: { completed: totalCompleted, pending: pendingEditorialWorkload },
      newVsReturningAuthors: { newAuthors: totalFirstTimeAuthors, returningAuthors: totalReturningAuthors },
      monthlyTargetVsAchievement: {
        target: monthlyTarget,
        achieved: monthlyPublications,
        pct: monthlyAchievementPct,
      },
      prevMonthVsCurrentMonth: {
        prev: prevMonthSubmissions,
        current: monthlySubmissions,
        growthPct: monthOnMonthGrowthPct,
      },
      prevWeekVsCurrentWeek: {
        prev: prevWeekSubmissions,
        current: weeklySubmissions,
        growthPct: weekGrowthPct,
      },
      categorySubmissionVsPublication: catBreakdown.map((c) => ({
        category: c.name,
        submitted: c.submitted,
        published: c.published,
        ratePct: c.submitted > 0 ? Math.round((c.published / c.submitted) * 100) : 0,
      })),
    },
  };
}

function districtsCountFromMap(map: Map<string, number>): number {
  return map.size;
}

// =============================================================================
// VECTOR SVG CHART BUILDERS FOR PRINT-PERFECT EXECUTIVE PDF REPORT
// =============================================================================

function buildSvgHorizontalBars(
  items: Array<{ label: string; value: number; color: string; suffix?: string }>,
  width = 520
): string {
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  const rowH = 22;
  const labelW = 148;
  const valW = 58;
  const barMaxW = Math.max(80, width - labelW - valW - 14);
  const height = Math.max(30, items.length * rowH + 8);

  const bars = items
    .map((item, idx) => {
      const y = idx * rowH + 4;
      const bw = Math.max(item.value > 0 ? 4 : 0, Math.round((item.value / maxVal) * barMaxW));
      const shortLbl = item.label.length > 22 ? item.label.slice(0, 21) + '…' : item.label;
      return `
        <text x="${labelW - 8}" y="${y + 13}" text-anchor="end" font-size="9.5" font-weight="600" fill="#334155">${escapeHtml(shortLbl)}</text>
        <rect x="${labelW}" y="${y + 3}" width="${barMaxW}" height="13" rx="4" fill="#f1f5f9" />
        <rect x="${labelW}" y="${y + 3}" width="${bw}" height="13" rx="4" fill="${item.color}" />
        <text x="${labelW + barMaxW + 8}" y="${y + 13}" text-anchor="start" font-size="9.5" font-weight="800" font-family="monospace" fill="#0f172a">${item.value.toLocaleString('en-IN')}${item.suffix || ''}</text>
      `;
    })
    .join('');

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" style="display:block;max-height:${height}px;">${bars}</svg>`;
}

function buildSvgGroupedColumnChart(
  items: Array<{ label: string; a: number; b: number }>,
  legendA: { name: string; color: string },
  legendB: { name: string; color: string },
  width = 540,
  height = 155
): string {
  const padL = 30;
  const padR = 12;
  const padT = 22;
  const padB = 34;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;
  const maxVal = Math.max(1, ...items.flatMap((i) => [i.a, i.b]));
  const slotW = chartW / Math.max(1, items.length);
  const barW = Math.max(6, Math.min(18, (slotW - 10) / 2));

  const gridLines = [0, 0.5, 1]
    .map((ratio) => {
      const y = padT + chartH - ratio * chartH;
      const lbl = Math.round(maxVal * ratio);
      return `
        <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3,3" />
        <text x="${padL - 5}" y="${y + 3}" text-anchor="end" font-size="8" fill="#64748b">${lbl}</text>
      `;
    })
    .join('');

  const cols = items
    .map((item, i) => {
      const cx = padL + i * slotW + slotW / 2;
      const hA = Math.round((item.a / maxVal) * chartH);
      const hB = Math.round((item.b / maxVal) * chartH);
      const shortLbl = item.label.length > 10 ? item.label.slice(0, 9) + '…' : item.label;
      return `
        <rect x="${cx - barW - 1.5}" y="${padT + chartH - hA}" width="${barW}" height="${hA}" rx="3" fill="${legendA.color}" />
        ${item.a > 0 ? `<text x="${cx - barW / 2 - 1.5}" y="${padT + chartH - hA - 3}" text-anchor="middle" font-size="7.5" font-weight="700" fill="#334155">${item.a}</text>` : ''}
        <rect x="${cx + 1.5}" y="${padT + chartH - hB}" width="${barW}" height="${hB}" rx="3" fill="${legendB.color}" />
        ${item.b > 0 ? `<text x="${cx + barW / 2 + 1.5}" y="${padT + chartH - hB - 3}" text-anchor="middle" font-size="7.5" font-weight="700" fill="#059669">${item.b}</text>` : ''}
        <text x="${cx}" y="${height - 14}" text-anchor="middle" font-size="8.5" font-weight="600" fill="#475569">${escapeHtml(shortLbl)}</text>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" width="100%" style="display:block;">
      <rect x="${width - 170}" y="4" width="8" height="8" rx="2" fill="${legendA.color}" />
      <text x="${width - 158}" y="11" font-size="8.5" font-weight="700" fill="#334155">${escapeHtml(legendA.name)}</text>
      <rect x="${width - 85}" y="4" width="8" height="8" rx="2" fill="${legendB.color}" />
      <text x="${width - 73}" y="11" font-size="8.5" font-weight="700" fill="#334155">${escapeHtml(legendB.name)}</text>
      ${gridLines}
      ${cols}
    </svg>
  `;
}

/**
 * Exports all 12 sections of the Writings Report to a structured Excel-compatible CSV
 */
export function exportWritingsReportToExcel(report: ComputedWritingsReport) {
  const rows: (string | number)[][] = [];

  rows.push(['CHROMADIARIES - COMPREHENSIVE WRITINGS & EDITORIAL REPORT']);
  rows.push(['Reporting Period', report.periodLabel]);
  rows.push(['Manual Input Mode', report.inputMode === 'add' ? 'Added to Existing Workspace Data' : 'Override / Custom Values']);
  rows.push(['Generated On', report.generatedAt]);
  rows.push([]);

  rows.push(['=== 1. OVERALL WRITING STATISTICS ===']);
  rows.push(['Metric', 'Count']);
  rows.push(['Total Writings Submitted', report.overall.totalSubmitted]);
  rows.push(['Total Writings Published', report.overall.totalPublished]);
  rows.push(['Total Writings Selected', report.overall.totalSelected]);
  rows.push(['Total Writings Rejected', report.overall.totalRejected]);
  rows.push(['Total Writings Under Review', report.overall.totalUnderReview]);
  rows.push(['Total Writings Under Editing', report.overall.totalUnderEditing]);
  rows.push(['Total Writings Awaiting Publication', report.overall.totalAwaitingPublication]);
  rows.push(['Total Writings Returned for Revision', report.overall.totalReturnedForRevision]);
  rows.push(['Total Resubmitted Writings', report.overall.totalResubmitted]);
  rows.push(['Total Pending Writings', report.overall.totalPending]);
  rows.push([]);

  rows.push(['=== 2. AUTHOR STATISTICS ===']);
  rows.push(['Metric', 'Value']);
  rows.push(['Total Registered Authors', report.authors.totalRegistered]);
  rows.push(['Total Published Authors', report.authors.totalPublishedAuthors]);
  rows.push(['Total Active Authors', report.authors.totalActiveAuthors]);
  rows.push(['Total First-time Authors', report.authors.totalFirstTimeAuthors]);
  rows.push(['Total Returning Authors', report.authors.totalReturningAuthors]);
  rows.push(['Authors with Multiple Publications', report.authors.authorsWithMultiplePublications]);
  rows.push(['Average Writings per Author', report.authors.avgWritingsPerAuthor]);
  rows.push([]);
  rows.push(['Top 10 Contributors', 'Submitted', 'Published', 'Rejected']);
  report.authors.top10Contributors.forEach((c, idx) => {
    rows.push([`${idx + 1}. ${c.name}`, c.submitted, c.published, c.rejected]);
  });
  rows.push([]);

  rows.push(['=== 3. TIME-BASED ANALYSIS ===']);
  rows.push(['Metric', 'Value']);
  rows.push(['Daily Submissions (Today)', report.timeBased.dailySubmissionsToday]);
  rows.push(['Daily Submissions (Average/Active Day)', report.timeBased.dailySubmissionsAvg]);
  rows.push(['Weekly Submissions', report.timeBased.weeklySubmissions]);
  rows.push(['Monthly Submissions', report.timeBased.monthlySubmissions]);
  rows.push(['Weekly Publications', report.timeBased.weeklyPublications]);
  rows.push(['Monthly Publications', report.timeBased.monthlyPublications]);
  rows.push(['Monthly Rejections', report.timeBased.monthlyRejections]);
  rows.push(['Monthly New Authors', report.timeBased.monthlyNewAuthors]);
  rows.push(['Month-on-Month Growth', `${report.timeBased.monthOnMonthGrowthPct}%`]);
  rows.push(['Highest Submission Month', report.timeBased.highestSubmissionMonth]);
  rows.push(['Highest Publication Week', report.timeBased.highestPublicationWeek]);
  rows.push([]);

  rows.push(['=== 4. CATEGORY-WISE ANALYSIS ===']);
  rows.push(['Most Popular Category', report.categories.mostPopularCategory]);
  rows.push(['Category', 'Submitted', 'Selected', 'Published', 'Rejected', 'Acceptance Rate']);
  report.categories.breakdown.forEach((c) => {
    rows.push([c.name, c.submitted, c.selected, c.published, c.rejected, `${c.acceptanceRatePct}%`]);
  });
  rows.push([]);

  rows.push(['=== 5. GEOGRAPHICAL ANALYSIS ===']);
  rows.push(['Number of Institutions Represented', report.geographical.institutionsCount]);
  rows.push(['Number of Districts Covered', report.geographical.districtsCount]);
  rows.push(['District-wise Submissions', report.geographical.districts.map((d) => `${d.name}: ${d.count}`).join(' | ') || 'N/A']);
  rows.push(['State-wise Submissions', report.geographical.states.map((s) => `${s.name}: ${s.count}`).join(' | ') || 'N/A']);
  rows.push(['Country-wise Submissions', report.geographical.countries.map((c) => `${c.name}: ${c.count}`).join(' | ') || 'N/A']);
  rows.push(['Institution-wise Submissions', report.geographical.institutions.map((i) => `${i.name}: ${i.count}`).join(' | ') || 'N/A']);
  rows.push([]);

  rows.push(['=== 6. AGE-WISE ANALYSIS ===']);
  rows.push(['Below 10 Years', report.ageWise.below10]);
  rows.push(['10–12 Years', report.ageWise.age10To12]);
  rows.push(['13–15 Years', report.ageWise.age13To15]);
  rows.push(['16–17 Years', report.ageWise.age16To17]);
  rows.push(['Average Author Age', report.ageWise.averageAge]);
  rows.push(['Youngest Published Author', report.ageWise.youngestPublishedAuthor]);
  rows.push([]);

  rows.push(['=== 7. EDITORIAL PERFORMANCE ===']);
  rows.push(['Total Writings Reviewed', report.editorial.totalReviewed]);
  rows.push(['Total Writings Edited', report.editorial.totalEdited]);
  rows.push(['Average Review Time', report.editorial.avgReviewTime]);
  rows.push(['Average Editing Time', report.editorial.avgEditingTime]);
  rows.push(['Average Publication Time', report.editorial.avgPublicationTime]);
  rows.push(['Pending Editorial Workload', report.editorial.pendingWorkload]);
  rows.push(['Weekly Editorial Productivity', report.editorial.weeklyProductivity]);
  rows.push(['Overdue Writings', report.editorial.overdueWritings]);
  rows.push(['Editor Name', 'Assigned', 'Published', 'Rejected', 'Completed', 'Pending', 'Completion Rate']);
  report.editorial.editorStats.forEach((ed) => {
    rows.push([ed.name, ed.assigned, ed.published, ed.rejected, ed.completed, ed.pending, `${ed.completionRatePct}%`]);
  });
  rows.push([]);

  rows.push(['=== 8. PERFORMANCE PERCENTAGES ===']);
  rows.push(['Selection Rate', `${report.percentages.selectionRate}%`]);
  rows.push(['Rejection Rate', `${report.percentages.rejectionRate}%`]);
  rows.push(['Publication Rate', `${report.percentages.publicationRate}%`]);
  rows.push(['Pending Rate', `${report.percentages.pendingRate}%`]);
  rows.push(['Resubmission Rate', `${report.percentages.resubmissionRate}%`]);
  rows.push(['Author Retention Rate', `${report.percentages.authorRetentionRate}%`]);
  rows.push(['Submission Growth Rate', `${report.percentages.submissionGrowthRate}%`]);
  rows.push(['Publication Growth Rate', `${report.percentages.publicationGrowthRate}%`]);
  rows.push(['Editorial Completion Rate', `${report.percentages.editorialCompletionRate}%`]);
  rows.push([]);

  rows.push(['=== 9. WRITING ENGAGEMENT ANALYTICS ===']);
  rows.push(['Total Writing Views', report.engagement.totalViews]);
  rows.push(['Total Unique Readers', report.engagement.uniqueReaders]);
  rows.push(['Average Views per Writing', report.engagement.avgViewsPerWriting]);
  rows.push(['Most Read Writings', report.engagement.mostReadWritings]);
  rows.push(['Most Read Category', report.engagement.mostReadCategory]);
  rows.push(['Total Likes', report.engagement.totalLikes]);
  rows.push(['Total Comments', report.engagement.totalComments]);
  rows.push(['Total Shares', report.engagement.totalShares]);
  rows.push(['Average Reading Time', report.engagement.avgReadingTime]);
  rows.push([]);

  rows.push(['=== 10. REJECTION ANALYSIS ===']);
  rows.push(['Grammar and Language Issues', report.rejection.grammarLanguage]);
  rows.push(['Plagiarism', report.rejection.plagiarism]);
  rows.push(['AI-generated Content', report.rejection.aiGenerated]);
  rows.push(['Incomplete Submissions', report.rejection.incomplete]);
  rows.push(['Lack of Originality', report.rejection.lackOfOriginality]);
  rows.push(['Age Eligibility Issues', report.rejection.ageEligibility]);
  rows.push(['Content Guideline Violations', report.rejection.guidelineViolations]);
  rows.push(['Insufficient Literary Quality', report.rejection.insufficientQuality]);
  rows.push([]);

  rows.push(['=== 11. LITERARY OUTPUT ===']);
  rows.push(['Total Words Submitted', report.literaryOutput.totalWordsSubmitted]);
  rows.push(['Total Words Published', report.literaryOutput.totalWordsPublished]);
  rows.push(['Average Word Count per Writing', report.literaryOutput.avgWordCountPerWriting]);
  rows.push(['Longest Published Writing', report.literaryOutput.longestPublishedWriting]);
  rows.push(['Shortest Published Writing', report.literaryOutput.shortestPublishedWriting]);
  rows.push(['Total Creative Writing Collections', report.literaryOutput.totalCollections]);
  rows.push(['Total Featured Writings', report.literaryOutput.totalFeatured]);
  rows.push([]);

  rows.push(['=== 12. COMPARATIVE ANALYSIS ===']);
  rows.push(['Submitted vs Published', `${report.comparative.submittedVsPublished.submitted} vs ${report.comparative.submittedVsPublished.published} (${report.comparative.submittedVsPublished.pct}%)`]);
  rows.push(['Selected vs Rejected', `${report.comparative.selectedVsRejected.selected} vs ${report.comparative.selectedVsRejected.rejected}`]);
  rows.push(['Completed vs Pending', `${report.comparative.completedVsPending.completed} vs ${report.comparative.completedVsPending.pending}`]);
  rows.push(['New Authors vs Returning Authors', `${report.comparative.newVsReturningAuthors.newAuthors} vs ${report.comparative.newVsReturningAuthors.returningAuthors}`]);
  rows.push(['Monthly Target vs Achievement', `${report.comparative.monthlyTargetVsAchievement.achieved} / ${report.comparative.monthlyTargetVsAchievement.target} (${report.comparative.monthlyTargetVsAchievement.pct}%)`]);
  rows.push(['Previous Month vs Current Month', `${report.comparative.prevMonthVsCurrentMonth.prev} vs ${report.comparative.prevMonthVsCurrentMonth.current} (${report.comparative.prevMonthVsCurrentMonth.growthPct}%)`]);
  rows.push(['Previous Week vs Current Week', `${report.comparative.prevWeekVsCurrentWeek.prev} vs ${report.comparative.prevWeekVsCurrentWeek.current} (${report.comparative.prevWeekVsCurrentWeek.growthPct}%)`]);
  rows.push(['Category', 'Submitted', 'Published', 'Publication Rate']);
  report.comparative.categorySubmissionVsPublication.forEach((c) => {
    rows.push([c.category, c.submitted, c.published, `${c.ratePct}%`]);
  });

  downloadExcelCsv(`ChromaDiaries_Writings_Report_${format(new Date(), 'yyyy-MM-dd')}`, rows);
}

/**
 * Generates and opens an executive printable PDF containing ALL 12 Writings Report sections
 * WITH embedded crisp vector SVG charts across every section
 */
export function exportWritingsReportToPdf(report: ComputedWritingsReport) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to download/print the Writings Report PDF.');
    return;
  }

  const kvRow = (label: string, value: string | number) => `
    <tr>
      <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; color: #334155; font-weight: 600;">${escapeHtml(label)}</td>
      <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace; font-weight: 800; color: #0f172a;">${escapeHtml(value)}</td>
    </tr>
  `;

  // Vector SVG Graphs for every section
  const overallChartSvg = buildSvgHorizontalBars([
    { label: 'Submitted', value: report.overall.totalSubmitted, color: '#0f172a' },
    { label: 'Selected', value: report.overall.totalSelected, color: '#3b82f6' },
    { label: 'Published', value: report.overall.totalPublished, color: '#10b981' },
    { label: 'Under Editing', value: report.overall.totalUnderEditing, color: '#6366f1' },
    { label: 'Under Review', value: report.overall.totalUnderReview, color: '#0ea5e9' },
    { label: 'Awaiting Pub.', value: report.overall.totalAwaitingPublication, color: '#8b5cf6' },
    { label: 'Pending', value: report.overall.totalPending, color: '#f59e0b' },
    { label: 'Rejected', value: report.overall.totalRejected, color: '#ef4444' },
  ]);

  const authorsChartSvg = buildSvgHorizontalBars([
    { label: 'Registered Authors', value: report.authors.totalRegistered, color: '#2563eb' },
    { label: 'Active Authors', value: report.authors.totalActiveAuthors, color: '#0ea5e9' },
    { label: 'Published Authors', value: report.authors.totalPublishedAuthors, color: '#10b981' },
    { label: 'First-time Authors', value: report.authors.totalFirstTimeAuthors, color: '#8b5cf6' },
    { label: 'Returning Authors', value: report.authors.totalReturningAuthors, color: '#f59e0b' },
    { label: 'Multi-Published', value: report.authors.authorsWithMultiplePublications, color: '#059669' },
  ]);

  const trendChartSvg = buildSvgGroupedColumnChart(
    report.timeBased.monthlyTrend.map((m) => ({ label: m.month, a: m.submitted, b: m.published })),
    { name: 'Submitted', color: '#3b82f6' },
    { name: 'Published', color: '#10b981' }
  );

  const categoryChartSvg = buildSvgGroupedColumnChart(
    report.categories.breakdown.map((c) => ({ label: c.name, a: c.submitted, b: c.published })),
    { name: 'Submitted', color: '#6366f1' },
    { name: 'Published', color: '#10b981' }
  );

  const geoChartSvg =
    report.geographical.districts.length > 0
      ? buildSvgHorizontalBars(
          report.geographical.districts.slice(0, 8).map((d) => ({ label: d.name, value: d.count, color: '#0ea5e9' }))
        )
      : buildSvgHorizontalBars([
          { label: 'Districts Covered', value: report.geographical.districtsCount, color: '#0ea5e9' },
          { label: 'Institutions', value: report.geographical.institutionsCount, color: '#10b981' },
        ]);

  const ageChartSvg = buildSvgHorizontalBars([
    { label: 'Below 10 Years', value: report.ageWise.below10, color: '#ec4899' },
    { label: '10–12 Years', value: report.ageWise.age10To12, color: '#8b5cf6' },
    { label: '13–15 Years', value: report.ageWise.age13To15, color: '#3b82f6' },
    { label: '16–17 Years', value: report.ageWise.age16To17, color: '#10b981' },
  ]);

  const editorChartSvg =
    report.editorial.editorStats.length > 0
      ? buildSvgGroupedColumnChart(
          report.editorial.editorStats.slice(0, 8).map((e) => ({ label: e.name.split(' ')[0], a: e.assigned, b: e.completed })),
          { name: 'Assigned', color: '#94a3b8' },
          { name: 'Completed', color: '#10b981' }
        )
      : '';

  const pctChartSvg = buildSvgHorizontalBars([
    { label: 'Selection Rate', value: report.percentages.selectionRate, color: '#3b82f6', suffix: '%' },
    { label: 'Publication Rate', value: report.percentages.publicationRate, color: '#10b981', suffix: '%' },
    { label: 'Editorial Completion', value: report.percentages.editorialCompletionRate, color: '#059669', suffix: '%' },
    { label: 'Author Retention', value: report.percentages.authorRetentionRate, color: '#8b5cf6', suffix: '%' },
    { label: 'Pending Rate', value: report.percentages.pendingRate, color: '#f59e0b', suffix: '%' },
    { label: 'Rejection Rate', value: report.percentages.rejectionRate, color: '#ef4444', suffix: '%' },
    { label: 'Resubmission Rate', value: report.percentages.resubmissionRate, color: '#0ea5e9', suffix: '%' },
  ]);

  const engagementChartSvg = buildSvgHorizontalBars([
    { label: 'Total Views', value: report.engagement.totalViews, color: '#0284c7' },
    { label: 'Unique Readers', value: report.engagement.uniqueReaders, color: '#0ea5e9' },
    { label: 'Total Likes', value: report.engagement.totalLikes, color: '#ec4899' },
    { label: 'Total Comments', value: report.engagement.totalComments, color: '#8b5cf6' },
    { label: 'Total Shares', value: report.engagement.totalShares, color: '#10b981' },
  ]);

  const rejectionChartSvg = buildSvgHorizontalBars([
    { label: 'Grammar & Language', value: report.rejection.grammarLanguage, color: '#f59e0b' },
    { label: 'Plagiarism', value: report.rejection.plagiarism, color: '#ef4444' },
    { label: 'AI-generated Content', value: report.rejection.aiGenerated, color: '#dc2626' },
    { label: 'Incomplete', value: report.rejection.incomplete, color: '#fb923c' },
    { label: 'Lack of Originality', value: report.rejection.lackOfOriginality, color: '#a855f7' },
    { label: 'Age Eligibility', value: report.rejection.ageEligibility, color: '#64748b' },
    { label: 'Guideline Violations', value: report.rejection.guidelineViolations, color: '#e11d48' },
    { label: 'Literary Quality', value: report.rejection.insufficientQuality, color: '#f43f5e' },
  ]);

  const literaryChartSvg = buildSvgHorizontalBars([
    { label: 'Words Submitted', value: report.literaryOutput.totalWordsSubmitted, color: '#6366f1' },
    { label: 'Words Published', value: report.literaryOutput.totalWordsPublished, color: '#10b981' },
    { label: 'Avg Words / Writing', value: report.literaryOutput.avgWordCountPerWriting, color: '#0ea5e9' },
  ]);

  const comparativeChartSvg = buildSvgGroupedColumnChart(
    [
      { label: 'Sub vs Pub', a: report.comparative.submittedVsPublished.submitted, b: report.comparative.submittedVsPublished.published },
      { label: 'Sel vs Rej', a: report.comparative.selectedVsRejected.selected, b: report.comparative.selectedVsRejected.rejected },
      { label: 'Done vs Pend', a: report.comparative.completedVsPending.completed, b: report.comparative.completedVsPending.pending },
      { label: 'New vs Ret', a: report.comparative.newVsReturningAuthors.newAuthors, b: report.comparative.newVsReturningAuthors.returningAuthors },
      { label: 'Target vs Ach', a: report.comparative.monthlyTargetVsAchievement.target, b: report.comparative.monthlyTargetVsAchievement.achieved },
    ],
    { name: 'Metric A', color: '#475569' },
    { name: 'Metric B', color: '#10b981' }
  );

  const top10Html =
    report.authors.top10Contributors.length === 0
      ? `<tr><td colspan="4" style="padding: 8px 10px; text-align: center; color: #94a3b8;">No contributor records yet.</td></tr>`
      : report.authors.top10Contributors
          .map(
            (c, i) => `
          <tr>
            <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 700;">#${i + 1} ${escapeHtml(c.name)}</td>
            <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace;">${c.submitted}</td>
            <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace; color: #059669; font-weight: 700;">${c.published}</td>
            <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace; color: #e11d48;">${c.rejected}</td>
          </tr>`
          )
          .join('');

  const categoryRowsHtml = report.categories.breakdown
    .map(
      (c) => `
      <tr>
        <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 700;">${escapeHtml(c.name)}</td>
        <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace;">${c.submitted}</td>
        <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace;">${c.selected}</td>
        <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace; color: #059669; font-weight: 700;">${c.published}</td>
        <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace; color: #e11d48;">${c.rejected}</td>
        <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace; font-weight: 800;">${c.acceptanceRatePct}%</td>
      </tr>`
    )
    .join('');

  const editorRowsHtml =
    report.editorial.editorStats.length === 0
      ? `<tr><td colspan="6" style="padding: 8px 10px; text-align: center; color: #94a3b8;">No editor records found.</td></tr>`
      : report.editorial.editorStats
          .map(
            (ed) => `
          <tr>
            <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 700;">${escapeHtml(ed.name)}</td>
            <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace;">${ed.assigned}</td>
            <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace; color: #059669; font-weight: 700;">${ed.published}</td>
            <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace; color: #e11d48;">${ed.rejected}</td>
            <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: center; font-family: monospace; font-weight: 700;">${ed.completed}</td>
            <td style="padding: 5.5px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace; font-weight: 800;">${ed.completionRatePct}%</td>
          </tr>`
          )
          .join('');

  const fmtList = (arr: Array<{ name: string; count: number }>) =>
    arr.length > 0 ? arr.map((x) => `${x.name} (${x.count})`).join(', ') : 'N/A';

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>ChromaDiaries Writings &amp; Editorial Report</title>
        <style>
          @page { size: A4 portrait; margin: 11mm; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; box-sizing: border-box; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 10px; font-size: 10px; line-height: 1.4; background: #fff; }
          .hero { background: linear-gradient(135deg, #0f172a 0%, #064e3b 100%); color: #fff; border-radius: 14px; padding: 16px 20px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }
          .hero-title { font-size: 18px; font-weight: 900; letter-spacing: -0.3px; }
          .hero-sub { font-size: 10px; color: #a7f3d0; margin-top: 2px; font-weight: 600; }
          .kpi-strip { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
          .kpi { background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 9px 10px; text-align: center; }
          .kpi-l { font-size: 8.5px; text-transform: uppercase; font-weight: 800; color: #64748b; letter-spacing: 0.4px; }
          .kpi-v { font-size: 18px; font-weight: 900; margin-top: 2px; font-family: monospace; }
          .sec { margin-bottom: 14px; page-break-inside: avoid; border: 1.2px solid #cbd5e1; border-radius: 11px; overflow: hidden; background: #fff; }
          .sec-title { background: #0f172a; color: #fff; padding: 7px 12px; font-size: 10.5px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; display: flex; justify-content: space-between; align-items: center; }
          .chart-box { padding: 10px 12px; background: #fafafa; border-bottom: 1px solid #e2e8f0; }
          .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
          table { width: 100%; border-collapse: collapse; }
          th { background: #f1f5f9; color: #334155; padding: 6px 10px; text-align: left; font-size: 9px; text-transform: uppercase; border-bottom: 1px solid #cbd5e1; }
          th.c { text-align: center; }
          th.r { text-align: right; }
        </style>
      </head>
      <body>
        <div class="hero">
          <div style="display: flex; align-items: center; gap: 14px;">
            <div style="background: #fff; padding: 5px 10px; border-radius: 10px;">
              <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 36px; max-width: 145px; object-fit: contain; display: block;" />
            </div>
            <div>
              <div class="hero-title">Writings &amp; Editorial Analytics Report</div>
              <div class="hero-sub">Official 12-Section Visual Performance &amp; Literary Audit</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 9.5px; color: #e2e8f0;">
            <div>Period: <strong style="color:#fff;">${escapeHtml(report.periodLabel)}</strong></div>
            <div>Generated: <strong style="color:#fff;">${escapeHtml(report.generatedAt)}</strong></div>
            <div style="color:#a7f3d0; font-weight:700;">www.chromadiaries.in</div>
          </div>
        </div>

        <div class="kpi-strip">
          <div class="kpi"><div class="kpi-l">Total Submitted</div><div class="kpi-v" style="color:#0f172a;">${report.overall.totalSubmitted.toLocaleString('en-IN')}</div></div>
          <div class="kpi"><div class="kpi-l">Total Published</div><div class="kpi-v" style="color:#059669;">${report.overall.totalPublished.toLocaleString('en-IN')}</div></div>
          <div class="kpi"><div class="kpi-l">Registered Authors</div><div class="kpi-v" style="color:#2563eb;">${report.authors.totalRegistered.toLocaleString('en-IN')}</div></div>
          <div class="kpi"><div class="kpi-l">Publication Rate</div><div class="kpi-v" style="color:#7c3aed;">${report.percentages.publicationRate}%</div></div>
        </div>

        <div class="sec">
          <div class="sec-title"><span>1. Overall Writing Statistics</span><span>Pipeline Breakdown</span></div>
          <div class="chart-box">${overallChartSvg}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;">
            <table style="border-right:1px solid #e2e8f0;"><tbody>
              ${kvRow('Total Writings Submitted', report.overall.totalSubmitted)}
              ${kvRow('Total Writings Published', report.overall.totalPublished)}
              ${kvRow('Total Writings Selected', report.overall.totalSelected)}
              ${kvRow('Total Writings Rejected', report.overall.totalRejected)}
              ${kvRow('Total Writings Under Review', report.overall.totalUnderReview)}
            </tbody></table>
            <table><tbody>
              ${kvRow('Total Writings Under Editing', report.overall.totalUnderEditing)}
              ${kvRow('Total Writings Awaiting Publication', report.overall.totalAwaitingPublication)}
              ${kvRow('Total Writings Returned for Revision', report.overall.totalReturnedForRevision)}
              ${kvRow('Total Resubmitted Writings', report.overall.totalResubmitted)}
              ${kvRow('Total Pending Writings', report.overall.totalPending)}
            </tbody></table>
          </div>
        </div>

        <div class="sec">
          <div class="sec-title"><span>2. Author Statistics &amp; Top 10 Contributors</span><span>Avg ${report.authors.avgWritingsPerAuthor} / Author</span></div>
          <div class="chart-box">${authorsChartSvg}</div>
          <table><tbody>
            ${kvRow('Total Registered Authors', report.authors.totalRegistered)}
            ${kvRow('Total Published Authors', report.authors.totalPublishedAuthors)}
            ${kvRow('Total Active Authors', report.authors.totalActiveAuthors)}
            ${kvRow('Total First-time Authors', report.authors.totalFirstTimeAuthors)}
            ${kvRow('Total Returning Authors', report.authors.totalReturningAuthors)}
            ${kvRow('Authors with Multiple Publications', report.authors.authorsWithMultiplePublications)}
            ${kvRow('Average Writings per Author', report.authors.avgWritingsPerAuthor)}
          </tbody></table>
          <table>
            <thead><tr><th>Top 10 Contributors</th><th class="c">Submitted</th><th class="c">Published</th><th class="c">Rejected</th></tr></thead>
            <tbody>${top10Html}</tbody>
          </table>
        </div>

        <div class="sec">
          <div class="sec-title"><span>3. Time-based Analysis (6-Month Trend)</span><span>MoM Growth: ${report.timeBased.monthOnMonthGrowthPct}%</span></div>
          <div class="chart-box">${trendChartSvg}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;">
            <table style="border-right:1px solid #e2e8f0;"><tbody>
              ${kvRow('Daily Submissions (Today / Avg)', `${report.timeBased.dailySubmissionsToday} / ${report.timeBased.dailySubmissionsAvg}`)}
              ${kvRow('Weekly Submissions', report.timeBased.weeklySubmissions)}
              ${kvRow('Monthly Submissions', report.timeBased.monthlySubmissions)}
              ${kvRow('Weekly Publications', report.timeBased.weeklyPublications)}
              ${kvRow('Monthly Publications', report.timeBased.monthlyPublications)}
            </tbody></table>
            <table><tbody>
              ${kvRow('Monthly Rejections', report.timeBased.monthlyRejections)}
              ${kvRow('Monthly New Authors', report.timeBased.monthlyNewAuthors)}
              ${kvRow('Month-on-Month Growth', `${report.timeBased.monthOnMonthGrowthPct}%`)}
              ${kvRow('Highest Submission Month', report.timeBased.highestSubmissionMonth)}
              ${kvRow('Highest Publication Week', report.timeBased.highestPublicationWeek)}
            </tbody></table>
          </div>
        </div>

        <div class="sec">
          <div class="sec-title"><span>4. Category-wise Analysis</span><span>Most Popular: ${escapeHtml(report.categories.mostPopularCategory)}</span></div>
          <div class="chart-box">${categoryChartSvg}</div>
          <table>
            <thead><tr><th>Category</th><th class="c">Submitted</th><th class="c">Selected</th><th class="c">Published</th><th class="c">Rejected</th><th class="r">Acceptance Rate</th></tr></thead>
            <tbody>${categoryRowsHtml}</tbody>
          </table>
        </div>

        <div class="grid-2">
          <div class="sec" style="margin-bottom:0;">
            <div class="sec-title"><span>5. Geographical Analysis</span></div>
            <div class="chart-box">${geoChartSvg}</div>
            <table><tbody>
              ${kvRow('Institutions Represented', report.geographical.institutionsCount)}
              ${kvRow('Districts Covered', report.geographical.districtsCount)}
              ${kvRow('District-wise', fmtList(report.geographical.districts))}
              ${kvRow('State-wise', fmtList(report.geographical.states))}
              ${kvRow('Country-wise', fmtList(report.geographical.countries))}
              ${kvRow('Institution-wise', fmtList(report.geographical.institutions))}
            </tbody></table>
          </div>

          <div class="sec" style="margin-bottom:0;">
            <div class="sec-title"><span>6. Age-wise Analysis</span></div>
            <div class="chart-box">${ageChartSvg}</div>
            <table><tbody>
              ${kvRow('Below 10 Years', report.ageWise.below10)}
              ${kvRow('10–12 Years', report.ageWise.age10To12)}
              ${kvRow('13–15 Years', report.ageWise.age13To15)}
              ${kvRow('16–17 Years', report.ageWise.age16To17)}
              ${kvRow('Average Author Age', report.ageWise.averageAge)}
              ${kvRow('Youngest Published Author', report.ageWise.youngestPublishedAuthor)}
            </tbody></table>
          </div>
        </div>

        <div class="sec">
          <div class="sec-title"><span>7. Editorial Performance</span><span>Completion: ${report.percentages.editorialCompletionRate}%</span></div>
          ${editorChartSvg ? `<div class="chart-box">${editorChartSvg}</div>` : ''}
          <div style="display:grid;grid-template-columns:1fr 1fr;">
            <table style="border-right:1px solid #e2e8f0;"><tbody>
              ${kvRow('Total Writings Reviewed', report.editorial.totalReviewed)}
              ${kvRow('Total Writings Edited', report.editorial.totalEdited)}
              ${kvRow('Average Review Time', report.editorial.avgReviewTime)}
              ${kvRow('Average Editing Time', report.editorial.avgEditingTime)}
            </tbody></table>
            <table><tbody>
              ${kvRow('Average Publication Time', report.editorial.avgPublicationTime)}
              ${kvRow('Pending Editorial Workload', report.editorial.pendingWorkload)}
              ${kvRow('Weekly Editorial Productivity', report.editorial.weeklyProductivity)}
              ${kvRow('Overdue Writings', report.editorial.overdueWritings)}
            </tbody></table>
          </div>
          <table>
            <thead><tr><th>Editor</th><th class="c">Assigned</th><th class="c">Published</th><th class="c">Rejected</th><th class="c">Completed</th><th class="r">Completion Rate</th></tr></thead>
            <tbody>${editorRowsHtml}</tbody>
          </table>
        </div>

        <div class="sec">
          <div class="sec-title"><span>8. Performance Percentages</span><span>Rate Visuals</span></div>
          <div class="chart-box">${pctChartSvg}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;">
            <table style="border-right:1px solid #e2e8f0;"><tbody>
              ${kvRow('Selection Rate', `${report.percentages.selectionRate}%`)}
              ${kvRow('Rejection Rate', `${report.percentages.rejectionRate}%`)}
              ${kvRow('Publication Rate', `${report.percentages.publicationRate}%`)}
              ${kvRow('Pending Rate', `${report.percentages.pendingRate}%`)}
              ${kvRow('Resubmission Rate', `${report.percentages.resubmissionRate}%`)}
            </tbody></table>
            <table><tbody>
              ${kvRow('Author Retention Rate', `${report.percentages.authorRetentionRate}%`)}
              ${kvRow('Submission Growth Rate', `${report.percentages.submissionGrowthRate}%`)}
              ${kvRow('Publication Growth Rate', `${report.percentages.publicationGrowthRate}%`)}
              ${kvRow('Editorial Completion Rate', `${report.percentages.editorialCompletionRate}%`)}
            </tbody></table>
          </div>
        </div>

        <div class="grid-2">
          <div class="sec" style="margin-bottom:0;">
            <div class="sec-title"><span>9. Writing Engagement Analytics</span></div>
            <div class="chart-box">${engagementChartSvg}</div>
            <table><tbody>
              ${kvRow('Total Writing Views', report.engagement.totalViews.toLocaleString('en-IN'))}
              ${kvRow('Total Unique Readers', report.engagement.uniqueReaders.toLocaleString('en-IN'))}
              ${kvRow('Average Views per Writing', report.engagement.avgViewsPerWriting.toLocaleString('en-IN'))}
              ${kvRow('Most Read Writings', report.engagement.mostReadWritings)}
              ${kvRow('Most Read Category', report.engagement.mostReadCategory)}
              ${kvRow('Total Likes', report.engagement.totalLikes.toLocaleString('en-IN'))}
              ${kvRow('Total Comments', report.engagement.totalComments.toLocaleString('en-IN'))}
              ${kvRow('Total Shares', report.engagement.totalShares.toLocaleString('en-IN'))}
              ${kvRow('Average Reading Time', report.engagement.avgReadingTime)}
            </tbody></table>
          </div>

          <div class="sec" style="margin-bottom:0;">
            <div class="sec-title"><span>10. Rejection Analysis</span></div>
            <div class="chart-box">${rejectionChartSvg}</div>
            <table><tbody>
              ${kvRow('Grammar and Language Issues', report.rejection.grammarLanguage)}
              ${kvRow('Plagiarism', report.rejection.plagiarism)}
              ${kvRow('AI-generated Content', report.rejection.aiGenerated)}
              ${kvRow('Incomplete Submissions', report.rejection.incomplete)}
              ${kvRow('Lack of Originality', report.rejection.lackOfOriginality)}
              ${kvRow('Age Eligibility Issues', report.rejection.ageEligibility)}
              ${kvRow('Content Guideline Violations', report.rejection.guidelineViolations)}
              ${kvRow('Insufficient Literary Quality', report.rejection.insufficientQuality)}
            </tbody></table>
          </div>
        </div>

        <div class="sec">
          <div class="sec-title"><span>11. Literary Output</span></div>
          <div class="chart-box">${literaryChartSvg}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;">
            <table style="border-right:1px solid #e2e8f0;"><tbody>
              ${kvRow('Total Words Submitted', report.literaryOutput.totalWordsSubmitted.toLocaleString('en-IN'))}
              ${kvRow('Total Words Published', report.literaryOutput.totalWordsPublished.toLocaleString('en-IN'))}
              ${kvRow('Average Word Count / Writing', report.literaryOutput.avgWordCountPerWriting.toLocaleString('en-IN'))}
              ${kvRow('Total Creative Collections', report.literaryOutput.totalCollections)}
            </tbody></table>
            <table><tbody>
              ${kvRow('Longest Published Writing', report.literaryOutput.longestPublishedWriting)}
              ${kvRow('Shortest Published Writing', report.literaryOutput.shortestPublishedWriting)}
              ${kvRow('Total Featured Writings', report.literaryOutput.totalFeatured)}
            </tbody></table>
          </div>
        </div>

        <div class="sec">
          <div class="sec-title"><span>12. Comparative Analysis</span><span>Side-by-Side Benchmarks</span></div>
          <div class="chart-box">${comparativeChartSvg}</div>
          <table><tbody>
            ${kvRow('Submitted vs Published', `${report.comparative.submittedVsPublished.submitted} vs ${report.comparative.submittedVsPublished.published} (${report.comparative.submittedVsPublished.pct}%)`)}
            ${kvRow('Selected vs Rejected', `${report.comparative.selectedVsRejected.selected} vs ${report.comparative.selectedVsRejected.rejected}`)}
            ${kvRow('Completed vs Pending', `${report.comparative.completedVsPending.completed} vs ${report.comparative.completedVsPending.pending}`)}
            ${kvRow('New Authors vs Returning Authors', `${report.comparative.newVsReturningAuthors.newAuthors} vs ${report.comparative.newVsReturningAuthors.returningAuthors}`)}
            ${kvRow('Monthly Target vs Achievement', `${report.comparative.monthlyTargetVsAchievement.achieved} / ${report.comparative.monthlyTargetVsAchievement.target} (${report.comparative.monthlyTargetVsAchievement.pct}%)`)}
            ${kvRow('Previous Month vs Current Month', `${report.comparative.prevMonthVsCurrentMonth.prev} vs ${report.comparative.prevMonthVsCurrentMonth.current} (${report.comparative.prevMonthVsCurrentMonth.growthPct}%)`)}
            ${kvRow('Previous Week vs Current Week', `${report.comparative.prevWeekVsCurrentWeek.prev} vs ${report.comparative.prevWeekVsCurrentWeek.current} (${report.comparative.prevWeekVsCurrentWeek.growthPct}%)`)}
          </tbody></table>
        </div>

        <div style="margin-top: 20px; padding-top: 12px; border-top: 1.5px solid #cbd5e1; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
          <div style="font-size: 9px; color: #64748b;">
            <div style="font-weight:700; color:#0f172a;">ChromaDiaries Editorial &amp; Analytics Division</div>
            <div>Official 12-Section Visual Writings Report • www.chromadiaries.in</div>
          </div>
          <div style="text-align: center; min-width: 185px;">
            <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 48px; max-width: 150px; object-fit: contain; margin: 0 auto 3px auto; display: block;" />
            <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 800; color: #0f172a;">Naseef Ugrapuram</div>
            <div style="font-size: 9px; font-weight: 600; color: #334155;">General Manager (GM)</div>
            <div style="font-size: 8px; color: #64748b;">Authorized Signatory • Editorial Governance</div>
          </div>
        </div>

        <script>window.onload = function() { window.print(); };</script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}
