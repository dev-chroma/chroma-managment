'use client';

import React, { useState, useMemo } from 'react';
import { useData } from '@/lib/context/data-context';
import { useAuth } from '@/lib/context/auth-context';
import {
  computeWritingsReportData,
  exportWritingsReportToPdf,
  exportWritingsReportToExcel,
  EMPTY_WRITINGS_MANUAL_INPUT,
  WritingsReportManualInput,
  ReportInputMode,
} from '@/lib/services/writings-report-service';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  FileText,
  Printer,
  FileSpreadsheet,
  SlidersHorizontal,
  X,
  BookOpen,
  Users,
  Clock,
  Tag,
  MapPin,
  Sparkles,
  Award,
  TrendingUp,
  Eye,
  AlertTriangle,
  Feather,
  Scale,
  RotateCcw,
  Download,
  Plus,
  Equal,
  BarChart3,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { format, isSameMonth, isSameYear, parseISO, subMonths } from 'date-fns';

const STORAGE_KEY_MANUAL = 'chromadiaries_writings_report_manual';

type ModalTab = 'overall' | 'authors_time' | 'cat_editorial' | 'geo_age' | 'engage_rej_out';

const CHART_TOOLTIP_STYLE = {
  backgroundColor: 'rgba(15, 23, 42, 0.94)',
  border: '1px solid rgba(148, 163, 184, 0.2)',
  borderRadius: '12px',
  fontSize: '11px',
  color: '#f8fafc',
  padding: '8px 10px',
};

export function WritingsReportBuilder() {
  const { departments, tasks, statuses, activityLogs, weeklyTargets, authors } = useData();
  const { allProfiles } = useAuth();

  const [periodMode, setPeriodMode] = useState<'all' | 'this_month' | 'last_month' | 'this_year' | 'custom'>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Modal state for editing/adding ALL report data
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<ModalTab>('overall');

  const [manual, setManual] = useState<WritingsReportManualInput>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(STORAGE_KEY_MANUAL);
      if (stored) {
        try {
          return { ...EMPTY_WRITINGS_MANUAL_INPUT, ...JSON.parse(stored) };
        } catch {}
      }
    }
    return EMPTY_WRITINGS_MANUAL_INPUT;
  });

  const updateManualField = <K extends keyof WritingsReportManualInput>(
    field: K,
    val: WritingsReportManualInput[K]
  ) => {
    setManual((prev) => {
      const updated = { ...prev, [field]: val };
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY_MANUAL, JSON.stringify(updated));
      }
      return updated;
    });
  };

  const handleResetManual = () => {
    setManual(EMPTY_WRITINGS_MANUAL_INPUT);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY_MANUAL);
    }
  };

  const activeManualFieldsCount = useMemo(() => {
    return (Object.keys(manual) as Array<keyof WritingsReportManualInput>).filter(
      (k) => k !== 'inputMode' && String(manual[k] || '').trim() !== ''
    ).length;
  }, [manual]);

  const editingDept = useMemo(
    () => departments.find((d) => d.slug === 'editing'),
    [departments]
  );

  const allEditingTasks = useMemo(() => {
    if (!editingDept) return [];
    return tasks.filter((t) => !t.is_archived && t.department_id === editingDept.id);
  }, [tasks, editingDept]);

  const filteredEditingTasks = useMemo(() => {
    const now = new Date();
    if (periodMode === 'all') return allEditingTasks;
    return allEditingTasks.filter((t) => {
      const dt = parseISO(t.created_at);
      if (periodMode === 'this_month') return isSameMonth(dt, now);
      if (periodMode === 'last_month') return isSameMonth(dt, subMonths(now, 1));
      if (periodMode === 'this_year') return isSameYear(dt, now);
      if (periodMode === 'custom') {
        const dStr = t.created_at.slice(0, 10);
        if (customStart && dStr < customStart) return false;
        if (customEnd && dStr > customEnd) return false;
        return true;
      }
      return true;
    });
  }, [allEditingTasks, periodMode, customStart, customEnd]);

  const periodLabel = useMemo(() => {
    const now = new Date();
    if (periodMode === 'this_month') return `This Month (${format(now, 'MMMM yyyy')})`;
    if (periodMode === 'last_month') return `Last Month (${format(subMonths(now, 1), 'MMMM yyyy')})`;
    if (periodMode === 'this_year') return `Year ${format(now, 'yyyy')}`;
    if (periodMode === 'custom') return `${customStart || 'Start'} to ${customEnd || 'Present'}`;
    return 'All Time';
  }, [periodMode, customStart, customEnd]);

  const editors = useMemo(() => {
    if (!editingDept) return [];
    return allProfiles.filter(
      (p) =>
        (p.system_role === 'member' || p.system_role === 'general_member') &&
        (p.department_id === editingDept.id || p.system_role === 'general_member')
    );
  }, [allProfiles, editingDept]);

  const weeklyTargetPerEditor = editingDept
    ? weeklyTargets[editingDept.id] || editingDept.default_weekly_target || 3
    : 3;

  const report = useMemo(
    () =>
      computeWritingsReportData({
        editingTasks: filteredEditingTasks,
        allEditingTasks,
        statuses,
        activityLogs,
        editors,
        savedAuthors: authors,
        weeklyTargetPerEditor,
        periodLabel,
        manual,
      }),
    [
      filteredEditingTasks,
      allEditingTasks,
      statuses,
      activityLogs,
      editors,
      authors,
      weeklyTargetPerEditor,
      periodLabel,
      manual,
    ]
  );

  // Chart datasets derived from the live + manual combined report
  const overallChartData = useMemo(
    () => [
      { name: 'Submitted', value: report.overall.totalSubmitted, color: '#0f172a' },
      { name: 'Selected', value: report.overall.totalSelected, color: '#6366f1' },
      { name: 'Published', value: report.overall.totalPublished, color: '#10b981' },
      { name: 'Editing', value: report.overall.totalUnderEditing, color: '#8b5cf6' },
      { name: 'Review', value: report.overall.totalUnderReview, color: '#3b82f6' },
      { name: 'Awaiting', value: report.overall.totalAwaitingPublication, color: '#06b6d4' },
      { name: 'Pending', value: report.overall.totalPending, color: '#f59e0b' },
      { name: 'Rejected', value: report.overall.totalRejected, color: '#ef4444' },
    ],
    [report.overall]
  );

  const authorPieData = useMemo(
    () => [
      { name: 'First-time', value: report.authors.totalFirstTimeAuthors, color: '#3b82f6' },
      { name: 'Returning', value: report.authors.totalReturningAuthors, color: '#10b981' },
      { name: 'Multi-Pub', value: report.authors.authorsWithMultiplePublications, color: '#8b5cf6' },
    ],
    [report.authors]
  );

  const authorBarData = useMemo(
    () => [
      { name: 'Registered', value: report.authors.totalRegistered, color: '#0f172a' },
      { name: 'Active', value: report.authors.totalActiveAuthors, color: '#3b82f6' },
      { name: 'Published', value: report.authors.totalPublishedAuthors, color: '#10b981' },
      { name: 'Returning', value: report.authors.totalReturningAuthors, color: '#8b5cf6' },
    ],
    [report.authors]
  );

  const geoChartData = useMemo(() => {
    if (report.geographical.districts.length > 0) {
      return report.geographical.districts.slice(0, 6).map((d) => ({
        name: d.name.length > 14 ? `${d.name.slice(0, 14)}…` : d.name,
        count: d.count,
      }));
    }
    if (report.geographical.institutions.length > 0) {
      return report.geographical.institutions.slice(0, 6).map((i) => ({
        name: i.name.length > 14 ? `${i.name.slice(0, 14)}…` : i.name,
        count: i.count,
      }));
    }
    return [
      { name: 'Districts', count: report.geographical.districtsCount },
      { name: 'Institutions', count: report.geographical.institutionsCount },
    ];
  }, [report.geographical]);

  const ageChartData = useMemo(
    () => [
      { name: '< 10 yrs', count: report.ageWise.below10, color: '#ec4899' },
      { name: '10–12 yrs', count: report.ageWise.age10To12, color: '#8b5cf6' },
      { name: '13–15 yrs', count: report.ageWise.age13To15, color: '#3b82f6' },
      { name: '16–17 yrs', count: report.ageWise.age16To17, color: '#10b981' },
    ],
    [report.ageWise]
  );

  const editorialChartData = useMemo(() => {
    if (report.editorial.editorStats.length > 0) {
      return report.editorial.editorStats.slice(0, 8).map((e) => ({
        name: e.name.split(' ')[0] || e.name,
        Assigned: e.assigned,
        Completed: e.completed,
        Pending: e.pending,
      }));
    }
    return [
      { name: 'Reviewed', Assigned: report.editorial.totalReviewed, Completed: report.editorial.totalReviewed, Pending: 0 },
      { name: 'Edited', Assigned: report.editorial.totalEdited, Completed: report.editorial.totalEdited, Pending: 0 },
      { name: 'Workload', Assigned: report.editorial.pendingWorkload, Completed: 0, Pending: report.editorial.pendingWorkload },
    ];
  }, [report.editorial]);

  const engagementChartData = useMemo(
    () => [
      { name: 'Views', value: report.engagement.totalViews, color: '#0ea5e9' },
      { name: 'Readers', value: report.engagement.uniqueReaders, color: '#6366f1' },
      { name: 'Likes', value: report.engagement.totalLikes, color: '#ec4899' },
      { name: 'Comments', value: report.engagement.totalComments, color: '#10b981' },
      { name: 'Shares', value: report.engagement.totalShares, color: '#f59e0b' },
    ],
    [report.engagement]
  );

  const rejectionChartData = useMemo(
    () => [
      { name: 'Grammar', value: report.rejection.grammarLanguage },
      { name: 'Plagiarism', value: report.rejection.plagiarism },
      { name: 'AI Content', value: report.rejection.aiGenerated },
      { name: 'Incomplete', value: report.rejection.incomplete },
      { name: 'Originality', value: report.rejection.lackOfOriginality },
      { name: 'Age Elig.', value: report.rejection.ageEligibility },
      { name: 'Guidelines', value: report.rejection.guidelineViolations },
      { name: 'Quality', value: report.rejection.insufficientQuality },
    ],
    [report.rejection]
  );

  const literaryChartData = useMemo(
    () => [
      { name: 'Words Sub.', value: report.literaryOutput.totalWordsSubmitted, color: '#6366f1' },
      { name: 'Words Pub.', value: report.literaryOutput.totalWordsPublished, color: '#10b981' },
    ],
    [report.literaryOutput]
  );

  const comparativeChartData = useMemo(
    () => [
      {
        metric: 'Sub vs Pub',
        Primary: report.comparative.submittedVsPublished.submitted,
        Secondary: report.comparative.submittedVsPublished.published,
      },
      {
        metric: 'Sel vs Rej',
        Primary: report.comparative.selectedVsRejected.selected,
        Secondary: report.comparative.selectedVsRejected.rejected,
      },
      {
        metric: 'Done vs Pend',
        Primary: report.comparative.completedVsPending.completed,
        Secondary: report.comparative.completedVsPending.pending,
      },
      {
        metric: 'New vs Ret',
        Primary: report.comparative.newVsReturningAuthors.newAuthors,
        Secondary: report.comparative.newVsReturningAuthors.returningAuthors,
      },
      {
        metric: 'Target vs Ach',
        Primary: report.comparative.monthlyTargetVsAchievement.target,
        Secondary: report.comparative.monthlyTargetVsAchievement.achieved,
      },
    ],
    [report.comparative]
  );

  const performanceBars = useMemo(
    () => [
      { label: 'Selection Rate', value: report.percentages.selectionRate, color: 'bg-indigo-500' },
      { label: 'Publication Rate', value: report.percentages.publicationRate, color: 'bg-emerald-500' },
      { label: 'Editorial Completion', value: report.percentages.editorialCompletionRate, color: 'bg-teal-500' },
      { label: 'Author Retention', value: report.percentages.authorRetentionRate, color: 'bg-blue-500' },
      { label: 'Pending Rate', value: report.percentages.pendingRate, color: 'bg-amber-500' },
      { label: 'Rejection Rate', value: report.percentages.rejectionRate, color: 'bg-rose-500' },
      { label: 'Resubmission Rate', value: report.percentages.resubmissionRate, color: 'bg-purple-500' },
      { label: 'Submission Growth', value: report.percentages.submissionGrowthRate, color: 'bg-sky-500', signed: true },
      { label: 'Publication Growth', value: report.percentages.publicationGrowthRate, color: 'bg-emerald-600', signed: true },
    ],
    [report.percentages]
  );

  const StatRow = ({
    label,
    value,
    highlight,
  }: {
    label: string;
    value: string | number;
    highlight?: 'emerald' | 'rose' | 'amber' | 'primary';
  }) => (
    <div className="flex items-center justify-between py-1.5 border-b border-border/50 last:border-b-0 text-xs gap-2">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn(
          'font-mono font-bold text-right',
          highlight === 'emerald'
            ? 'text-emerald-600 dark:text-emerald-400'
            : highlight === 'rose'
            ? 'text-rose-600 dark:text-rose-400'
            : highlight === 'amber'
            ? 'text-amber-600 dark:text-amber-400'
            : highlight === 'primary'
            ? 'text-primary'
            : 'text-foreground'
        )}
      >
        {value}
      </span>
    </div>
  );

  // Reusable modal numeric input showing live Workspace Base -> Combined Final calculation
  const NumericInputField = ({
    label,
    field,
    baseValue,
    finalValue,
    placeholder = '0',
  }: {
    label: string;
    field: keyof WritingsReportManualInput;
    baseValue: number;
    finalValue: number;
    placeholder?: string;
  }) => {
    const raw = manual[field];
    const hasVal = String(raw || '').trim() !== '';
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-1">
          <label className="text-[11px] font-bold text-foreground truncate">{label}</label>
          <span
            className={cn(
              'text-[10px] font-mono px-1.5 py-0.5 rounded-md shrink-0',
              hasVal
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold'
                : 'bg-muted text-muted-foreground'
            )}
          >
            {baseValue} → {finalValue}
          </span>
        </div>
        <div className="relative">
          {hasVal && (
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-primary pointer-events-none">
              {manual.inputMode === 'add' ? '+' : '='}
            </span>
          )}
          <input
            type="number"
            min="0"
            value={raw}
            onChange={(e) => updateManualField(field, e.target.value)}
            placeholder={
              manual.inputMode === 'add'
                ? `+ Add to ${baseValue} (or leave blank)`
                : `Override ${baseValue} (or leave blank)`
            }
            className={cn(
              'w-full bg-background border rounded-xl py-2 text-xs text-foreground outline-none focus:ring-2 focus:ring-primary/30 transition-all',
              hasVal ? 'pl-6 pr-3 border-primary/50 bg-primary/5' : 'px-3 border-border'
            )}
          />
        </div>
      </div>
    );
  };

  const TextInputField = ({
    label,
    field,
    placeholder,
    fullWidth,
  }: {
    label: string;
    field: keyof WritingsReportManualInput;
    placeholder: string;
    fullWidth?: boolean;
  }) => (
    <div className={cn('space-y-1', fullWidth && 'sm:col-span-2')}>
      <label className="text-[11px] font-bold text-foreground block">{label}</label>
      <input
        type="text"
        value={manual[field]}
        onChange={(e) => updateManualField(field, e.target.value)}
        placeholder={placeholder}
        className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground outline-none focus:ring-2 focus:ring-primary/30"
      />
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Top Executive Action & Filter Bar */}
      <div className="bg-gradient-to-br from-card via-card to-primary/5 border border-border rounded-3xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <span className="p-2.5 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <BarChart3 className="h-5 w-5" />
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-extrabold text-foreground">
                  Comprehensive Writings &amp; Editorial Report (12 Sections + Graphs)
                </h2>
                {activeManualFieldsCount > 0 && (
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/25">
                    {activeManualFieldsCount} Custom Field{activeManualFieldsCount === 1 ? '' : 's'} ({manual.inputMode === 'add' ? '+ Add Mode' : '= Override Mode'})
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Live workspace figures + full visual charts across all 12 sections. Add external figures onto existing data or override any metric before exporting PDF / Excel.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsFormModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center gap-1.5 hover:bg-primary/90 transition-all cursor-pointer shadow-xs"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Edit / Add Report Data &amp; Download</span>
          </button>
          <button
            type="button"
            onClick={() => exportWritingsReportToPdf(report)}
            className="px-3.5 py-2.5 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
            title="Download full 12-section visual PDF report with embedded vector charts"
          >
            <Printer className="h-3.5 w-3.5 text-primary" />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            onClick={() => exportWritingsReportToExcel(report)}
            className="px-3.5 py-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
            title="Download Excel / CSV with all 12 sections"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Download Excel</span>
          </button>
        </div>
      </div>

      {/* Period Filter & Mode Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded-2xl p-3 text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-bold text-muted-foreground mr-1">Report Period:</span>
          {([
            { id: 'all', label: 'All Time' },
            { id: 'this_month', label: 'This Month' },
            { id: 'last_month', label: 'Last Month' },
            { id: 'this_year', label: 'This Year' },
            { id: 'custom', label: 'Custom Range' },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPeriodMode(opt.id)}
              className={cn(
                'px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer',
                periodMode === opt.id
                  ? 'bg-primary text-primary-foreground shadow-2xs'
                  : 'bg-muted/40 text-muted-foreground hover:text-foreground'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {periodMode === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="bg-background border border-border rounded-lg px-2.5 py-1 text-xs text-foreground"
              />
              <span className="text-muted-foreground">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="bg-background border border-border rounded-lg px-2.5 py-1 text-xs text-foreground"
              />
            </div>
          )}

          {activeManualFieldsCount > 0 && (
            <button
              type="button"
              onClick={handleResetManual}
              className="px-2.5 py-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
              title="Reset all manual adjustments back to pure workspace figures"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Adjustments</span>
            </button>
          )}
        </div>
      </div>

      {/* Executive Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-card border border-border rounded-2xl p-4 space-y-1 relative overflow-hidden">
          <div className="text-[11px] font-bold text-muted-foreground uppercase">Total Submitted</div>
          <div className="text-2xl font-black text-foreground font-mono">{report.overall.totalSubmitted}</div>
          <div className="text-[11px] text-muted-foreground">
            {report.overall.totalPending} Pending · {report.overall.totalUnderEditing} Editing
          </div>
        </div>
        <div className="bg-card border border-emerald-500/25 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">Total Published</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">{report.overall.totalPublished}</div>
          <div className="text-[11px] text-muted-foreground">
            Publication Rate: <strong className="text-foreground">{report.percentages.publicationRate}%</strong>
          </div>
        </div>
        <div className="bg-card border border-blue-500/25 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-bold text-blue-600 dark:text-blue-400 uppercase">Registered Authors</div>
          <div className="text-2xl font-black text-blue-600 dark:text-blue-400 font-mono">{report.authors.totalRegistered}</div>
          <div className="text-[11px] text-muted-foreground">
            {report.authors.totalActiveAuthors} Active · {report.authors.totalPublishedAuthors} Published
          </div>
        </div>
        <div className="bg-card border border-purple-500/25 rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-bold text-purple-600 dark:text-purple-400 uppercase">Editorial Completion</div>
          <div className="text-2xl font-black text-purple-600 dark:text-purple-400 font-mono">{report.percentages.editorialCompletionRate}%</div>
          <div className="text-[11px] text-muted-foreground">
            {report.editorial.overdueWritings} Overdue · {report.editorial.pendingWorkload} In Pipeline
          </div>
        </div>
      </div>

      {/* ALL 12 REPORT SECTIONS WITH INTERACTIVE GRAPHS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Overall Writing Statistics */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <h3 className="font-extrabold text-sm text-foreground flex items-center justify-between pb-2 border-b border-border">
            <span className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-primary" />
              <span>1. Overall Writing Statistics</span>
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">Pipeline Graph</span>
          </h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overallChartData} margin={{ top: 6, right: 12, left: -18, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} interval={0} angle={-18} textAnchor="end" height={38} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Bar dataKey="value" name="Writings" radius={[6, 6, 0, 0]}>
                  {overallChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div>
            <StatRow label="Total Writings Submitted" value={report.overall.totalSubmitted} />
            <StatRow label="Total Writings Published" value={report.overall.totalPublished} highlight="emerald" />
            <StatRow label="Total Writings Selected" value={report.overall.totalSelected} highlight="primary" />
            <StatRow label="Total Writings Rejected" value={report.overall.totalRejected} highlight="rose" />
            <StatRow label="Total Writings Under Review" value={report.overall.totalUnderReview} />
            <StatRow label="Total Writings Under Editing" value={report.overall.totalUnderEditing} />
            <StatRow label="Total Writings Awaiting Publication" value={report.overall.totalAwaitingPublication} />
            <StatRow label="Total Writings Returned for Revision" value={report.overall.totalReturnedForRevision} highlight="amber" />
            <StatRow label="Total Resubmitted Writings" value={report.overall.totalResubmitted} />
            <StatRow label="Total Pending Writings" value={report.overall.totalPending} highlight="amber" />
          </div>
        </div>

        {/* 2. Author Statistics */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <h3 className="font-extrabold text-sm text-foreground flex items-center justify-between pb-2 border-b border-border">
            <span className="flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-500" />
              <span>2. Author Statistics</span>
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">Author Breakdown</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={authorBarData} margin={{ top: 6, right: 8, left: -22, bottom: 2 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Bar dataKey="value" name="Authors" radius={[6, 6, 0, 0]}>
                    {authorBarData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={authorPieData.some((d) => d.value > 0) ? authorPieData : [{ name: 'No Data', value: 1, color: '#cbd5e1' }]}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={32}
                    outerRadius={56}
                    paddingAngle={3}
                  >
                    {(authorPieData.some((d) => d.value > 0) ? authorPieData : [{ name: 'No Data', value: 1, color: '#cbd5e1' }]).map(
                      (entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      )
                    )}
                  </Pie>
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '10px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div>
            <StatRow label="Total Registered Authors" value={report.authors.totalRegistered} highlight="primary" />
            <StatRow label="Total Published Authors" value={report.authors.totalPublishedAuthors} highlight="emerald" />
            <StatRow label="Total Active Authors" value={report.authors.totalActiveAuthors} />
            <StatRow label="Total First-time Authors" value={report.authors.totalFirstTimeAuthors} />
            <StatRow label="Total Returning Authors" value={report.authors.totalReturningAuthors} />
            <StatRow label="Authors with Multiple Publications" value={report.authors.authorsWithMultiplePublications} />
            <StatRow label="Average Writings per Author" value={report.authors.avgWritingsPerAuthor} />
          </div>
          {report.authors.top10Contributors.length > 0 && (
            <div className="pt-2 border-t border-border/70">
              <div className="text-[11px] font-bold uppercase text-muted-foreground mb-2">Top 10 Contributors</div>
              <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                {report.authors.top10Contributors.map((c, idx) => (
                  <div key={c.name} className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-muted/30">
                    <span className="font-semibold text-foreground truncate">
                      #{idx + 1} {c.name}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                      {c.submitted} sub · <strong className="text-emerald-600 dark:text-emerald-400">{c.published} pub</strong>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 3. Time-based Analysis */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <h3 className="font-extrabold text-sm text-foreground flex items-center justify-between pb-2 border-b border-border">
            <span className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-500" />
              <span>3. Time-based Analysis</span>
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">6-Month Trend</span>
          </h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={report.timeBased.monthlyTrend} margin={{ top: 6, right: 12, left: -18, bottom: 2 }}>
                <defs>
                  <linearGradient id="subGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="pubGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <Area type="monotone" dataKey="submitted" name="Submitted" stroke="#6366f1" strokeWidth={2} fillOpacity={1} fill="url(#subGrad)" />
                <Area type="monotone" dataKey="published" name="Published" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#pubGrad)" />
                <Area type="monotone" dataKey="rejected" name="Rejected" stroke="#ef4444" strokeWidth={1.5} fillOpacity={0} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div>
            <StatRow label="Daily Submissions (Today / Avg)" value={`${report.timeBased.dailySubmissionsToday} / ${report.timeBased.dailySubmissionsAvg}`} />
            <StatRow label="Weekly Submissions" value={report.timeBased.weeklySubmissions} />
            <StatRow label="Monthly Submissions" value={report.timeBased.monthlySubmissions} />
            <StatRow label="Weekly Publications" value={report.timeBased.weeklyPublications} highlight="emerald" />
            <StatRow label="Monthly Publications" value={report.timeBased.monthlyPublications} highlight="emerald" />
            <StatRow label="Monthly Rejections" value={report.timeBased.monthlyRejections} highlight="rose" />
            <StatRow label="Monthly New Authors" value={report.timeBased.monthlyNewAuthors} />
            <StatRow label="Month-on-Month Growth" value={`${report.timeBased.monthOnMonthGrowthPct}%`} highlight="primary" />
            <StatRow label="Highest Submission Month" value={report.timeBased.highestSubmissionMonth} />
            <StatRow label="Highest Publication Week" value={report.timeBased.highestPublicationWeek} />
          </div>
        </div>

        {/* 4. Category-wise Analysis */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-border gap-2">
            <h3 className="font-extrabold text-sm text-foreground flex items-center gap-2">
              <Tag className="h-4 w-4 text-indigo-500" />
              <span>4. Category-wise Analysis</span>
            </h3>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
              Top: {report.categories.mostPopularCategory}
            </span>
          </div>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.categories.breakdown} margin={{ top: 6, right: 12, left: -18, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 9, fill: '#94a3b8' }}
                  interval={0}
                  angle={-22}
                  textAnchor="end"
                  height={46}
                />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <Bar dataKey="submitted" name="Submitted" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="published" name="Published" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-border text-[10px] uppercase text-muted-foreground font-bold">
                  <th className="py-1.5">Category</th>
                  <th className="py-1.5 text-center">Sub</th>
                  <th className="py-1.5 text-center">Pub</th>
                  <th className="py-1.5 text-center">Rej</th>
                  <th className="py-1.5 text-right">Accept %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {report.categories.breakdown.map((c) => (
                  <tr key={c.name}>
                    <td className="py-1.5 font-semibold text-foreground">{c.name}</td>
                    <td className="py-1.5 text-center font-mono">{c.submitted}</td>
                    <td className="py-1.5 text-center font-mono text-emerald-600 dark:text-emerald-400 font-bold">{c.published}</td>
                    <td className="py-1.5 text-center font-mono text-rose-500">{c.rejected}</td>
                    <td className="py-1.5 text-right font-mono font-bold">{c.acceptanceRatePct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 5. Geographical Analysis */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <h3 className="font-extrabold text-sm text-foreground flex items-center justify-between pb-2 border-b border-border">
            <span className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-emerald-500" />
              <span>5. Geographical Analysis</span>
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">Regional Reach</span>
          </h3>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={geoChartData} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis type="number" tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} width={86} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Submissions / Count" fill="#10b981" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div>
            <StatRow label="Number of Institutions Represented" value={report.geographical.institutionsCount} highlight="primary" />
            <StatRow label="Number of Districts Covered" value={report.geographical.districtsCount} highlight="primary" />
            <StatRow
              label="District-wise Submissions"
              value={report.geographical.districts.map((d) => `${d.name} (${d.count})`).join(', ') || 'Fill via Form / Authors Directory'}
            />
            <StatRow
              label="State-wise Submissions"
              value={report.geographical.states.map((s) => `${s.name} (${s.count})`).join(', ') || 'Fill via Form / Authors Directory'}
            />
            <StatRow
              label="Country-wise Submissions"
              value={report.geographical.countries.map((c) => `${c.name} (${c.count})`).join(', ') || 'Fill via Form / Authors Directory'}
            />
            <StatRow
              label="Institution-wise Submissions"
              value={report.geographical.institutions.map((i) => `${i.name} (${i.count})`).join(', ') || 'Fill via Form / Authors Directory'}
            />
          </div>
        </div>

        {/* 6. Age-wise Analysis */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <h3 className="font-extrabold text-sm text-foreground flex items-center justify-between pb-2 border-b border-border">
            <span className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-pink-500" />
              <span>6. Age-wise Analysis</span>
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">Author Age Groups</span>
          </h3>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ageChartData} margin={{ top: 6, right: 12, left: -18, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Bar dataKey="count" name="Authors" radius={[6, 6, 0, 0]}>
                  {ageChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div>
            <StatRow label="Below 10 Years" value={report.ageWise.below10} />
            <StatRow label="10–12 Years" value={report.ageWise.age10To12} />
            <StatRow label="13–15 Years" value={report.ageWise.age13To15} />
            <StatRow label="16–17 Years" value={report.ageWise.age16To17} />
            <StatRow label="Average Author Age" value={report.ageWise.averageAge} highlight="primary" />
            <StatRow label="Youngest Published Author" value={report.ageWise.youngestPublishedAuthor} highlight="emerald" />
          </div>
        </div>

        {/* 7. Editorial Performance */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <h3 className="font-extrabold text-sm text-foreground flex items-center justify-between pb-2 border-b border-border">
            <span className="flex items-center gap-2">
              <Award className="h-4 w-4 text-purple-500" />
              <span>7. Editorial Performance</span>
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">Editor Throughput</span>
          </h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={editorialChartData} margin={{ top: 6, right: 12, left: -18, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <Bar dataKey="Assigned" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Completed" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Pending" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div>
            <StatRow label="Total Writings Reviewed" value={report.editorial.totalReviewed} />
            <StatRow label="Total Writings Edited" value={report.editorial.totalEdited} highlight="emerald" />
            <StatRow label="Average Review Time" value={report.editorial.avgReviewTime} />
            <StatRow label="Average Editing Time" value={report.editorial.avgEditingTime} />
            <StatRow label="Average Publication Time" value={report.editorial.avgPublicationTime} />
            <StatRow label="Pending Editorial Workload" value={report.editorial.pendingWorkload} highlight="amber" />
            <StatRow label="Weekly Editorial Productivity" value={`${report.editorial.weeklyProductivity} completed`} highlight="primary" />
            <StatRow label="Overdue Writings" value={report.editorial.overdueWritings} highlight="rose" />
          </div>
        </div>

        {/* 8. Performance Percentages */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <h3 className="font-extrabold text-sm text-foreground flex items-center justify-between pb-2 border-b border-border">
            <span className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-500" />
              <span>8. Performance Percentages</span>
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">KPI Gauges</span>
          </h3>
          <div className="space-y-2.5 pt-1">
            {performanceBars.map((item) => {
              const clamped = Math.max(0, Math.min(100, Math.abs(item.value)));
              return (
                <div key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground font-medium">{item.label}</span>
                    <span className="font-mono font-bold text-foreground">
                      {item.signed && item.value > 0 ? `+${item.value}%` : `${item.value}%`}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className={cn('h-full rounded-full transition-all duration-500', item.color)}
                      style={{ width: `${clamped}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 9. Writing Engagement Analytics */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <h3 className="font-extrabold text-sm text-foreground flex items-center justify-between pb-2 border-b border-border">
            <span className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-sky-500" />
              <span>9. Writing Engagement Analytics</span>
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">Audience Graph</span>
          </h3>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={engagementChartData} margin={{ top: 6, right: 12, left: -14, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Bar dataKey="value" name="Interactions" radius={[6, 6, 0, 0]}>
                  {engagementChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div>
            <StatRow label="Total Writing Views" value={report.engagement.totalViews.toLocaleString()} highlight="primary" />
            <StatRow label="Total Unique Readers" value={report.engagement.uniqueReaders.toLocaleString()} />
            <StatRow label="Average Views per Writing" value={report.engagement.avgViewsPerWriting} />
            <StatRow label="Most Read Writings" value={report.engagement.mostReadWritings} />
            <StatRow label="Most Read Category" value={report.engagement.mostReadCategory} />
            <StatRow label="Total Likes / Comments / Shares" value={`${report.engagement.totalLikes} / ${report.engagement.totalComments} / ${report.engagement.totalShares}`} />
            <StatRow label="Average Reading Time" value={report.engagement.avgReadingTime} />
          </div>
        </div>

        {/* 10. Rejection Analysis */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <h3 className="font-extrabold text-sm text-foreground flex items-center justify-between pb-2 border-b border-border">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-500" />
              <span>10. Rejection Analysis</span>
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">Rejection Causes</span>
          </h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rejectionChartData} layout="vertical" margin={{ top: 4, right: 16, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis type="number" tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} width={72} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Bar dataKey="value" name="Rejected Count" fill="#f43f5e" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div>
            <StatRow label="Grammar and Language Issues" value={report.rejection.grammarLanguage} />
            <StatRow label="Plagiarism" value={report.rejection.plagiarism} highlight="rose" />
            <StatRow label="AI-generated Content" value={report.rejection.aiGenerated} highlight="rose" />
            <StatRow label="Incomplete Submissions" value={report.rejection.incomplete} />
            <StatRow label="Lack of Originality" value={report.rejection.lackOfOriginality} />
            <StatRow label="Age Eligibility Issues" value={report.rejection.ageEligibility} />
            <StatRow label="Content Guideline Violations" value={report.rejection.guidelineViolations} />
            <StatRow label="Insufficient Literary Quality" value={report.rejection.insufficientQuality} />
          </div>
        </div>

        {/* 11. Literary Output */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <h3 className="font-extrabold text-sm text-foreground flex items-center justify-between pb-2 border-b border-border">
            <span className="flex items-center gap-2">
              <Feather className="h-4 w-4 text-amber-500" />
              <span>11. Literary Output</span>
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">Word Volume</span>
          </h3>
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={literaryChartData} margin={{ top: 6, right: 12, left: 0, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Bar dataKey="value" name="Word Count" radius={[8, 8, 0, 0]}>
                  {literaryChartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div>
            <StatRow label="Total Words Submitted" value={report.literaryOutput.totalWordsSubmitted.toLocaleString()} />
            <StatRow label="Total Words Published" value={report.literaryOutput.totalWordsPublished.toLocaleString()} highlight="emerald" />
            <StatRow label="Average Word Count per Writing" value={report.literaryOutput.avgWordCountPerWriting.toLocaleString()} />
            <StatRow label="Longest Published Writing" value={report.literaryOutput.longestPublishedWriting} />
            <StatRow label="Shortest Published Writing" value={report.literaryOutput.shortestPublishedWriting} />
            <StatRow label="Total Creative Writing Collections" value={report.literaryOutput.totalCollections} highlight="primary" />
            <StatRow label="Total Featured Writings" value={report.literaryOutput.totalFeatured} highlight="primary" />
          </div>
        </div>

        {/* 12. Comparative Analysis */}
        <div className="bg-card border border-border rounded-3xl p-5 space-y-4">
          <h3 className="font-extrabold text-sm text-foreground flex items-center justify-between pb-2 border-b border-border">
            <span className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-primary" />
              <span>12. Comparative Analysis</span>
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">Side-by-Side Comparison</span>
          </h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparativeChartData} margin={{ top: 6, right: 12, left: -18, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="metric" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '10px' }} />
                <Bar dataKey="Primary" name="Baseline / Target / Sub" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Secondary" name="Outcome / Achieved / Pub" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div>
            <StatRow
              label="Submitted vs Published"
              value={`${report.comparative.submittedVsPublished.submitted} vs ${report.comparative.submittedVsPublished.published} (${report.comparative.submittedVsPublished.pct}%)`}
              highlight="emerald"
            />
            <StatRow
              label="Selected vs Rejected"
              value={`${report.comparative.selectedVsRejected.selected} vs ${report.comparative.selectedVsRejected.rejected}`}
            />
            <StatRow
              label="Completed vs Pending"
              value={`${report.comparative.completedVsPending.completed} vs ${report.comparative.completedVsPending.pending}`}
            />
            <StatRow
              label="New Authors vs Returning Authors"
              value={`${report.comparative.newVsReturningAuthors.newAuthors} vs ${report.comparative.newVsReturningAuthors.returningAuthors}`}
            />
            <StatRow
              label="Monthly Target vs Achievement"
              value={`${report.comparative.monthlyTargetVsAchievement.achieved} / ${report.comparative.monthlyTargetVsAchievement.target} (${report.comparative.monthlyTargetVsAchievement.pct}%)`}
              highlight="primary"
            />
            <StatRow
              label="Previous Month vs Current Month"
              value={`${report.comparative.prevMonthVsCurrentMonth.prev} vs ${report.comparative.prevMonthVsCurrentMonth.current} (${report.comparative.prevMonthVsCurrentMonth.growthPct}%)`}
            />
            <StatRow
              label="Previous Week vs Current Week"
              value={`${report.comparative.prevWeekVsCurrentWeek.prev} vs ${report.comparative.prevWeekVsCurrentWeek.current} (${report.comparative.prevWeekVsCurrentWeek.growthPct}%)`}
            />
          </div>
        </div>
      </div>

      {/* FULL EDIT / ADD REPORT DATA & DOWNLOAD MODAL */}
      {isFormModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsFormModalOpen(false)}
        >
          <div
            className="bg-card border border-border rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-5 border-b border-border flex items-start justify-between gap-4 bg-muted/20">
              <div>
                <h3 className="text-base font-extrabold text-foreground flex items-center gap-2">
                  <SlidersHorizontal className="h-5 w-5 text-primary" />
                  <span>Customize / Add Report Data &amp; Export</span>
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Fill missing metrics or adjust any workspace figure (Total Writings, Authors, Categories, Editorial, Engagement, Rejections, Output). Every chart &amp; percentage updates automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* ADD (+) vs OVERRIDE (=) Mode Selector */}
            <div className="px-5 py-3 bg-primary/5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs">
                <div className="font-extrabold text-foreground">How should entered numbers apply?</div>
                <div className="text-[11px] text-muted-foreground">
                  {manual.inputMode === 'add'
                    ? 'Add Mode (+): Entered numbers are ADDED to your live workspace totals (e.g. Workspace 12 + Input 50 = 62).'
                    : 'Override Mode (=): Entered numbers REPLACE the workspace totals (blank fields still use live workspace totals).'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 bg-background p-1 rounded-xl border border-border shrink-0">
                <button
                  type="button"
                  onClick={() => updateManualField('inputMode', 'add' as ReportInputMode)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer',
                    manual.inputMode === 'add'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add to Existing</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateManualField('inputMode', 'override' as ReportInputMode)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer',
                    manual.inputMode === 'override'
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Equal className="h-3.5 w-3.5" />
                  <span>Replace / Override</span>
                </button>
              </div>
            </div>

            {/* 5 Category Tabs */}
            <div className="px-5 pt-3 border-b border-border flex items-center gap-1.5 overflow-x-auto bg-card">
              {([
                { id: 'overall', label: '1. Overall Writings' },
                { id: 'authors_time', label: '2. Authors & Time' },
                { id: 'cat_editorial', label: '3. Categories & Editorial' },
                { id: 'geo_age', label: '4. Geo & Age' },
                { id: 'engage_rej_out', label: '5. Engagement, Rejections & Output' },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setModalTab(t.id)}
                  className={cn(
                    'px-3 py-2 rounded-t-xl text-xs font-bold whitespace-nowrap border-b-2 transition-all cursor-pointer',
                    modalTab === t.id
                      ? 'border-primary text-primary bg-primary/5'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {modalTab === 'overall' && (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    Each badge shows <strong className="text-foreground">Workspace Base → Final Report Total</strong>. Leave any field blank to keep the pure workspace value.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <NumericInputField label="Total Writings Submitted" field="totalSubmitted" baseValue={report.base.totalSubmitted} finalValue={report.overall.totalSubmitted} />
                    <NumericInputField label="Total Writings Published" field="totalPublished" baseValue={report.base.totalPublished} finalValue={report.overall.totalPublished} />
                    <NumericInputField label="Total Writings Selected" field="totalSelected" baseValue={report.base.totalSelected} finalValue={report.overall.totalSelected} />
                    <NumericInputField label="Total Writings Rejected" field="totalRejected" baseValue={report.base.totalRejected} finalValue={report.overall.totalRejected} />
                    <NumericInputField label="Total Writings Under Review" field="totalUnderReview" baseValue={report.base.totalUnderReview} finalValue={report.overall.totalUnderReview} />
                    <NumericInputField label="Total Writings Under Editing" field="totalUnderEditing" baseValue={report.base.totalUnderEditing} finalValue={report.overall.totalUnderEditing} />
                    <NumericInputField label="Total Awaiting Publication" field="totalAwaitingPublication" baseValue={report.base.totalAwaitingPublication} finalValue={report.overall.totalAwaitingPublication} />
                    <NumericInputField label="Returned for Revision" field="returnedForRevision" baseValue={report.base.returnedForRevision} finalValue={report.overall.totalReturnedForRevision} />
                    <NumericInputField label="Resubmitted Writings" field="resubmittedWritings" baseValue={0} finalValue={report.overall.totalResubmitted} />
                    <NumericInputField label="Total Pending Writings" field="totalPending" baseValue={report.base.totalPending} finalValue={report.overall.totalPending} />
                  </div>
                </div>
              )}

              {modalTab === 'authors_time' && (
                <div className="space-y-5">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-primary mb-2.5">
                      Section 2: Author Statistics
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <NumericInputField label="Total Registered Authors" field="totalRegisteredAuthors" baseValue={report.base.totalRegisteredAuthors} finalValue={report.authors.totalRegistered} />
                      <NumericInputField label="Total Published Authors" field="totalPublishedAuthors" baseValue={report.base.totalPublishedAuthors} finalValue={report.authors.totalPublishedAuthors} />
                      <NumericInputField label="Total Active Authors" field="totalActiveAuthors" baseValue={report.base.totalActiveAuthors} finalValue={report.authors.totalActiveAuthors} />
                      <NumericInputField label="First-time Authors" field="totalFirstTimeAuthors" baseValue={report.base.totalFirstTimeAuthors} finalValue={report.authors.totalFirstTimeAuthors} />
                      <NumericInputField label="Returning Authors" field="totalReturningAuthors" baseValue={report.base.totalReturningAuthors} finalValue={report.authors.totalReturningAuthors} />
                      <NumericInputField label="Authors with Multiple Publications" field="authorsWithMultiplePublications" baseValue={report.base.authorsWithMultiplePublications} finalValue={report.authors.authorsWithMultiplePublications} />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-border">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-2.5">
                      Section 3 &amp; 12: Time-based &amp; Target Metrics
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <NumericInputField label="Daily Submissions (Today)" field="dailySubmissionsToday" baseValue={report.base.dailySubmissionsToday} finalValue={report.timeBased.dailySubmissionsToday} />
                      <NumericInputField label="Weekly Submissions" field="weeklySubmissions" baseValue={report.base.weeklySubmissions} finalValue={report.timeBased.weeklySubmissions} />
                      <NumericInputField label="Monthly Submissions" field="monthlySubmissions" baseValue={report.base.monthlySubmissions} finalValue={report.timeBased.monthlySubmissions} />
                      <NumericInputField label="Weekly Publications" field="weeklyPublications" baseValue={report.base.weeklyPublications} finalValue={report.timeBased.weeklyPublications} />
                      <NumericInputField label="Monthly Publications" field="monthlyPublications" baseValue={report.base.monthlyPublications} finalValue={report.timeBased.monthlyPublications} />
                      <NumericInputField label="Monthly Rejections" field="monthlyRejections" baseValue={report.base.monthlyRejections} finalValue={report.timeBased.monthlyRejections} />
                      <NumericInputField label="Monthly New Authors" field="monthlyNewAuthors" baseValue={report.base.monthlyNewAuthors} finalValue={report.timeBased.monthlyNewAuthors} />
                      <NumericInputField label="Previous Month Submissions" field="prevMonthSubmissions" baseValue={report.base.prevMonthSubmissions} finalValue={report.timeBased.prevMonthSubmissions} />
                      <NumericInputField label="Previous Week Submissions" field="prevWeekSubmissions" baseValue={report.base.prevWeekSubmissions} finalValue={report.timeBased.prevWeekSubmissions} />
                      <NumericInputField label="Monthly Target (Writings)" field="monthlyTarget" baseValue={report.base.monthlyTarget} finalValue={report.comparative.monthlyTargetVsAchievement.target} />
                    </div>
                  </div>
                </div>
              )}

              {modalTab === 'cat_editorial' && (
                <div className="space-y-5">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-2.5">
                      Section 4: Category-wise Submissions
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <NumericInputField label="Poems" field="catPoems" baseValue={report.base.catPoems} finalValue={report.categories.poems} />
                      <NumericInputField label="Short Stories" field="catShortStories" baseValue={report.base.catShortStories} finalValue={report.categories.shortStories} />
                      <NumericInputField label="Articles" field="catArticles" baseValue={report.base.catArticles} finalValue={report.categories.articles} />
                      <NumericInputField label="Essays" field="catEssays" baseValue={report.base.catEssays} finalValue={report.categories.essays} />
                      <NumericInputField label="Book Reviews" field="catBookReviews" baseValue={report.base.catBookReviews} finalValue={report.categories.bookReviews} />
                      <NumericInputField label="Reflections" field="catReflections" baseValue={report.base.catReflections} finalValue={report.categories.reflections} />
                      <NumericInputField label="Experiences" field="catExperiences" baseValue={report.base.catExperiences} finalValue={report.categories.experiences} />
                      <NumericInputField label="Other Creative Writings" field="catOtherCreative" baseValue={report.base.catOtherCreative} finalValue={report.categories.otherCreative} />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-border">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-purple-600 dark:text-purple-400 mb-2.5">
                      Section 7: Editorial Performance
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <NumericInputField label="Total Writings Reviewed" field="totalReviewed" baseValue={report.base.totalReviewed} finalValue={report.editorial.totalReviewed} />
                      <NumericInputField label="Total Writings Edited" field="totalEdited" baseValue={report.base.totalEdited} finalValue={report.editorial.totalEdited} />
                      <NumericInputField label="Pending Editorial Workload" field="pendingWorkload" baseValue={report.base.pendingWorkload} finalValue={report.editorial.pendingWorkload} />
                      <NumericInputField label="Weekly Editorial Productivity" field="weeklyProductivity" baseValue={report.base.weeklyProductivity} finalValue={report.editorial.weeklyProductivity} />
                      <NumericInputField label="Overdue Writings" field="overdueWritings" baseValue={report.base.overdueWritings} finalValue={report.editorial.overdueWritings} />
                      <TextInputField label="Average Review Time (override)" field="avgReviewTimeHours" placeholder="e.g. 12.5 hrs or 1.2 days" />
                      <TextInputField label="Average Editing Time (override)" field="avgEditingTimeHours" placeholder="e.g. 18 hrs or 2 days" />
                      <TextInputField label="Average Publication Time (override)" field="avgPublicationTimeHours" placeholder="e.g. 2.5 days" />
                    </div>
                  </div>
                </div>
              )}

              {modalTab === 'geo_age' && (
                <div className="space-y-5">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 mb-2.5">
                      Section 5: Geographical Reach
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <NumericInputField label="Districts Covered" field="extraDistrictsCount" baseValue={report.base.districtsCount} finalValue={report.geographical.districtsCount} />
                      <NumericInputField label="Institutions Represented" field="extraInstitutionsCount" baseValue={report.base.institutionsCount} finalValue={report.geographical.institutionsCount} />
                      <TextInputField label="District-wise Breakdown (Name: Count, ...)" field="districtBreakdownNote" placeholder="e.g. Malappuram: 14, Kozhikode: 9, Kannur: 6" fullWidth />
                      <TextInputField label="State-wise Breakdown (Name: Count, ...)" field="stateBreakdownNote" placeholder="e.g. Kerala: 29, Karnataka: 4" fullWidth />
                      <TextInputField label="Country-wise Breakdown (Name: Count, ...)" field="countryBreakdownNote" placeholder="e.g. India: 33, UAE: 2" fullWidth />
                      <TextInputField label="Institution-wise Breakdown (Name: Count, ...)" field="institutionBreakdownNote" placeholder="e.g. Darul Huda: 12, Markaz: 8" fullWidth />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-border">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-pink-600 dark:text-pink-400 mb-2.5">
                      Section 6: Age-wise Distribution
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <NumericInputField label="Below 10 Years" field="ageBelow10" baseValue={report.base.ageBelow10} finalValue={report.ageWise.below10} />
                      <NumericInputField label="10–12 Years" field="age10To12" baseValue={report.base.age10To12} finalValue={report.ageWise.age10To12} />
                      <NumericInputField label="13–15 Years" field="age13To15" baseValue={report.base.age13To15} finalValue={report.ageWise.age13To15} />
                      <NumericInputField label="16–17 Years" field="age16To17" baseValue={report.base.age16To17} finalValue={report.ageWise.age16To17} />
                      <TextInputField label="Average Author Age (override)" field="averageAuthorAge" placeholder="e.g. 13.8 yrs" />
                      <TextInputField label="Youngest Published Author (override)" field="youngestPublishedAuthor" placeholder="e.g. Amina K (9 yrs)" />
                    </div>
                  </div>
                </div>
              )}

              {modalTab === 'engage_rej_out' && (
                <div className="space-y-5">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-sky-600 dark:text-sky-400 mb-2.5">
                      Section 9: Writing Engagement Analytics
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <NumericInputField label="Total Writing Views" field="totalWritingViews" baseValue={0} finalValue={report.engagement.totalViews} />
                      <NumericInputField label="Total Unique Readers" field="totalUniqueReaders" baseValue={0} finalValue={report.engagement.uniqueReaders} />
                      <NumericInputField label="Total Likes" field="totalLikes" baseValue={0} finalValue={report.engagement.totalLikes} />
                      <NumericInputField label="Total Comments" field="totalComments" baseValue={0} finalValue={report.engagement.totalComments} />
                      <NumericInputField label="Total Shares" field="totalShares" baseValue={0} finalValue={report.engagement.totalShares} />
                      <TextInputField label="Average Reading Time (mins)" field="averageReadingTimeMinutes" placeholder="e.g. 3.5" />
                      <TextInputField label="Most Read Writings" field="mostReadWritings" placeholder="e.g. Shadows of Dawn, The Paper Boat" />
                      <TextInputField label="Most Read Category" field="mostReadCategory" placeholder="e.g. Poems" />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-border">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-2.5">
                      Section 10: Rejection Analysis
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <NumericInputField label="Grammar and Language Issues" field="rejGrammarLanguage" baseValue={report.base.rejGrammarLanguage} finalValue={report.rejection.grammarLanguage} />
                      <NumericInputField label="Plagiarism" field="rejPlagiarism" baseValue={report.base.rejPlagiarism} finalValue={report.rejection.plagiarism} />
                      <NumericInputField label="AI-generated Content" field="rejAiGenerated" baseValue={report.base.rejAiGenerated} finalValue={report.rejection.aiGenerated} />
                      <NumericInputField label="Incomplete Submissions" field="rejIncomplete" baseValue={report.base.rejIncomplete} finalValue={report.rejection.incomplete} />
                      <NumericInputField label="Lack of Originality" field="rejLackOfOriginality" baseValue={report.base.rejLackOfOriginality} finalValue={report.rejection.lackOfOriginality} />
                      <NumericInputField label="Age Eligibility Issues" field="rejAgeEligibility" baseValue={report.base.rejAgeEligibility} finalValue={report.rejection.ageEligibility} />
                      <NumericInputField label="Content Guideline Violations" field="rejGuidelineViolation" baseValue={report.base.rejGuidelineViolation} finalValue={report.rejection.guidelineViolations} />
                      <NumericInputField label="Insufficient Literary Quality" field="rejInsufficientQuality" baseValue={report.base.rejInsufficientQuality} finalValue={report.rejection.insufficientQuality} />
                    </div>
                  </div>

                  <div className="pt-3 border-t border-border">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 mb-2.5">
                      Section 11: Literary Output
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <NumericInputField label="Total Words Submitted" field="totalWordsSubmitted" baseValue={0} finalValue={report.literaryOutput.totalWordsSubmitted} />
                      <NumericInputField label="Total Words Published" field="totalWordsPublished" baseValue={0} finalValue={report.literaryOutput.totalWordsPublished} />
                      <NumericInputField label="Total Creative Writing Collections" field="totalCreativeCollections" baseValue={0} finalValue={report.literaryOutput.totalCollections} />
                      <NumericInputField label="Total Featured Writings" field="totalFeaturedWritings" baseValue={0} finalValue={report.literaryOutput.totalFeatured} />
                      <TextInputField label="Longest Published Writing" field="longestPublishedWriting" placeholder="e.g. Journey Through Monsoon (2,450 words)" />
                      <TextInputField label="Shortest Published Writing" field="shortestPublishedWriting" placeholder="e.g. Dewdrop Haiku (32 words)" />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-border bg-muted/20 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleResetManual}
                className="px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold text-muted-foreground flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset All Fields</span>
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setIsFormModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold text-foreground cursor-pointer"
                >
                  Apply &amp; View Graphs
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportWritingsReportToExcel(report);
                    setIsFormModalOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>Download Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportWritingsReportToPdf(report);
                    setIsFormModalOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Visual PDF Report</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
