// =============================================================================
// CHROMADIARIES WORKSPACE - REPORT EXPORT ENGINE (PDF & EXCEL)
// Authoritative reporting for Executive Dashboard, Analysis & Auditing
// =============================================================================

import { Task, TaskStatus, Department, Profile, WeeklyTarget, ActivityLog, LedgerEntry, StudentDonation, MoneyHolding, DebtEntry, Programme, ProgrammeTask, ProgrammeActivity, BillVoucherRecord } from '@/types/database';
import { isTaskQualifyingFinished, classifyTaskStatus, evaluateTaskTiming } from './workload-engine';
import { format, parseISO } from 'date-fns';
import { CHROMA_LOGO_BASE64, GM_SIGN_BASE64 } from '@/lib/assets/brand-assets';

/**
 * Generates and triggers a browser download for a structured Excel-compatible CSV
 */
export function downloadExcelCsv(filename: string, rows: (string | number)[][]) {
  // UTF-8 BOM (\uFEFF) ensures Excel opens non-ASCII characters and columns cleanly
  const csvContent =
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((cell) => {
            const cellStr = cell === null || cell === undefined ? '' : String(cell);
            // Escape double quotes by doubling them
            return `"${cellStr.replace(/"/g, '""')}"`;
          })
          .join(',')
      )
      .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports complete Executive Analysis to Excel (CSV)
 */
export function exportAnalysisToExcel({
  departments,
  tasks,
  statuses,
  members,
  weeklyTargets,
}: {
  departments: Department[];
  tasks: Task[];
  statuses: TaskStatus[];
  members: Profile[];
  weeklyTargets: Record<string, number>;
}) {
  const nowStr = format(new Date(), 'yyyy-MM-dd_HH-mm');
  const rows: (string | number)[][] = [];

  // Title & Metadata
  rows.push(['CHROMADIARIES WORKSPACE - EXECUTIVE ANALYSIS REPORT']);
  rows.push(['Generated On', format(new Date(), 'EEEE, MMMM dd, yyyy HH:mm')]);
  rows.push(['Report Type', 'Comprehensive Department Telemetry & Member Accountability']);
  rows.push([]);

  // Exclude Finance department from operational analysis report
  const operationalDepartments = departments.filter((d) => d.slug !== 'finance');
  const operationalDeptIds = new Set(operationalDepartments.map((d) => d.id));
  const activeTasks = tasks.filter((t) => !t.is_archived && operationalDeptIds.has(t.department_id));
  const activeMembers = members.filter((m) => !m.department_id || operationalDeptIds.has(m.department_id));

  let totalFinished = 0;
  let totalOverdue = 0;
  let totalInProgress = 0;
  const now = new Date();

  for (const t of activeTasks) {
    const dept = operationalDepartments.find((d) => d.id === t.department_id);
    const { isFinished } = isTaskQualifyingFinished(t, statuses, dept?.slug || 'editing');
    if (isFinished) {
      totalFinished++;
    } else {
      if (t.deadline && new Date(t.deadline) < now) {
        totalOverdue++;
      } else {
        totalInProgress++;
      }
    }
  }

  rows.push(['=== 1. EXECUTIVE SUMMARY KPI ===']);
  rows.push(['Metric', 'Count', 'Percentage of Total']);
  rows.push(['Total Active Workload', activeTasks.length, '100%']);
  rows.push(['Finished / Delivered', totalFinished, `${activeTasks.length > 0 ? Math.round((totalFinished / activeTasks.length) * 100) : 0}%`]);
  rows.push(['In Progress', totalInProgress, `${activeTasks.length > 0 ? Math.round((totalInProgress / activeTasks.length) * 100) : 0}%`]);
  rows.push(['Overdue Deadlines', totalOverdue, `${activeTasks.length > 0 ? Math.round((totalOverdue / activeTasks.length) * 100) : 0}%`]);
  rows.push([]);

  // SECTION 2: Department Performance Breakdown
  rows.push(['=== 2. DEPARTMENT PERFORMANCE BREAKDOWN ===']);
  rows.push(['Department Name', 'Slug', 'Weekly Target', 'Total Tasks', 'Completed', 'In Progress', 'Completion Rate']);
  for (const dept of operationalDepartments) {
    const deptTasks = activeTasks.filter((t) => t.department_id === dept.id);
    const target = weeklyTargets[dept.id] || dept.default_weekly_target || 3;
    let deptFinished = 0;
    for (const dt of deptTasks) {
      const { isFinished } = isTaskQualifyingFinished(dt, statuses, dept.slug);
      if (isFinished) deptFinished++;
    }
    const rate = deptTasks.length > 0 ? `${Math.round((deptFinished / deptTasks.length) * 100)}%` : '0%';
    rows.push([dept.name, dept.slug, target, deptTasks.length, deptFinished, deptTasks.length - deptFinished, rate]);
  }
  rows.push([]);

  // SECTION 2.5: On-Time vs Delayed Delivery Audit (Per Department & Member)
  rows.push(['=== 2.5 ON-TIME VS DELAYED DELIVERY AUDIT ===']);
  rows.push(['Department', 'Finished Tasks', 'Delivered On-Time', 'Delivered Delayed', 'Overdue Pending', 'On-Time Pacing Rate']);
  for (const dept of departments) {
    const deptTasks = activeTasks.filter((t) => t.department_id === dept.id);
    let onTimeCount = 0;
    let delayedCount = 0;
    let finishedCount = 0;
    let overdueCount = 0;
    for (const dt of deptTasks) {
      const timing = evaluateTaskTiming(dt, statuses, dept.slug);
      if (timing.isFinished) {
        finishedCount++;
        if (timing.isOnTime) onTimeCount++;
        if (timing.isDelayed) delayedCount++;
      } else if (timing.isOverdue) {
        overdueCount++;
      }
    }
    const evaluatedCount = finishedCount + overdueCount;
    const pace = evaluatedCount > 0 ? `${Math.round((onTimeCount / evaluatedCount) * 100)}%` : '0%';
    rows.push([dept.name, finishedCount, onTimeCount, delayedCount, overdueCount, pace]);
  }
  rows.push([]);

  // SECTION 3: Content Categories Telemetry
  rows.push(['=== 3. CATEGORY DISTRIBUTION ===']);
  rows.push(['Category Name', 'Department', 'Total Received', 'Published/Finished']);
  const categoryCounts: Record<string, { dept: string; total: number; finished: number }> = {};
  for (const t of activeTasks) {
    const cat = t.custom_fields?.category || 'Uncategorized';
    const dept = operationalDepartments.find((d) => d.id === t.department_id);
    const { isFinished } = isTaskQualifyingFinished(t, statuses, dept?.slug || 'editing');
    if (!categoryCounts[cat]) {
      categoryCounts[cat] = { dept: dept?.name || 'Workspace', total: 0, finished: 0 };
    }
    categoryCounts[cat].total++;
    if (isFinished) categoryCounts[cat].finished++;
  }
  for (const [catName, stats] of Object.entries(categoryCounts)) {
    rows.push([catName, stats.dept, stats.total, stats.finished]);
  }
  rows.push([]);

  // SECTION 4: Team Member Delivery Ledger
  rows.push(['=== 4. MEMBER PRODUCTIVITY LEDGER ===']);
  rows.push(['Member Name', 'Email', 'Role', 'Assigned Tasks', 'Finished Work', 'Pending Work']);
  for (const m of activeMembers) {
    const mTasks = activeTasks.filter((t) => t.assigned_to === m.id || t.assigned_to === m.username);
    let mFinished = 0;
    for (const mt of mTasks) {
      const dept = operationalDepartments.find((d) => d.id === mt.department_id);
      const { isFinished } = isTaskQualifyingFinished(mt, statuses, dept?.slug || 'editing');
      if (isFinished) mFinished++;
    }
    rows.push([m.full_name, m.email, m.system_role, mTasks.length, mFinished, mTasks.length - mFinished]);
  }
  rows.push([]);

  // SECTION 5: Complete Task Catalog
  rows.push(['=== 5. ALL ASSIGNMENTS INVENTORY ===']);
  rows.push(['Task ID', 'Title', 'Department', 'Category', 'Status', 'Author', 'Assignee', 'Deadline', 'Created At']);
  for (const t of activeTasks) {
    const dept = operationalDepartments.find((d) => d.id === t.department_id);
    const st = statuses.find((s) => s.id === t.status_id);
    const assignee = activeMembers.find((m) => m.id === t.assigned_to || m.username === t.assigned_to);
    rows.push([
      t.auto_id || t.id.slice(0, 8),
      t.title,
      dept?.name || '',
      t.custom_fields?.category || '',
      st?.name || '',
      t.author_name || '',
      assignee?.full_name || t.assigned_to || 'Unassigned',
      t.deadline ? format(parseISO(t.deadline), 'yyyy-MM-dd') : '',
      format(parseISO(t.created_at), 'yyyy-MM-dd HH:mm'),
    ]);
  }

  downloadExcelCsv(`ChromaDiaries_Analysis_${nowStr}`, rows);
}

/**
 * Triggers clean PDF generation using browser printing engine
 */
export function exportAnalysisToPdf({
  departments,
  tasks,
  statuses,
  members,
  weeklyTargets,
}: {
  departments: Department[];
  tasks: Task[];
  statuses: TaskStatus[];
  members: Profile[];
  weeklyTargets: Record<string, number>;
}) {
  // Exclude Finance department from operational analysis report
  const operationalDepartments = departments.filter((d) => d.slug !== 'finance');
  const operationalDeptIds = new Set(operationalDepartments.map((d) => d.id));
  const activeTasks = tasks.filter((t) => !t.is_archived && operationalDeptIds.has(t.department_id));
  const activeMembers = members.filter((m) => !m.department_id || operationalDeptIds.has(m.department_id));

  let totalFinished = 0;
  let totalOverdue = 0;
  let totalInProgress = 0;
  const now = new Date();

  for (const t of activeTasks) {
    const dept = operationalDepartments.find((d) => d.id === t.department_id);
    const { isFinished } = isTaskQualifyingFinished(t, statuses, dept?.slug || 'editing');
    if (isFinished) {
      totalFinished++;
    } else {
      if (t.deadline && new Date(t.deadline) < now) {
        totalOverdue++;
      } else {
        totalInProgress++;
      }
    }
  }

  const completionPct = activeTasks.length > 0 ? Math.round((totalFinished / activeTasks.length) * 100) : 0;

  // Build high-resolution print window
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to generate the PDF report.');
    return;
  }

  const deptRowsHtml = operationalDepartments
    .map((dept) => {
      const deptTasks = activeTasks.filter((t) => t.department_id === dept.id);
      let dFinished = 0;
      for (const dt of deptTasks) {
        const { isFinished } = isTaskQualifyingFinished(dt, statuses, dept.slug);
        if (isFinished) dFinished++;
      }
      const pct = deptTasks.length > 0 ? Math.round((dFinished / deptTasks.length) * 100) : 0;
      return `
        <tr>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${dept.name}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${dept.slug}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center;">${deptTasks.length}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center; color: #059669; font-weight: 700;">${dFinished}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center;">${deptTasks.length - dFinished}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center; font-weight: 700;">${pct}%</td>
        </tr>
      `;
    })
    .join('');

  const membersRowsHtml = activeMembers
    .map((m) => {
      const mTasks = activeTasks.filter((t) => t.assigned_to === m.id || t.assigned_to === m.username);
      let mFin = 0;
      for (const mt of mTasks) {
        const dept = operationalDepartments.find((d) => d.id === mt.department_id);
        const { isFinished } = isTaskQualifyingFinished(mt, statuses, dept?.slug || 'editing');
        if (isFinished) mFin++;
      }
      return `
        <tr>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${m.full_name}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-size: 11px;">${m.email}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-transform: uppercase; font-size: 11px;">${m.system_role}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center;">${mTasks.length}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center; color: #059669; font-weight: bold;">${mFin}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center;">${mTasks.length - mFin}</td>
        </tr>
      `;
    })
    .join('');

  const onTimeRowsHtml = operationalDepartments
    .map((dept) => {
      const deptTasks = activeTasks.filter((t) => t.department_id === dept.id);
      let onTime = 0;
      let delayed = 0;
      let finished = 0;
      let overdue = 0;
      for (const dt of deptTasks) {
        const timing = evaluateTaskTiming(dt, statuses, dept.slug);
        if (timing.isFinished) {
          finished++;
          if (timing.isOnTime) onTime++;
          if (timing.isDelayed) delayed++;
        } else if (timing.isOverdue) {
          overdue++;
        }
      }
      const evaluated = finished + overdue;
      const pace = evaluated > 0 ? Math.round((onTime / evaluated) * 100) : 0;
      return `
        <tr>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${dept.name}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center;">${finished}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center; color: #059669; font-weight: 700;">${onTime}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center; color: #e11d48; font-weight: 700;">${delayed}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center; color: #d97706; font-weight: 700;">${overdue}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: center; font-weight: 700;">${pace}%</td>
        </tr>
      `;
    })
    .join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>ChromaDiaries Executive Analysis Report</title>
        <style>
          @page { size: A4 portrait; margin: 15mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1e293b; margin: 0; padding: 20px; font-size: 12px; }
          .header { border-bottom: 2px solid #059669; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; }
          .title { font-size: 20px; font-weight: 800; color: #059669; letter-spacing: -0.5px; }
          .subtitle { font-size: 11px; color: #64748b; margin-top: 2px; }
          .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
          .kpi-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; text-align: center; }
          .kpi-value { font-size: 20px; font-weight: 800; color: #0f172a; margin-top: 4px; }
          .kpi-label { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
          th { background: #f1f5f9; padding: 8px 12px; text-align: left; font-size: 11px; font-weight: 700; color: #475569; border-bottom: 2px solid #cbd5e1; }
          .section-title { font-size: 14px; font-weight: 700; color: #0f172a; margin-bottom: 8px; border-left: 3px solid #059669; padding-left: 8px; }
          .footer { margin-top: 30px; font-size: 10px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 10px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display: flex; align-items: center; gap: 14px;">
            <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 48px; max-width: 190px; object-fit: contain;" />
            <div>
              <div class="title">ChromaDiaries Workspace</div>
              <div class="subtitle">Executive Operational Telemetry & Department Auditing Report</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 11px; color: #64748b;">
            <div>${format(new Date(), 'EEEE, MMMM dd, yyyy')}</div>
            <div style="font-weight: 700; color: #059669;">Official Executive Telemetry</div>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">Active Workload</div>
            <div class="kpi-value">${activeTasks.length}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Completed & Published</div>
            <div class="kpi-value" style="color: #059669;">${totalFinished}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">In Progress</div>
            <div class="kpi-value" style="color: #0284c7;">${totalInProgress}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Completion Ratio</div>
            <div class="kpi-value">${completionPct}%</div>
          </div>
        </div>

        <div class="section-title">Department Workload & Delivery Pacing</div>
        <table>
          <thead>
            <tr>
              <th>Department</th>
              <th>Slug</th>
              <th style="text-align: center;">Total Work</th>
              <th style="text-align: center;">Finished</th>
              <th style="text-align: center;">Pending</th>
              <th style="text-align: center;">Delivery Rate</th>
            </tr>
          </thead>
          <tbody>
            ${deptRowsHtml}
          </tbody>
        </table>

        <div class="section-title">Delivery Timing Audit (On-Time vs Delayed Deadlines)</div>
        <table>
          <thead>
            <tr>
              <th>Department</th>
              <th style="text-align: center;">Finished Deliveries</th>
              <th style="text-align: center;">On-Time Completed</th>
              <th style="text-align: center;">Delayed Completed</th>
              <th style="text-align: center;">Overdue Pending</th>
              <th style="text-align: center;">On-Time Reliability</th>
            </tr>
          </thead>
          <tbody>
            ${onTimeRowsHtml}
          </tbody>
        </table>

        <div class="section-title">Team Member Delivery & Accountability</div>
        <table>
          <thead>
            <tr>
              <th>Member Name</th>
              <th>Email</th>
              <th>Role</th>
              <th style="text-align: center;">Assigned</th>
              <th style="text-align: center;">Finished</th>
              <th style="text-align: center;">Pending</th>
            </tr>
          </thead>
          <tbody>
            ${membersRowsHtml}
          </tbody>
        </table>

        <div style="margin-top: 32px; padding-top: 14px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
          <div style="font-size: 10px; color: #94a3b8;">
            <div>Generated automatically by ChromaDiaries Workspace Studio (www.chromadiaries.in)</div>
            <div>Confidential Executive Telemetry • Official System Verification</div>
          </div>
          <div style="text-align: center; min-width: 180px;">
            <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 52px; max-width: 160px; object-fit: contain; margin: 0 auto 4px auto; display: block;" />
            <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 700; color: #0f172a;">
              Naseef Ugrapuram
            </div>
            <div style="font-size: 9px; font-weight: 600; color: #334155;">
              General Manager (GM)
            </div>
            <div style="font-size: 8px; color: #64748b;">
              Authorized Signatory • Executive Oversight
            </div>
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}
/**
 * Exports Dashboard Overview to PDF
 */
export function exportDashboardToPdf({
  tasks,
  statuses,
  departments,
  userName,
}: {
  tasks: Task[];
  statuses: TaskStatus[];
  departments: Department[];
  userName?: string;
}) {
  exportAnalysisToPdf({
    departments,
    tasks,
    statuses,
    members: [],
    weeklyTargets: {},
  });
}

/**
 * Exports Department Tasks to Excel-compatible CSV
 */
export function exportTasksToCSV(
  tasks: Task[],
  statuses: TaskStatus[],
  profiles: Profile[],
  departmentName: string
) {
  const rows: (string | number)[][] = [
    [`${departmentName.toUpperCase()} WORKSPACE - TASK INVENTORY`],
    ['Generated On', format(new Date(), 'yyyy-MM-dd HH:mm')],
    [],
    ['Task ID', 'Title', 'Category', 'Status', 'Author', 'Assignee', 'Deadline', 'Created At'],
  ];

  for (const t of tasks) {
    const s = statuses.find((st) => st.id === t.status_id);
    const assignee = profiles.find((p) => p.id === t.assigned_to || p.username === t.assigned_to);
    rows.push([
      t.auto_id || t.id.slice(0, 8),
      t.title,
      t.category || t.custom_fields?.category || '',
      s?.name || '',
      t.author_name || '',
      assignee?.full_name || t.assigned_to || 'Unassigned',
      t.deadline ? format(parseISO(t.deadline), 'yyyy-MM-dd') : '',
      t.created_at ? format(parseISO(t.created_at), 'yyyy-MM-dd HH:mm') : '',
    ]);
  }

  downloadExcelCsv(`${departmentName.replace(/\s+/g, '_')}_Tasks_${format(new Date(), 'yyyy-MM-dd')}`, rows);
}

/**
 * Exports Department Tasks to printable PDF Report
 */
export function exportTasksToPdf(
  tasks: Task[],
  statuses: TaskStatus[],
  profiles: Profile[],
  departmentName: string
) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to generate the PDF report.');
    return;
  }

  const rowsHtml = tasks
    .map((t) => {
      const s = statuses.find((st) => st.id === t.status_id);
      const assignee = profiles.find((p) => p.id === t.assigned_to || p.username === t.assigned_to);
      const deadlineStr = t.deadline ? format(parseISO(t.deadline), 'MMM dd, yyyy') : '—';
      const isPaused = t.is_paused || t.custom_fields?.is_paused;
      return `
        <tr>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-weight: 700; color: #059669;">
            ${t.auto_id || t.id.slice(0, 8)}
          </td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">
            ${t.title} ${isPaused ? '<span style="color:#d97706;font-size:10px;font-weight:700;">[PAUSED]</span>' : ''}
          </td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0;">${t.author_name || '—'}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0;">${t.category || 'General'}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${s?.name || 'Status'}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0;">${assignee?.full_name || 'Unassigned'}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${deadlineStr}</td>
        </tr>
      `;
    })
    .join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${departmentName} - Task Inventory Report</title>
        <style>
          @page { size: A4 landscape; margin: 12mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; margin: 0; padding: 16px; font-size: 11px; }
          .header { border-bottom: 2px solid #059669; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
          .title { font-size: 18px; font-weight: 800; color: #059669; }
          .subtitle { font-size: 11px; color: #64748b; margin-top: 2px; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th { background: #f1f5f9; padding: 8px 10px; text-align: left; font-size: 10px; font-weight: 700; color: #475569; border-bottom: 2px solid #cbd5e1; text-transform: uppercase; }
          .footer { margin-top: 24px; font-size: 10px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 8px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display: flex; align-items: center; gap: 14px;">
            <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 44px; max-width: 170px; object-fit: contain;" />
            <div>
              <div class="title">${departmentName} Workspace</div>
              <div class="subtitle">Official Assignment Inventory & Workload Telemetry</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 11px; color: #64748b;">
            <div>Total Tasks: <strong>${tasks.length}</strong></div>
            <div>${format(new Date(), 'EEEE, MMMM dd, yyyy')}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Title</th>
              <th>Author</th>
              <th>Category</th>
              <th>Status</th>
              <th>Assignee</th>
              <th>Deadline</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div style="margin-top: 24px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
          <div style="font-size: 10px; color: #94a3b8;">
            <div>Generated automatically by ChromaDiaries Workspace Studio (www.chromadiaries.in)</div>
            <div>Official ${departmentName} Assignment Record</div>
          </div>
          <div style="text-align: center; min-width: 180px;">
            <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 50px; max-width: 150px; object-fit: contain; margin: 0 auto 4px auto; display: block;" />
            <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 700; color: #0f172a;">
              Naseef Ugrapuram
            </div>
            <div style="font-size: 9px; font-weight: 600; color: #334155;">
              General Manager (GM)
            </div>
            <div style="font-size: 8px; color: #64748b;">
              Authorized Signatory • Department Operations
            </div>
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

function safeFormatDateStr(val?: string | null, pattern = 'yyyy-MM-dd HH:mm', fallback = '—'): string {
  if (!val) return fallback;
  try {
    const parsed = parseISO(val);
    if (isNaN(parsed.getTime())) {
      const d = new Date(val);
      return isNaN(d.getTime()) ? String(val) : format(d, pattern);
    }
    return format(parsed, pattern);
  } catch {
    return String(val);
  }
}

function escapeHtmlCell(val?: string | number | null): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatLogActionLabel(action: ActivityLog['action']): string {
  switch (action) {
    case 'created':
      return 'Created';
    case 'status_changed':
      return 'Status Changed';
    case 'assigned':
      return 'Assigned';
    case 'edited':
      return 'Edited';
    case 'archived':
      return 'Archived';
    default:
      return String(action || 'Activity');
  }
}

/**
 * Exports Department / Workspace Tasks WITH full Status Change & Activity Logs to CSV
 */
export function exportTasksWithLogsToCSV(
  tasks: Task[],
  statuses: TaskStatus[],
  profiles: Profile[],
  activityLogs: ActivityLog[],
  departmentName: string,
  departments?: Department[]
) {
  const showDept = Boolean(departments && departments.length > 0);
  const taskIdSet = new Set(tasks.map((t) => t.id));
  const relevantLogs = activityLogs
    .filter((l) => taskIdSet.has(l.task_id))
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  const logsByTask = new Map<string, ActivityLog[]>();
  for (const log of relevantLogs) {
    if (!logsByTask.has(log.task_id)) logsByTask.set(log.task_id, []);
    logsByTask.get(log.task_id)!.push(log);
  }

  const header1 = showDept
    ? [
        'Task ID',
        'Title',
        'Department',
        'Category',
        'Current Status',
        'Author',
        'Assignee',
        'Deadline',
        'Created Date',
        'Last Status Change Date',
        'Completed At',
        'Total Log Entries',
        'Status & Activity Log Timeline',
      ]
    : [
        'Task ID',
        'Title',
        'Category',
        'Current Status',
        'Author',
        'Assignee',
        'Deadline',
        'Created Date',
        'Last Status Change Date',
        'Completed At',
        'Total Log Entries',
        'Status & Activity Log Timeline',
      ];

  const rows: (string | number)[][] = [
    [`${departmentName.toUpperCase()} WORKSPACE - TASK DATA WITH STATUS & ACTIVITY LOGS`],
    ['Generated On', format(new Date(), 'yyyy-MM-dd HH:mm')],
    ['Total Tasks', tasks.length, 'Total Activity Logs', relevantLogs.length],
    [],
    ['=== SECTION 1: WORKSPACE TASKS WITH STATUS CHANGE TIMELINE ==='],
    header1,
  ];

  for (const t of tasks) {
    const s = statuses.find((st) => st.id === t.status_id);
    const assignee = profiles.find((p) => p.id === t.assigned_to || p.username === t.assigned_to);
    const dept = departments?.find((d) => d.id === t.department_id);
    const tLogs = logsByTask.get(t.id) || [];
    const statusChangeLogs = tLogs.filter((l) => l.action === 'status_changed');
    const lastStatusLog = statusChangeLogs.length > 0 ? statusChangeLogs[statusChangeLogs.length - 1] : null;

    const timelineSummary =
      tLogs.length > 0
        ? tLogs
            .map((l) => {
              const dt = safeFormatDateStr(l.created_at, 'yyyy-MM-dd HH:mm', '');
              const prevName = statuses.find((st) => st.id === l.previous_status_id)?.name;
              const nextName = statuses.find((st) => st.id === l.new_status_id)?.name;
              const actor = profiles.find((p) => p.id === l.changed_by)?.full_name || 'System';
              const transition =
                prevName && nextName
                  ? `${prevName} -> ${nextName}`
                  : nextName
                  ? `-> ${nextName}`
                  : formatLogActionLabel(l.action);
              const remarkPart = l.remarks ? ` [${l.remarks}]` : '';
              return `${dt}: ${formatLogActionLabel(l.action)} (${transition}) by ${actor}${remarkPart}`;
            })
            .join(' | ')
        : `Created ${safeFormatDateStr(t.created_at, 'yyyy-MM-dd HH:mm', '')} (No status changes logged)`;

    const baseRow: (string | number)[] = [
      t.auto_id || t.id.slice(0, 8),
      t.title,
    ];
    if (showDept) baseRow.push(dept?.name || '');
    baseRow.push(
      t.category || t.custom_fields?.category || '',
      s?.name || '',
      t.author_name || '',
      assignee?.full_name || t.assigned_to || 'Unassigned',
      t.deadline ? safeFormatDateStr(t.deadline, 'yyyy-MM-dd', '') : '',
      safeFormatDateStr(t.created_at, 'yyyy-MM-dd HH:mm', ''),
      lastStatusLog ? safeFormatDateStr(lastStatusLog.created_at, 'yyyy-MM-dd HH:mm', '') : '',
      t.completed_at ? safeFormatDateStr(t.completed_at, 'yyyy-MM-dd HH:mm', '') : '',
      tLogs.length,
      timelineSummary
    );
    rows.push(baseRow);
  }

  // Section 2: Detailed Row-by-Row Status Change & Activity Log Ledger
  rows.push([]);
  rows.push(['=== SECTION 2: DETAILED STATUS CHANGE & ACTIVITY LOG LEDGER ===']);
  rows.push(
    showDept
      ? ['Task ID', 'Task Title', 'Department', 'Log Date', 'Log Time', 'Action', 'Previous Status', 'New Status', 'Changed By', 'Remarks']
      : ['Task ID', 'Task Title', 'Log Date', 'Log Time', 'Action', 'Previous Status', 'New Status', 'Changed By', 'Remarks']
  );

  for (const t of tasks) {
    const dept = departments?.find((d) => d.id === t.department_id);
    const tLogs = logsByTask.get(t.id) || [];
    if (tLogs.length === 0) {
      const s = statuses.find((st) => st.id === t.status_id);
      const fallbackRow: (string | number)[] = [t.auto_id || t.id.slice(0, 8), t.title];
      if (showDept) fallbackRow.push(dept?.name || '');
      fallbackRow.push(
        safeFormatDateStr(t.created_at, 'yyyy-MM-dd', ''),
        safeFormatDateStr(t.created_at, 'HH:mm', ''),
        'Created',
        '',
        s?.name || '',
        'System',
        'Initial record (no status transition logged yet)'
      );
      rows.push(fallbackRow);
    } else {
      for (const l of tLogs) {
        const prevName = statuses.find((st) => st.id === l.previous_status_id)?.name || '';
        const nextName = statuses.find((st) => st.id === l.new_status_id)?.name || '';
        const actor = profiles.find((p) => p.id === l.changed_by)?.full_name || 'System';
        const logRow: (string | number)[] = [t.auto_id || t.id.slice(0, 8), t.title];
        if (showDept) logRow.push(dept?.name || '');
        logRow.push(
          safeFormatDateStr(l.created_at, 'yyyy-MM-dd', ''),
          safeFormatDateStr(l.created_at, 'HH:mm', ''),
          formatLogActionLabel(l.action),
          prevName,
          nextName,
          actor,
          l.remarks || ''
        );
        rows.push(logRow);
      }
    }
  }

  downloadExcelCsv(
    `${departmentName.replace(/\s+/g, '_')}_Tasks_With_Logs_${format(new Date(), 'yyyy-MM-dd')}`,
    rows
  );
}

/**
 * Exports Department / Workspace Tasks WITH Status Change & Activity Logs to printable PDF Report
 */
export function exportTasksWithLogsToPdf(
  tasks: Task[],
  statuses: TaskStatus[],
  profiles: Profile[],
  activityLogs: ActivityLog[],
  departmentName: string,
  departments?: Department[]
) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to generate the PDF report.');
    return;
  }

  const showDept = Boolean(departments && departments.length > 0);
  const taskIdSet = new Set(tasks.map((t) => t.id));
  const relevantLogs = activityLogs
    .filter((l) => taskIdSet.has(l.task_id))
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  const logsByTask = new Map<string, ActivityLog[]>();
  for (const log of relevantLogs) {
    if (!logsByTask.has(log.task_id)) logsByTask.set(log.task_id, []);
    logsByTask.get(log.task_id)!.push(log);
  }

  const statusChangeTotal = relevantLogs.filter((l) => l.action === 'status_changed').length;
  const colSpan = showDept ? 9 : 8;

  const rowsHtml = tasks
    .map((t) => {
      const s = statuses.find((st) => st.id === t.status_id);
      const assignee = profiles.find((p) => p.id === t.assigned_to || p.username === t.assigned_to);
      const dept = departments?.find((d) => d.id === t.department_id);
      const deadlineStr = t.deadline ? safeFormatDateStr(t.deadline, 'MMM dd, yyyy') : '—';
      const createdStr = safeFormatDateStr(t.created_at, 'MMM dd, yyyy');
      const isPaused = t.is_paused || t.custom_fields?.is_paused;

      const tLogs = logsByTask.get(t.id) || [];
      const statusLogs = tLogs.filter((l) => l.action === 'status_changed');
      const lastChange = statusLogs.length > 0 ? statusLogs[statusLogs.length - 1] : null;
      const lastChangeStr = lastChange ? safeFormatDateStr(lastChange.created_at, 'MMM dd, yyyy HH:mm') : '—';

      const logsHtml =
        tLogs.length > 0
          ? tLogs
              .map((l) => {
                const prevName = statuses.find((st) => st.id === l.previous_status_id)?.name;
                const nextName = statuses.find((st) => st.id === l.new_status_id)?.name;
                const actor = profiles.find((p) => p.id === l.changed_by)?.full_name || 'System';
                const dtStr = safeFormatDateStr(l.created_at, 'MMM dd, yyyy · hh:mm a');
                const badgeColor =
                  l.action === 'status_changed'
                    ? 'background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;'
                    : l.action === 'created'
                    ? 'background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;'
                    : 'background:#f8fafc;color:#475569;border:1px solid #cbd5e1;';

                const transitionHtml =
                  prevName && nextName
                    ? `<strong>${escapeHtmlCell(prevName)}</strong> &rarr; <strong style="color:#059669;">${escapeHtmlCell(nextName)}</strong>`
                    : nextName
                    ? `Set to <strong style="color:#059669;">${escapeHtmlCell(nextName)}</strong>`
                    : '';

                return `
                  <div class="log-item">
                    <span class="log-date">${escapeHtmlCell(dtStr)}</span>
                    <span class="log-badge" style="${badgeColor}">${escapeHtmlCell(formatLogActionLabel(l.action))}</span>
                    ${transitionHtml ? `<span class="log-transition">${transitionHtml}</span>` : ''}
                    <span class="log-actor">by ${escapeHtmlCell(actor)}</span>
                    ${l.remarks ? `<span class="log-remark">— "${escapeHtmlCell(l.remarks)}"</span>` : ''}
                  </div>
                `;
              })
              .join('')
          : `<div class="log-empty">Created on ${escapeHtmlCell(safeFormatDateStr(t.created_at, 'MMM dd, yyyy · hh:mm a'))}${
              t.completed_at
                ? ` &nbsp;|&nbsp; Completed on ${escapeHtmlCell(safeFormatDateStr(t.completed_at, 'MMM dd, yyyy · hh:mm a'))}`
                : ''
            } &nbsp;·&nbsp; No status change logs recorded yet.</div>`;

      return `
        <tr class="task-row">
          <td style="padding: 8px 10px; font-family: monospace; font-weight: 700; color: #059669; white-space: nowrap;">
            ${escapeHtmlCell(t.auto_id || t.id.slice(0, 8))}
          </td>
          <td style="padding: 8px 10px; font-weight: 700; color: #0f172a;">
            ${escapeHtmlCell(t.title)} ${isPaused ? '<span style="color:#d97706;font-size:9px;font-weight:700;">[PAUSED]</span>' : ''}
          </td>
          ${showDept ? `<td style="padding: 8px 10px;">${escapeHtmlCell(dept?.name || '—')}</td>` : ''}
          <td style="padding: 8px 10px;">${escapeHtmlCell(t.category || t.custom_fields?.category || 'General')}</td>
          <td style="padding: 8px 10px; font-weight: 700; color: #0f172a;">${escapeHtmlCell(s?.name || 'Status')}</td>
          <td style="padding: 8px 10px;">${escapeHtmlCell(assignee?.full_name || 'Unassigned')}</td>
          <td style="padding: 8px 10px; font-family: monospace; font-size: 10px;">${escapeHtmlCell(createdStr)}</td>
          <td style="padding: 8px 10px; font-family: monospace; font-size: 10px;">${escapeHtmlCell(deadlineStr)}</td>
          <td style="padding: 8px 10px; font-family: monospace; font-size: 10px; color: #047857; font-weight: 600;">${escapeHtmlCell(lastChangeStr)}</td>
        </tr>
        <tr class="log-row">
          <td colspan="${colSpan}" style="padding: 0 10px 10px 24px; border-bottom: 1.5px solid #cbd5e1; background: #f8fafc;">
            <div class="log-box">
              <div class="log-box-title">Activity &amp; Status Change Log (${tLogs.length})</div>
              ${logsHtml}
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${escapeHtmlCell(departmentName)} - Task Report With Activity Logs</title>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; margin: 0; padding: 14px; font-size: 10.5px; }
          .header { border-bottom: 2px solid #059669; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }
          .title { font-size: 17px; font-weight: 800; color: #059669; }
          .subtitle { font-size: 10.5px; color: #64748b; margin-top: 2px; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          th { background: #f1f5f9; padding: 7px 10px; text-align: left; font-size: 9.5px; font-weight: 700; color: #475569; border-bottom: 2px solid #cbd5e1; text-transform: uppercase; }
          .task-row { page-break-inside: avoid; background: #ffffff; border-top: 1px solid #e2e8f0; }
          .log-row { page-break-inside: avoid; }
          .log-box { border-left: 3px solid #10b981; padding: 6px 10px; margin-top: 2px; background: #ffffff; border-radius: 0 6px 6px 0; border-top: 1px solid #e2e8f0; border-right: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; }
          .log-box-title { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; color: #059669; margin-bottom: 4px; }
          .log-item { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 3px 0; border-bottom: 1px dashed #e2e8f0; font-size: 9.5px; }
          .log-item:last-child { border-bottom: none; }
          .log-date { font-family: monospace; font-weight: 700; color: #334155; background: #f1f5f9; padding: 1px 5px; border-radius: 4px; }
          .log-badge { font-size: 8.5px; font-weight: 700; text-transform: uppercase; padding: 1px 6px; border-radius: 999px; }
          .log-transition { color: #0f172a; }
          .log-actor { color: #64748b; font-size: 9px; }
          .log-remark { color: #475569; font-style: italic; }
          .log-empty { font-size: 9.5px; color: #64748b; font-style: italic; }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display: flex; align-items: center; gap: 14px;">
            <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 44px; max-width: 170px; object-fit: contain;" />
            <div>
              <div class="title">${escapeHtmlCell(departmentName)} Workspace — Full Data &amp; Status Logs</div>
              <div class="subtitle">Task Inventory with Chronological Status Transition History &amp; Dates</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 10.5px; color: #64748b;">
            <div>Tasks: <strong>${tasks.length}</strong> &nbsp;|&nbsp; Status Changes: <strong>${statusChangeTotal}</strong> &nbsp;|&nbsp; Total Logs: <strong>${relevantLogs.length}</strong></div>
            <div>${format(new Date(), 'EEEE, MMMM dd, yyyy · hh:mm a')}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Title</th>
              ${showDept ? '<th>Department</th>' : ''}
              <th>Category</th>
              <th>Current Status</th>
              <th>Assignee</th>
              <th>Created</th>
              <th>Deadline</th>
              <th>Last Status Change</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div style="margin-top: 22px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
          <div style="font-size: 10px; color: #94a3b8;">
            <div>Generated automatically by ChromaDiaries Workspace Studio (www.chromadiaries.in)</div>
            <div>Official ${escapeHtmlCell(departmentName)} Task &amp; Activity Audit Record</div>
          </div>
          <div style="text-align: center; min-width: 180px;">
            <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 50px; max-width: 150px; object-fit: contain; margin: 0 auto 4px auto; display: block;" />
            <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 700; color: #0f172a;">
              Naseef Ugrapuram
            </div>
            <div style="font-size: 9px; font-weight: 600; color: #334155;">
              General Manager (GM)
            </div>
            <div style="font-size: 8px; color: #64748b;">
              Authorized Signatory • Department Operations
            </div>
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

/**
 * Exports Programme Workspace data to CSV (Normal or With Activity Logs)
 */
export function exportProgrammesToCSV(
  programmes: Programme[],
  programmeTasks: ProgrammeTask[],
  profiles: Profile[],
  activities?: ProgrammeActivity[],
  includeLogs = false
) {
  const actByProg = new Map<string, ProgrammeActivity[]>();
  if (includeLogs && activities) {
    const sorted = [...activities].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    for (const act of sorted) {
      if (!actByProg.has(act.programme_id)) actByProg.set(act.programme_id, []);
      actByProg.get(act.programme_id)!.push(act);
    }
  }

  const rows: (string | number)[][] = [
    [includeLogs ? 'PROGRAMME WORKSPACE - FULL DATA WITH ACTIVITY LOGS' : 'PROGRAMME WORKSPACE - INVENTORY'],
    ['Generated On', format(new Date(), 'yyyy-MM-dd HH:mm')],
    [],
    includeLogs
      ? ['Programme ID', 'Title', 'Category', 'Status', 'Deadline', 'Venue', 'Assignee', 'Tasks Completed', 'Created At', 'Last Updated', 'Activity Log Count', 'Activity & Status Log Timeline']
      : ['Programme ID', 'Title', 'Category', 'Status', 'Deadline', 'Venue', 'Assignee', 'Tasks Completed', 'Created At'],
  ];

  for (const p of programmes) {
    const pTasks = programmeTasks.filter((t) => t.programme_id === p.id);
    const done = pTasks.filter((t) => t.status === 'Completed').length;
    const assignee = profiles.find((u) => u.id === p.assigned_to);
    const statusLabel = p.is_paused ? `${p.status} (Paused)` : p.status;

    if (!includeLogs) {
      rows.push([
        p.unique_code,
        p.title,
        p.category,
        statusLabel,
        p.deadline || '',
        p.venue || '',
        assignee?.full_name || 'Unassigned',
        `${done}/${pTasks.length}`,
        safeFormatDateStr(p.created_at, 'yyyy-MM-dd HH:mm', ''),
      ]);
    } else {
      const pActs = actByProg.get(p.id) || [];
      const timeline =
        pActs.length > 0
          ? pActs
              .map((a) => `${safeFormatDateStr(a.created_at, 'yyyy-MM-dd HH:mm', '')}: ${a.action} (${a.details}) by ${a.user_name}`)
              .join(' | ')
          : `Created ${safeFormatDateStr(p.created_at, 'yyyy-MM-dd HH:mm', '')}`;

      rows.push([
        p.unique_code,
        p.title,
        p.category,
        statusLabel,
        p.deadline || '',
        p.venue || '',
        assignee?.full_name || 'Unassigned',
        `${done}/${pTasks.length}`,
        safeFormatDateStr(p.created_at, 'yyyy-MM-dd HH:mm', ''),
        safeFormatDateStr(p.updated_at, 'yyyy-MM-dd HH:mm', ''),
        pActs.length,
        timeline,
      ]);
    }
  }

  if (includeLogs) {
    rows.push([]);
    rows.push(['=== SECTION 2: DETAILED PROGRAMME ACTIVITY & STATUS LOG LEDGER ===']);
    rows.push(['Programme ID', 'Programme Title', 'Log Date', 'Log Time', 'Action', 'User', 'Details']);
    for (const p of programmes) {
      const pActs = actByProg.get(p.id) || [];
      for (const a of pActs) {
        rows.push([
          p.unique_code,
          p.title,
          safeFormatDateStr(a.created_at, 'yyyy-MM-dd', ''),
          safeFormatDateStr(a.created_at, 'HH:mm', ''),
          a.action || '',
          a.user_name || 'System',
          a.details || '',
        ]);
      }
    }
  }

  downloadExcelCsv(
    `Programme_Workspace_${includeLogs ? 'With_Logs_' : ''}${format(new Date(), 'yyyy-MM-dd')}`,
    rows
  );
}

/**
 * Exports Programme Workspace data to Printable PDF (Normal or With Activity Logs)
 */
export function exportProgrammesToPdf(
  programmes: Programme[],
  programmeTasks: ProgrammeTask[],
  profiles: Profile[],
  activities?: ProgrammeActivity[],
  includeLogs = false
) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to generate the PDF report.');
    return;
  }

  const actByProg = new Map<string, ProgrammeActivity[]>();
  if (includeLogs && activities) {
    const sorted = [...activities].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    for (const act of sorted) {
      if (!actByProg.has(act.programme_id)) actByProg.set(act.programme_id, []);
      actByProg.get(act.programme_id)!.push(act);
    }
  }

  const rowsHtml = programmes
    .map((p) => {
      const pTasks = programmeTasks.filter((t) => t.programme_id === p.id);
      const done = pTasks.filter((t) => t.status === 'Completed').length;
      const assignee = profiles.find((u) => u.id === p.assigned_to);
      const pActs = actByProg.get(p.id) || [];

      const mainRow = `
        <tr style="border-top: 1px solid #e2e8f0; page-break-inside: avoid;">
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-weight: 700; color: #7c3aed;">${escapeHtmlCell(p.unique_code)}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 700;">${escapeHtmlCell(p.title)} ${p.is_paused ? '<span style="color:#d97706;font-size:9px;">[PAUSED]</span>' : ''}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0;">${escapeHtmlCell(p.category)}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 700;">${escapeHtmlCell(p.status)}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0;">${escapeHtmlCell(assignee?.full_name || 'Unassigned')}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0;">${escapeHtmlCell(p.venue || '—')}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${escapeHtmlCell(p.deadline || '—')}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-weight: 700;">${done}/${pTasks.length}</td>
        </tr>
      `;

      if (!includeLogs) return mainRow;

      const logsHtml =
        pActs.length > 0
          ? pActs
              .map(
                (a) => `
                  <div style="display:flex;flex-wrap:wrap;gap:6px;padding:3px 0;border-bottom:1px dashed #e2e8f0;font-size:9.5px;">
                    <span style="font-family:monospace;font-weight:700;background:#f1f5f9;padding:1px 5px;border-radius:4px;">${escapeHtmlCell(safeFormatDateStr(a.created_at, 'MMM dd, yyyy · hh:mm a'))}</span>
                    <span style="font-weight:700;color:#7c3aed;">${escapeHtmlCell(a.action)}</span>
                    <span>${escapeHtmlCell(a.details)}</span>
                    <span style="color:#64748b;">by ${escapeHtmlCell(a.user_name)}</span>
                  </div>
                `
              )
              .join('')
          : `<div style="font-size:9.5px;color:#64748b;font-style:italic;">Created on ${escapeHtmlCell(safeFormatDateStr(p.created_at, 'MMM dd, yyyy · hh:mm a'))} · No activity logs recorded yet.</div>`;

      return `
        ${mainRow}
        <tr style="page-break-inside: avoid;">
          <td colspan="8" style="padding: 4px 10px 10px 24px; border-bottom: 1.5px solid #cbd5e1; background: #f8fafc;">
            <div style="border-left: 3px solid #7c3aed; padding: 6px 10px; background: #ffffff; border-radius: 0 6px 6px 0; border: 1px solid #e2e8f0; border-left-width: 3px; border-left-color: #7c3aed;">
              <div style="font-size:9px;font-weight:800;text-transform:uppercase;color:#7c3aed;margin-bottom:4px;">Activity &amp; Status Change Log (${pActs.length})</div>
              ${logsHtml}
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Programme Workspace ${includeLogs ? 'With Activity Logs ' : ''}Report</title>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; margin: 0; padding: 16px; font-size: 10.5px; }
          .header { border-bottom: 2px solid #7c3aed; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }
          .title { font-size: 17px; font-weight: 800; color: #7c3aed; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          th { background: #f1f5f9; padding: 7px 10px; text-align: left; font-size: 9.5px; font-weight: 700; color: #475569; border-bottom: 2px solid #cbd5e1; text-transform: uppercase; }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display: flex; align-items: center; gap: 14px;">
            <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 44px; max-width: 170px; object-fit: contain;" />
            <div>
              <div class="title">Programme Workspace${includeLogs ? ' — Full Data &amp; Activity Logs' : ''}</div>
              <div style="font-size:10.5px;color:#64748b;">${includeLogs ? 'Programme Inventory with Chronological Status & Activity History' : 'Official Programme Inventory Report'}</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 10.5px; color: #64748b;">
            <div>Total Programmes: <strong>${programmes.length}</strong></div>
            <div>${format(new Date(), 'EEEE, MMMM dd, yyyy · hh:mm a')}</div>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Title</th>
              <th>Category</th>
              <th>Status</th>
              <th>Assignee</th>
              <th>Venue</th>
              <th>Deadline</th>
              <th>Tasks</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div style="margin-top: 22px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
          <div style="font-size: 10px; color: #94a3b8;">
            <div>Generated automatically by ChromaDiaries Workspace Studio (www.chromadiaries.in)</div>
            <div>Official Programme Operations Record</div>
          </div>
          <div style="text-align: center; min-width: 180px;">
            <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 50px; max-width: 150px; object-fit: contain; margin: 0 auto 4px auto; display: block;" />
            <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 700; color: #0f172a;">Naseef Ugrapuram</div>
            <div style="font-size: 9px; font-weight: 600; color: #334155;">General Manager (GM)</div>
            <div style="font-size: 8px; color: #64748b;">Authorized Signatory • Programme Operations</div>
          </div>
        </div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}
/**
 * Exports Audit Activity Logs to Excel (CSV)
 */
export function exportAuditLogsToExcel(logs: any[]) {
  const rows: (string | number)[][] = [
    ['CHROMADIARIES WORKSPACE - COMPREHENSIVE SYSTEM AUDIT TRAIL'],
    ['Generated On', format(new Date(), 'yyyy-MM-dd HH:mm')],
    [],
    ['Date & Time', 'Actor Name', 'Role', 'Category', 'Action Taken', 'Subject / Target', 'Department', 'Detailed Remarks'],
  ];

  for (const log of logs) {
    const timeStr = log.created_at ? format(parseISO(log.created_at), 'yyyy-MM-dd HH:mm:ss') : 'N/A';
    rows.push([
      timeStr,
      log.actor_name || 'System / Member',
      log.actor_role || 'member',
      (log.category || 'general').toUpperCase(),
      log.action || 'Activity Event',
      log.target_name || log.task_id || 'System Asset',
      log.department_name || 'Organization-wide',
      log.details || log.remarks || '',
    ]);
  }

  downloadExcelCsv(`ChromaDiaries_System_Audit_Logs_${format(new Date(), 'yyyy-MM-dd')}`, rows);
}

/**
 * Exports Audit Activity Logs to printable PDF Report
 */
export function exportAuditLogsToPdf(logs: any[]) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to generate the PDF report.');
    return;
  }

  const rowsHtml = logs
    .map((l) => {
      const timeStr = l.created_at ? format(parseISO(l.created_at), 'yyyy-MM-dd HH:mm') : '—';
      return `
        <tr>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-size: 11px;">${timeStr}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 700;">${l.actor_name || 'Member'}<br><span style="font-size: 10px; color: #64748b; text-transform: uppercase;">${l.actor_role || 'member'}</span></td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 700; text-transform: uppercase; font-size: 10px;">${l.category || 'SYSTEM'}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${l.action}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0;">${l.target_name || l.task_id || '—'}<br><span style="font-size: 10px; color: #64748b;">${l.department_name || 'All'}</span></td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-size: 11px;">${l.details || l.remarks || '—'}</td>
        </tr>
      `;
    })
    .join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>ChromaDiaries System Audit Trail</title>
        <style>
          @page { size: A4 portrait; margin: 15mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; margin: 0; padding: 20px; font-size: 11px; }
          .header { border-bottom: 2px solid #059669; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
          .title { font-size: 18px; font-weight: 800; color: #059669; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th { background: #f1f5f9; padding: 8px 10px; text-align: left; font-size: 10px; font-weight: 700; color: #475569; border-bottom: 2px solid #cbd5e1; }
          .footer { margin-top: 24px; font-size: 10px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 8px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display: flex; align-items: center; gap: 14px;">
            <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 44px; max-width: 170px; object-fit: contain;" />
            <div>
              <div class="title">ChromaDiaries System Audit Logs</div>
              <div style="font-size: 11px; color: #64748b; margin-top: 2px;">Governance and Task Activity Trails</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 11px; color: #64748b;">
            <div>Events: <strong>${logs.length}</strong></div>
            <div>${format(new Date(), 'EEEE, MMMM dd, yyyy')}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Log ID</th>
              <th>Action</th>
              <th>Task ID</th>
              <th>Remarks / Changes</th>
              <th>Timestamp</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div style="margin-top: 24px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
          <div style="font-size: 10px; color: #94a3b8;">
            <div>ChromaDiaries Workspace Governance • www.chromadiaries.in</div>
            <div>Official Security & Audit Ledger</div>
          </div>
          <div style="text-align: center; min-width: 180px;">
            <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 50px; max-width: 150px; object-fit: contain; margin: 0 auto 4px auto; display: block;" />
            <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 700; color: #0f172a;">
              Naseef Ugrapuram
            </div>
            <div style="font-size: 9px; font-weight: 600; color: #334155;">
              General Manager (GM)
            </div>
            <div style="font-size: 8px; color: #64748b;">
              Authorized Signatory • System Integrity
            </div>
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

// =============================================================================
// FINANCIAL WORKSPACE EXPORTS (LEDGER, DONATIONS, WHERE MONEY IS)
// =============================================================================

export function exportLedgerToExcel(entries: LedgerEntry[]) {
  const rows: (string | number)[][] = [
    ['CHROMADIARIES FINANCIAL WORKSPACE - CASH LEDGER (INCOME & EXPENSE)'],
    ['Official Organization Ledger', 'www.chromadiaries.in'],
    ['Exported On', format(new Date(), 'yyyy-MM-dd HH:mm')],
    [],
    ['N.o', 'Bill.No', 'Date', 'Item', 'Credit (Income)', 'Debit (Expense)', 'Remark', 'Category', 'Payment Mode'],
  ];

  let totalCredit = 0;
  let totalDebit = 0;

  for (const e of entries) {
    if (e.credit) totalCredit += e.credit;
    if (e.debit) totalDebit += e.debit;

    rows.push([
      e.serial_no || '',
      e.bill_no || '',
      e.date,
      e.item,
      e.credit !== null && e.credit !== undefined ? e.credit : '',
      e.debit !== null && e.debit !== undefined ? e.debit : '',
      e.remark || '',
      e.category || '',
      e.payment_mode || '',
    ]);
  }

  rows.push([]);
  rows.push(['', '', '', 'TOTAL CREDIT (INCOME)', totalCredit, '', '', '', '']);
  rows.push(['', '', '', 'TOTAL DEBIT (EXPENSES)', '', totalDebit, '', '', '']);
  rows.push(['', '', '', 'NET CASH BALANCE', totalCredit - totalDebit, '', '', '', '']);

  downloadExcelCsv(`ChromaDiaries_Ledger_${format(new Date(), 'yyyy-MM-dd')}`, rows);
}

export function exportLedgerToPdf(
  entries: LedgerEntry[],
  totalCredit: number,
  totalDebit: number,
  netBalance: number
) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to export the PDF report.');
    return;
  }

  const rowsHtml = entries
    .map(
      (e) => `
      <tr>
        <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-weight: 700;">${e.serial_no || '—'}</td>
        <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-weight: 700; color: #047857;">${e.bill_no ? escapeHtml(e.bill_no) : '—'}</td>
        <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${e.date}</td>
        <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${e.item}</td>
        <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: right; color: #059669; font-weight: 700;">${e.credit ? '₹' + e.credit.toLocaleString('en-IN') : '—'}</td>
        <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: right; color: #e11d48; font-weight: 700;">${e.debit ? '₹' + e.debit.toLocaleString('en-IN') : '—'}</td>
        <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; color: #475569;">${e.remark || ''}</td>
        <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; color: #64748b;">${e.payment_mode || 'Cash'}</td>
      </tr>
    `
    )
    .join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>ChromaDiaries Income & Expense Ledger</title>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; margin: 0; padding: 15px; font-size: 11px; }
          .header { border-bottom: 3px solid #059669; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
          .title { font-size: 20px; font-weight: 800; color: #059669; }
          .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 16px; }
          .summary-card { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 14px; text-align: center; }
          .summary-card-val { font-size: 18px; font-weight: 800; margin-top: 3px; }
          .summary-card-lbl { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #64748b; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          th { background: #059669; color: #ffffff; padding: 7px 8px; text-align: left; font-size: 10px; font-weight: 700; text-transform: uppercase; }
          th.right { text-align: right; }
          .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #cbd5e1; font-size: 9px; color: #94a3b8; display: flex; justify-content: space-between; }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display: flex; align-items: center; gap: 14px;">
            <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 46px; max-width: 180px; object-fit: contain;" />
            <div>
              <div class="title">Income and Expense Ledger</div>
              <div style="font-size: 11px; color: #64748b; margin-top: 2px;">Official Financial Records & General Journal</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 10px; color: #64748b;">
            <div>Generated: <strong>${format(new Date(), 'EEEE, MMMM dd, yyyy HH:mm')}</strong></div>
            <div>www.chromadiaries.in</div>
          </div>
        </div>

        <div class="summary-grid">
          <div class="summary-card">
            <div class="summary-card-lbl">Total Credit (Income)</div>
            <div class="summary-card-val" style="color: #059669;">₹${totalCredit.toLocaleString('en-IN')}</div>
          </div>
          <div class="summary-card">
            <div class="summary-card-lbl">Total Debit (Expense)</div>
            <div class="summary-card-val" style="color: #e11d48;">₹${totalDebit.toLocaleString('en-IN')}</div>
          </div>
          <div class="summary-card">
            <div class="summary-card-lbl">Net Book Balance</div>
            <div class="summary-card-val" style="color: #0f172a;">₹${netBalance.toLocaleString('en-IN')}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>N.o</th>
              <th>Bill.No</th>
              <th>Date</th>
              <th>Item / Particulars</th>
              <th class="right">Credit (₹)</th>
              <th class="right">Debit (₹)</th>
              <th>Remark</th>
              <th>Mode</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div style="margin-top: 28px; padding-top: 12px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
          <div style="font-size: 9px; color: #94a3b8;">
            <div>ChromaDiaries Studio Operations • Official Financial Ledger</div>
            <div>Confidential Internal Document</div>
          </div>
          <div style="text-align: center; min-width: 180px;">
            <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 52px; max-width: 160px; object-fit: contain; margin: 0 auto 4px auto; display: block;" />
            <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 700; color: #0f172a;">
              Naseef Ugrapuram
            </div>
            <div style="font-size: 9px; font-weight: 600; color: #334155;">
              General Manager (GM)
            </div>
            <div style="font-size: 8px; color: #64748b;">
              Authorized Signatory • Financial Controller
            </div>
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}
export function exportStudentDonationsToExcel(donations: StudentDonation[]) {
  const rows: (string | number)[][] = [
    ['CHROMADIARIES FINANCIAL WORKSPACE - STUDENT DONATIONS CONTROL'],
    ['Exported On', format(new Date(), 'yyyy-MM-dd HH:mm')],
    [],
    ['Student ID', 'Student Name', 'Class / Batch', 'Phone', 'Pledged (₹)', 'Collected (₹)', 'Remaining Due (₹)', 'Status', 'Payment Mode', 'Receipt No', 'Date', 'Remarks'],
  ];

  let totalPledged = 0;
  let totalCollected = 0;

  for (const d of donations) {
    totalPledged += d.pledged_amount;
    totalCollected += d.collected_amount;
    const due = Math.max(0, d.pledged_amount - d.collected_amount);

    rows.push([
      d.student_id || '',
      d.student_name,
      d.batch_or_class || '',
      d.phone || '',
      d.pledged_amount,
      d.collected_amount,
      due,
      d.status.toUpperCase(),
      d.payment_mode || '',
      d.receipt_no || '',
      d.date,
      d.remarks || '',
    ]);
  }

  rows.push([]);
  rows.push(['', '', '', 'TOTAL PLEDGED', totalPledged, '', '', '', '', '', '', '']);
  rows.push(['', '', '', 'TOTAL COLLECTED', '', totalCollected, '', '', '', '', '', '']);
  rows.push(['', '', '', 'OUTSTANDING DUE', '', '', totalPledged - totalCollected, '', '', '', '', '']);

  downloadExcelCsv(`ChromaDiaries_Student_Donations_${format(new Date(), 'yyyy-MM-dd')}`, rows);
}

export function exportStudentDonationsToPdf(donations: StudentDonation[]) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to export the PDF report.');
    return;
  }

  let totalPledged = 0;
  let totalCollected = 0;
  for (const d of donations) {
    totalPledged += d.pledged_amount;
    totalCollected += d.collected_amount;
  }
  const outstanding = Math.max(0, totalPledged - totalCollected);

  const rowsHtml = donations
    .map((d) => {
      const due = Math.max(0, d.pledged_amount - d.collected_amount);
      const statusColor = d.status === 'paid' ? '#059669' : d.status === 'partial' ? '#d97706' : '#e11d48';
      return `
        <tr>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-weight: 700;">${d.student_id || '—'}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${d.student_name}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">${d.batch_or_class || '—'}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: right;">₹${d.pledged_amount.toLocaleString('en-IN')}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: 700; color: #059669;">₹${d.collected_amount.toLocaleString('en-IN')}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: right; color: ${due > 0 ? '#e11d48' : '#64748b'}; font-weight: 700;">${due > 0 ? '₹' + due.toLocaleString('en-IN') : 'Cleared'}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: 700; color: ${statusColor}; text-transform: uppercase;">${d.status}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">${d.payment_mode || 'Cash'}</td>
          <td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${d.receipt_no || '—'}</td>
        </tr>
      `;
    })
    .join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>ChromaDiaries Student Donations Control</title>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; margin: 0; padding: 15px; font-size: 11px; }
          .header { border-bottom: 3px solid #0284c7; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
          .title { font-size: 20px; font-weight: 800; color: #0284c7; }
          .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 16px; }
          .summary-card { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 14px; text-align: center; }
          .summary-card-val { font-size: 18px; font-weight: 800; margin-top: 3px; }
          .summary-card-lbl { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #64748b; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          th { background: #0284c7; color: #ffffff; padding: 7px 8px; text-align: left; font-size: 10px; font-weight: 700; text-transform: uppercase; }
          th.right { text-align: right; }
          .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #cbd5e1; font-size: 9px; color: #94a3b8; display: flex; justify-content: space-between; }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display: flex; align-items: center; gap: 14px;">
            <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 46px; max-width: 180px; object-fit: contain;" />
            <div>
              <div class="title">Student Donations Control Report</div>
              <div style="font-size: 11px; color: #64748b; margin-top: 2px;">Fundraising Accountability & Contributor Ledger</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 10px; color: #64748b;">
            <div>Generated: <strong>${format(new Date(), 'EEEE, MMMM dd, yyyy HH:mm')}</strong></div>
            <div>www.chromadiaries.in</div>
          </div>
        </div>

        <div class="summary-grid">
          <div class="summary-card">
            <div class="summary-card-lbl">Total Pledged</div>
            <div class="summary-card-val" style="color: #0284c7;">₹${totalPledged.toLocaleString('en-IN')}</div>
          </div>
          <div class="summary-card">
            <div class="summary-card-lbl">Total Collected</div>
            <div class="summary-card-val" style="color: #059669;">₹${totalCollected.toLocaleString('en-IN')}</div>
          </div>
          <div class="summary-card">
            <div class="summary-card-lbl">Outstanding Due</div>
            <div class="summary-card-val" style="color: #e11d48;">₹${outstanding.toLocaleString('en-IN')}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Student Name</th>
              <th>Batch / Class</th>
              <th class="right">Pledged (₹)</th>
              <th class="right">Collected (₹)</th>
              <th class="right">Due (₹)</th>
              <th>Status</th>
              <th>Mode</th>
              <th>Receipt</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div style="margin-top: 28px; padding-top: 12px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
          <div style="font-size: 9px; color: #94a3b8;">
            <div>ChromaDiaries Student Campaign Oversight • Official Document</div>
            <div>Confidential Internal Records</div>
          </div>
          <div style="text-align: center; min-width: 180px;">
            <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 52px; max-width: 160px; object-fit: contain; margin: 0 auto 4px auto; display: block;" />
            <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 700; color: #0f172a;">
              Naseef Ugrapuram
            </div>
            <div style="font-size: 9px; font-weight: 600; color: #334155;">
              General Manager (GM)
            </div>
            <div style="font-size: 8px; color: #64748b;">
              Authorized Signatory • Campaign Controller
            </div>
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}
/**
 * Prints an official ChromaDiaries donation receipt for a single student
 */
export function exportSingleStudentReceiptPdf(student: StudentDonation) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to export the receipt PDF.');
    return;
  }

  const due = Math.max(0, student.pledged_amount - student.collected_amount);
  const isPaid = student.collected_amount >= student.pledged_amount;
  const isPartial = student.collected_amount > 0 && !isPaid;
  const statusColor = isPaid ? '#059669' : isPartial ? '#d97706' : '#e11d48';
  const statusLabel = isPaid ? 'PAID FULLY' : isPartial ? 'PARTIALLY PAID' : 'PAYMENT PENDING';

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Receipt - ${student.student_name} (${student.admission_no || student.student_id || ''})</title>
        <style>
          @page { size: A5 landscape; margin: 10mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 20px; background: #fff; }
          .receipt-box { border: 2px solid #0f172a; border-radius: 12px; padding: 24px; position: relative; background: #fafafa; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 18px; }
          .logo-title { font-size: 22px; font-weight: 800; color: #059669; letter-spacing: -0.5px; }
          .subtitle { font-size: 11px; color: #64748b; font-weight: 500; }
          .receipt-tag { background: #0f172a; color: #fff; padding: 4px 12px; border-radius: 6px; font-size: 11px; font-weight: 700; text-transform: uppercase; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 20px; }
          .field-lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-bottom: 3px; }
          .field-val { font-size: 14px; font-weight: 700; color: #0f172a; }
          .amount-box { background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 14px; display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; gap: 10px; margin-bottom: 20px; }
          .status-badge { display: inline-block; padding: 5px 12px; border-radius: 20px; font-size: 12px; font-weight: 800; color: #fff; background: ${statusColor}; }
          .footer { display: flex; justify-content: space-between; align-items: flex-end; padding-top: 14px; border-top: 1px dashed #cbd5e1; }
          .sign-line { border-top: 1.5px solid #0f172a; width: 140px; margin-top: 30px; text-align: center; font-size: 10px; font-weight: 700; }
        </style>
      </head>
      <body>
        <div class="receipt-box">
          <div class="header">
            <div style="display: flex; align-items: center; gap: 14px;">
              <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 48px; max-width: 170px; object-fit: contain;" />
              <div>
                <div class="logo-title">ChromaDiaries</div>
                <div class="subtitle">Centralized Literary Magazine & Student Welfare</div>
                <div class="subtitle" style="font-weight: 700; color: #059669;">Official Donation Receipt • 250 Donation Fund</div>
              </div>
            </div>
            <div style="text-align: right;">
              <div class="receipt-tag">${student.receipt_no || `REC-${student.sheet_name || 'SS1'}-${student.admission_no || 'GEN'}`}</div>
              <div style="font-size: 10px; color: #64748b; margin-top: 6px;">Date: <strong>${student.date || format(new Date(), 'dd-MM-yyyy')}</strong></div>
            </div>
          </div>

          <div class="grid">
            <div>
              <div class="field-lbl">Student Name</div>
              <div class="field-val" style="font-size: 16px;">${student.student_name}</div>
            </div>
            <div>
              <div class="field-lbl">Admission No / Roll No</div>
              <div class="field-val" style="font-family: monospace; font-size: 16px;">${student.admission_no || student.student_id || '—'}</div>
            </div>
            <div>
              <div class="field-lbl">Workspace Sheet / Batch</div>
              <div class="field-val">${student.sheet_name ? student.sheet_name + ' Sheet' : student.batch_or_class || 'General Student'}</div>
            </div>
            <div>
              <div class="field-lbl">Ledger Addition Status</div>
              <div class="field-val" style="color: ${student.addition_status === 'Added' ? '#059669' : '#d97706'};">
                ${student.addition_status || 'Added'}
              </div>
            </div>
          </div>

          <div class="amount-box">
            <div>
              <div class="field-lbl">Target Amount</div>
              <div class="field-val" style="color: #64748b;">₹${student.pledged_amount.toLocaleString('en-IN')}</div>
            </div>
            <div>
              <div class="field-lbl">Amount Paid</div>
              <div class="field-val" style="color: #059669; font-size: 18px;">₹${student.collected_amount.toLocaleString('en-IN')}</div>
            </div>
            <div>
              <div class="field-lbl">Balance Due</div>
              <div class="field-val" style="color: ${due > 0 ? '#e11d48' : '#059669'}; font-size: 16px;">
                ${due > 0 ? '₹' + due.toLocaleString('en-IN') : '₹0 (Cleared)'}
              </div>
            </div>
          </div>

          <div class="footer">
            <div>
              <div class="status-badge">${statusLabel}</div>
              <div style="font-size: 9px; color: #94a3b8; margin-top: 6px;">
                Verified ChromaDiaries Computer Generated Voucher • www.chromadiaries.in
              </div>
            </div>
            <div style="text-align: center;">
              <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 50px; max-width: 150px; object-fit: contain; margin: 0 auto 2px auto; display: block;" />
              <div class="sign-line" style="margin-top: 2px; width: 170px;">
                Naseef Ugrapuram<br>
                <span style="font-size: 9px; font-weight: 600; color: #334155;">General Manager (GM)</span><br>
                <span style="font-size: 8px; color: #64748b;">Authorized Signatory • ChromaDiaries</span>
              </div>
            </div>
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}
/**
 * Prints all receipts in a consolidated printable multi-voucher document
 */
export function exportAllStudentReceiptsPdf(donations: StudentDonation[], title = 'Student Donation Slips') {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to export receipts.');
    return;
  }

  const slipsHtml = donations
    .map((s) => {
      const due = Math.max(0, s.pledged_amount - s.collected_amount);
      const isPaid = s.collected_amount >= s.pledged_amount;
      const isPartial = s.collected_amount > 0 && !isPaid;
      const statusColor = isPaid ? '#059669' : isPartial ? '#d97706' : '#e11d48';
      const statusLabel = isPaid ? 'PAID FULLY' : isPartial ? 'PARTIALLY PAID' : 'PENDING';

      return `
        <div style="page-break-inside: avoid; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 12px 16px; margin-bottom: 12px; background: #fff;">
          <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 8px;">
            <div>
              <strong style="color: #059669; font-size: 13px;">ChromaDiaries</strong>
              <span style="font-size: 10px; color: #64748b; margin-left: 8px;">Receipt Voucher</span>
            </div>
            <div style="font-size: 10px; font-family: monospace; font-weight: 700; background: #f1f5f9; padding: 2px 6px; border-radius: 4px;">
              ${s.receipt_no || `REC-${s.sheet_name || 'SS'}-${s.admission_no || 'NA'}`}
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 2fr 1fr 1fr 1fr 1fr; gap: 8px; align-items: center; font-size: 11px;">
            <div>
              <div style="font-size: 9px; color: #64748b; text-transform: uppercase;">Student</div>
              <strong>${s.student_name}</strong>
              <div style="font-size: 9px; color: #64748b;">Ad.No: ${s.admission_no || '—'} | ${s.sheet_name || 'SS1'}</div>
            </div>
            <div>
              <div style="font-size: 9px; color: #64748b; text-transform: uppercase;">Target</div>
              <span>₹${s.pledged_amount}</span>
            </div>
            <div>
              <div style="font-size: 9px; color: #64748b; text-transform: uppercase;">Paid</div>
              <strong style="color: #059669;">₹${s.collected_amount}</strong>
            </div>
            <div>
              <div style="font-size: 9px; color: #64748b; text-transform: uppercase;">Balance</div>
              <strong style="color: ${due > 0 ? '#e11d48' : '#64748b'};">${due > 0 ? '₹' + due : '₹0'}</strong>
            </div>
            <div style="text-align: right;">
              <span style="display: inline-block; padding: 3px 8px; border-radius: 12px; font-size: 9px; font-weight: 800; background: ${statusColor}; color: #fff;">
                ${statusLabel}
              </span>
              <div style="font-size: 8px; color: #64748b; margin-top: 2px;">${s.addition_status || 'Added'}</div>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${title}</title>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 15px; }
          .header { border-bottom: 2px solid #059669; padding-bottom: 8px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display: flex; align-items: center; gap: 14px;">
            <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 44px; max-width: 170px; object-fit: contain;" />
            <div>
              <h2 style="margin: 0; color: #059669; font-size: 18px;">All Student Donation Slips</h2>
              <div style="font-size: 10px; color: #64748b;">Consolidated Student Receipts Directory (${donations.length} Students)</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 10px; color: #64748b;">
            <div>Printed: ${format(new Date(), 'dd-MM-yyyy HH:mm')}</div>
            <div>www.chromadiaries.in</div>
          </div>
        </div>
        ${slipsHtml}
        <div style="margin-top: 24px; padding-top: 12px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
          <div style="font-size: 10px; color: #94a3b8;">
            <div>ChromaDiaries Student Campaign Directory • Verified Slips</div>
            <div>Official Fundraising Oversight</div>
          </div>
          <div style="text-align: center; min-width: 180px;">
            <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 50px; max-width: 150px; object-fit: contain; margin: 0 auto 4px auto; display: block;" />
            <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 700; color: #0f172a;">Naseef Ugrapuram</div>
            <div style="font-size: 9px; font-weight: 600; color: #334155;">General Manager (GM)</div>
            <div style="font-size: 8px; color: #64748b;">Authorized Signatory • Campaign Oversight</div>
          </div>
        </div>
        <script>
          window.onload = function() { window.print(); };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

// =============================================================================
// DEBT & CREDIT PRINT STATEMENTS, INVOICES & EXCEL EXPORTS (GROUPED BY TYPE)
// =============================================================================

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getDebtInvoiceNo(entry: DebtEntry, fallbackIndex = 1): string {
  const prefix = entry.status === 'Credit' ? 'INV-CRD' : 'INV-DEBT';
  const typeCode = ((entry.type || 'GEN').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4)) || 'GEN';
  const num = String(entry.serial_no ?? fallbackIndex).padStart(3, '0');
  return `${prefix}-${typeCode}-${num}`;
}

function getGroupInvoiceNo(typeName: string): string {
  const typeCode = ((typeName || 'GEN').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6)) || 'GEN';
  return `INV-${typeCode}-${format(new Date(), 'yyyyMMdd')}`;
}

/**
 * Exports Debt & Credit records (grouped by Type) to Excel / CSV
 */
export function exportDebtsToExcel(debts: DebtEntry[], label = 'All_Types') {
  const rows: (string | number)[][] = [];
  rows.push(['CHROMADIARIES - DEBT & CREDIT REGISTER']);
  rows.push(['Category / Scope', label]);
  rows.push(['Generated On', format(new Date(), 'yyyy-MM-dd HH:mm:ss')]);
  rows.push([]);
  rows.push(['N.o', 'Type', 'Name', 'Amount (₹)', 'Paid (₹)', 'Balance (₹)', 'Status', 'Payment State']);

  let totalAmount = 0;
  let totalPaid = 0;
  let totalBalance = 0;
  let totalDebtBal = 0;
  let totalCreditBal = 0;

  const grouped = new Map<string, DebtEntry[]>();
  for (const d of debts) {
    const key = (d.type || '').trim() || 'Uncategorized';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(d);
  }

  let idx = 0;
  for (const [typeName, items] of grouped.entries()) {
    for (const d of items) {
      idx++;
      const amt = Math.max(0, Number(d.amount) || 0);
      const pd = Math.max(0, Number(d.paid) || 0);
      const bal = Math.max(0, d.balance !== undefined ? Number(d.balance) : amt - pd);
      totalAmount += amt;
      totalPaid += pd;
      totalBalance += bal;
      if (d.status === 'Credit') totalCreditBal += bal;
      else totalDebtBal += bal;

      const payState = bal <= 0 ? 'Cleared' : pd > 0 ? 'Partially Paid' : 'Pending';
      rows.push([d.serial_no ?? idx, typeName, d.name, amt, pd, bal, d.status, payState]);
    }
  }

  rows.push([]);
  rows.push(['', '', 'TOTAL AMOUNT', totalAmount, '', '', '', '']);
  rows.push(['', '', 'TOTAL PAID', '', totalPaid, '', '', '']);
  rows.push(['', '', 'TOTAL PENDING BALANCE', '', '', totalBalance, '', '']);
  rows.push(['', '', 'PENDING DEBT BALANCE', '', '', totalDebtBal, 'Debt', '']);
  rows.push(['', '', 'PENDING CREDIT BALANCE', '', '', totalCreditBal, 'Credit', '']);

  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_');
  downloadExcelCsv(`ChromaDiaries_Debt_Register_${safeLabel}_${format(new Date(), 'yyyy-MM-dd')}`, rows);
}

/**
 * Prints a clean A4 Debt & Credit Statement grouped by Type
 */
export function exportDebtsGroupedByTypePdf(
  debts: DebtEntry[],
  title = 'Debt & Credit Statement by Type',
  subtitle = 'Official Organization Debt & Credit Account Register'
) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to print the Debt & Credit statement.');
    return;
  }

  const groupMap = new Map<string, DebtEntry[]>();
  for (const d of debts) {
    const key = (d.type || '').trim() || 'Uncategorized';
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(d);
  }

  let totalDebtAmt = 0;
  let totalCreditAmt = 0;
  let totalPaid = 0;
  let totalBal = 0;

  for (const d of debts) {
    const amt = Math.max(0, Number(d.amount) || 0);
    const pd = Math.max(0, Number(d.paid) || 0);
    const bal = Math.max(0, d.balance !== undefined ? Number(d.balance) : amt - pd);
    totalPaid += pd;
    totalBal += bal;
    if (d.status === 'Credit') totalCreditAmt += amt;
    else totalDebtAmt += amt;
  }

  const sectionsHtml = Array.from(groupMap.entries())
    .map(([typeName, items]) => {
      let gAmt = 0;
      let gPaid = 0;
      let gBal = 0;
      const rowsHtml = items
        .map((item, idx) => {
          const amt = Math.max(0, Number(item.amount) || 0);
          const pd = Math.max(0, Number(item.paid) || 0);
          const bal = Math.max(0, item.balance !== undefined ? Number(item.balance) : amt - pd);
          gAmt += amt;
          gPaid += pd;
          gBal += bal;
          const isCredit = item.status === 'Credit';
          const isCleared = bal <= 0;

          return `
            <tr>
              <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace; color: #64748b; font-weight: 700;">${item.serial_no ?? idx + 1}</td>
              <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 700; color: #0f172a;">${escapeHtml(item.name)}</td>
              <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace; font-weight: 700;">₹${amt.toLocaleString('en-IN')}</td>
              <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace; font-weight: 700; color: #059669;">${pd > 0 ? '₹' + pd.toLocaleString('en-IN') : '—'}</td>
              <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace; font-weight: 800; color: ${isCleared ? '#059669' : '#e11d48'};">₹${bal.toLocaleString('en-IN')}</td>
              <td style="padding: 7px 10px; border-bottom: 1px solid #e2e8f0; text-align: center;">
                <span style="display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 9px; font-weight: 800; text-transform: uppercase; background: ${isCredit ? '#d1fae5' : '#ffe4e6'}; color: ${isCredit ? '#065f46' : '#be123c'};">
                  ${isCredit ? 'Credit' : 'Debt'}
                </span>
              </td>
            </tr>
          `;
        })
        .join('');

      return `
        <div style="margin-bottom: 18px; page-break-inside: avoid; border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden;">
          <div style="background: #f1f5f9; padding: 9px 14px; border-bottom: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: center;">
            <div>
              <span style="font-size: 13px; font-weight: 800; color: #0f172a;">${escapeHtml(typeName)}</span>
              <span style="font-size: 10px; color: #64748b; margin-left: 8px;">(${items.length} ${items.length === 1 ? 'record' : 'records'})</span>
            </div>
            <div style="font-size: 10px; font-weight: 700; color: #334155;">
              Amount: ₹${gAmt.toLocaleString('en-IN')} &nbsp;|&nbsp;
              <span style="color: #059669;">Paid: ₹${gPaid.toLocaleString('en-IN')}</span> &nbsp;|&nbsp;
              <span style="color: ${gBal > 0 ? '#e11d48' : '#059669'};">Balance: ₹${gBal.toLocaleString('en-IN')}</span>
            </div>
          </div>
          <table style="width: 100%; border-collapse: collapse; margin: 0;">
            <thead>
              <tr>
                <th style="background: #1e293b; color: #fff; padding: 7px 10px; text-align: left; font-size: 9px; text-transform: uppercase; width: 48px;">N.o</th>
                <th style="background: #1e293b; color: #fff; padding: 7px 10px; text-align: left; font-size: 9px; text-transform: uppercase;">Name</th>
                <th style="background: #1e293b; color: #fff; padding: 7px 10px; text-align: right; font-size: 9px; text-transform: uppercase;">Amount (₹)</th>
                <th style="background: #1e293b; color: #fff; padding: 7px 10px; text-align: right; font-size: 9px; text-transform: uppercase;">Paid (₹)</th>
                <th style="background: #1e293b; color: #fff; padding: 7px 10px; text-align: right; font-size: 9px; text-transform: uppercase;">Balance (₹)</th>
                <th style="background: #1e293b; color: #fff; padding: 7px 10px; text-align: center; font-size: 9px; text-transform: uppercase; width: 80px;">Status</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
            <tfoot>
              <tr style="background: #f8fafc; font-weight: 800;">
                <td colspan="2" style="padding: 8px 10px; text-align: right; font-size: 10px; text-transform: uppercase; color: #475569;">${escapeHtml(typeName)} Subtotal</td>
                <td style="padding: 8px 10px; text-align: right; font-family: monospace;">₹${gAmt.toLocaleString('en-IN')}</td>
                <td style="padding: 8px 10px; text-align: right; font-family: monospace; color: #059669;">₹${gPaid.toLocaleString('en-IN')}</td>
                <td style="padding: 8px 10px; text-align: right; font-family: monospace; color: ${gBal > 0 ? '#e11d48' : '#059669'};">₹${gBal.toLocaleString('en-IN')}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      `;
    })
    .join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${escapeHtml(title)} - ChromaDiaries</title>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; margin: 0; padding: 14px; font-size: 11px; }
          .header { border-bottom: 3px solid #0f172a; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
          .title { font-size: 19px; font-weight: 800; color: #0f172a; }
          .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
          .summary-card { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; text-align: center; }
          .summary-lbl { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #64748b; }
          .summary-val { font-size: 16px; font-weight: 800; margin-top: 3px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display: flex; align-items: center; gap: 14px;">
            <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 46px; max-width: 170px; object-fit: contain;" />
            <div>
              <div class="title">${escapeHtml(title)}</div>
              <div style="font-size: 11px; color: #64748b; margin-top: 2px;">${escapeHtml(subtitle)}</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 10px; color: #64748b;">
            <div>Printed: <strong>${format(new Date(), 'dd MMM yyyy, HH:mm')}</strong></div>
            <div>Records: <strong>${debts.length}</strong> · Groups: <strong>${groupMap.size}</strong></div>
            <div>www.chromadiaries.in</div>
          </div>
        </div>

        <div class="summary-grid">
          <div class="summary-card">
            <div class="summary-lbl">Total Debt</div>
            <div class="summary-val" style="color: #e11d48;">₹${totalDebtAmt.toLocaleString('en-IN')}</div>
          </div>
          <div class="summary-card">
            <div class="summary-lbl">Total Credit</div>
            <div class="summary-val" style="color: #059669;">₹${totalCreditAmt.toLocaleString('en-IN')}</div>
          </div>
          <div class="summary-card">
            <div class="summary-lbl">Total Paid</div>
            <div class="summary-val" style="color: #0284c7;">₹${totalPaid.toLocaleString('en-IN')}</div>
          </div>
          <div class="summary-card">
            <div class="summary-lbl">Pending Balance</div>
            <div class="summary-val" style="color: #d97706;">₹${totalBal.toLocaleString('en-IN')}</div>
          </div>
        </div>

        ${sectionsHtml}

        <div style="margin-top: 26px; padding-top: 12px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
          <div style="font-size: 9px; color: #94a3b8;">
            <div>ChromaDiaries Financial Department • Debt & Credit Statement</div>
            <div>Computer Generated Official Document • www.chromadiaries.in</div>
          </div>
          <div style="text-align: center; min-width: 180px;">
            <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 50px; max-width: 155px; object-fit: contain; margin: 0 auto 4px auto; display: block;" />
            <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 700; color: #0f172a;">Naseef Ugrapuram</div>
            <div style="font-size: 9px; font-weight: 600; color: #334155;">General Manager (GM)</div>
            <div style="font-size: 8px; color: #64748b;">Authorized Signatory • Finance Control</div>
          </div>
        </div>

        <script>
          window.onload = function() { window.print(); };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

/**
 * Prints an Official Consolidated Invoice for a specific Debt/Credit Type group (e.g. "Book Due")
 */
export function exportDebtGroupInvoicePdf(typeName: string, items: DebtEntry[]) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to print the Debt Type Invoice.');
    return;
  }

  let totalAmount = 0;
  let totalPaid = 0;
  let totalBalance = 0;

  const rowsHtml = items
    .map((item, idx) => {
      const amt = Math.max(0, Number(item.amount) || 0);
      const pd = Math.max(0, Number(item.paid) || 0);
      const bal = Math.max(0, item.balance !== undefined ? Number(item.balance) : amt - pd);
      totalAmount += amt;
      totalPaid += pd;
      totalBalance += bal;
      const isCredit = item.status === 'Credit';
      const isCleared = bal <= 0;

      return `
        <tr>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace; color: #64748b; font-weight: 700;">${item.serial_no ?? idx + 1}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 700; color: #0f172a;">${escapeHtml(item.name)}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: center;">
            <span style="display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 9px; font-weight: 800; text-transform: uppercase; background: ${isCredit ? '#d1fae5' : '#ffe4e6'}; color: ${isCredit ? '#065f46' : '#be123c'};">
              ${isCredit ? 'Credit' : 'Debt'}
            </span>
          </td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace; font-weight: 700;">₹${amt.toLocaleString('en-IN')}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace; font-weight: 700; color: #059669;">₹${pd.toLocaleString('en-IN')}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: right; font-family: monospace; font-weight: 800; color: ${isCleared ? '#059669' : '#e11d48'};">₹${bal.toLocaleString('en-IN')}</td>
        </tr>
      `;
    })
    .join('');

  const invoiceNo = getGroupInvoiceNo(typeName);
  const isAllCleared = totalBalance <= 0;
  const isPartiallyPaid = totalPaid > 0 && !isAllCleared;
  const statusColor = isAllCleared ? '#059669' : isPartiallyPaid ? '#d97706' : '#e11d48';
  const statusLabel = isAllCleared ? 'SETTLED / CLEARED' : isPartiallyPaid ? 'PARTIALLY PAID' : 'PAYMENT DUE';

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Invoice - ${escapeHtml(typeName)} (${invoiceNo})</title>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 14px; font-size: 11px; background: #fff; }
          .invoice-shell { border: 2px solid #0f172a; border-radius: 14px; padding: 22px; }
          .top-bar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 16px; }
          .inv-badge { background: #0f172a; color: #fff; padding: 5px 14px; border-radius: 8px; font-size: 12px; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase; display: inline-block; }
          .meta-grid { display: grid; grid-template-columns: 1.5fr 1fr; gap: 14px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px 16px; margin-bottom: 16px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
          th { background: #0f172a; color: #fff; padding: 8px 10px; font-size: 10px; text-transform: uppercase; text-align: left; }
          th.right { text-align: right; }
          th.center { text-align: center; }
          .totals-wrap { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-top: 10px; }
          .totals-box { min-width: 240px; border: 1.5px solid #cbd5e1; border-radius: 10px; overflow: hidden; }
          .totals-row { display: flex; justify-content: space-between; padding: 7px 12px; border-bottom: 1px solid #e2e8f0; font-size: 11px; }
          .totals-row.grand { background: #0f172a; color: #fff; border-bottom: none; font-size: 13px; font-weight: 800; }
        </style>
      </head>
      <body>
        <div class="invoice-shell">
          <div class="top-bar">
            <div style="display: flex; align-items: center; gap: 14px;">
              <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 48px; max-width: 170px; object-fit: contain;" />
              <div>
                <div style="font-size: 20px; font-weight: 900; color: #059669; letter-spacing: -0.4px;">ChromaDiaries</div>
                <div style="font-size: 10px; color: #64748b; font-weight: 600;">Financial Department • Official Debt & Credit Invoice</div>
                <div style="font-size: 10px; color: #64748b;">www.chromadiaries.in</div>
              </div>
            </div>
            <div style="text-align: right;">
              <div class="inv-badge">INVOICE</div>
              <div style="font-family: monospace; font-weight: 800; font-size: 12px; margin-top: 6px;">${invoiceNo}</div>
              <div style="font-size: 10px; color: #64748b; margin-top: 2px;">Issue Date: <strong>${format(new Date(), 'dd-MM-yyyy')}</strong></div>
            </div>
          </div>

          <div class="meta-grid">
            <div>
              <div style="font-size: 9px; text-transform: uppercase; font-weight: 700; color: #64748b;">Invoice Category / Debt Type</div>
              <div style="font-size: 16px; font-weight: 900; color: #0f172a; margin-top: 2px;">${escapeHtml(typeName)}</div>
              <div style="font-size: 10px; color: #475569; margin-top: 3px;">Consolidated statement of ${items.length} ${items.length === 1 ? 'account' : 'accounts'} under ${escapeHtml(typeName)}</div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 9px; text-transform: uppercase; font-weight: 700; color: #64748b;">Settlement Status</div>
              <div style="margin-top: 4px;">
                <span style="display: inline-block; padding: 4px 12px; border-radius: 16px; font-size: 10px; font-weight: 800; color: #fff; background: ${statusColor};">
                  ${statusLabel}
                </span>
              </div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width: 48px;">N.o</th>
                <th>Account / Name</th>
                <th class="center" style="width: 80px;">Type</th>
                <th class="right">Amount (₹)</th>
                <th class="right">Paid (₹)</th>
                <th class="right">Balance Due (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>

          <div class="totals-wrap" style="page-break-inside: avoid;">
            <div style="flex: 1; font-size: 10px; color: #64748b; line-height: 1.5;">
              <strong style="color: #0f172a; display: block; margin-bottom: 4px;">Notes & Payment Instructions:</strong>
              This is an official ChromaDiaries category invoice generated from verified financial records. Please quote invoice number <strong>${invoiceNo}</strong> when settling pending balances.
            </div>
            <div class="totals-box">
              <div class="totals-row">
                <span style="color: #64748b; font-weight: 600;">Total Billed Amount</span>
                <strong style="font-family: monospace;">₹${totalAmount.toLocaleString('en-IN')}</strong>
              </div>
              <div class="totals-row">
                <span style="color: #64748b; font-weight: 600;">Total Amount Paid</span>
                <strong style="font-family: monospace; color: #059669;">₹${totalPaid.toLocaleString('en-IN')}</strong>
              </div>
              <div class="totals-row grand">
                <span>Balance Due</span>
                <span style="font-family: monospace;">₹${totalBalance.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>

          <div style="margin-top: 28px; padding-top: 14px; border-top: 1px dashed #cbd5e1; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
            <div style="font-size: 9px; color: #94a3b8;">
              Verified ChromaDiaries Computer Generated Invoice • www.chromadiaries.in
            </div>
            <div style="text-align: center; min-width: 175px;">
              <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 48px; max-width: 150px; object-fit: contain; margin: 0 auto 3px auto; display: block;" />
              <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 700; color: #0f172a;">Naseef Ugrapuram</div>
              <div style="font-size: 9px; font-weight: 600; color: #334155;">General Manager (GM)</div>
              <div style="font-size: 8px; color: #64748b;">Authorized Signatory • ChromaDiaries</div>
            </div>
          </div>
        </div>

        <script>
          window.onload = function() { window.print(); };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

/**
 * Prints an Official Individual Invoice for a single Debt/Credit entry
 */
export function exportSingleDebtInvoicePdf(entry: DebtEntry) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to print the invoice PDF.');
    return;
  }

  const amt = Math.max(0, Number(entry.amount) || 0);
  const pd = Math.max(0, Number(entry.paid) || 0);
  const bal = Math.max(0, entry.balance !== undefined ? Number(entry.balance) : amt - pd);
  const isCleared = bal <= 0;
  const isPartial = pd > 0 && !isCleared;
  const isCredit = entry.status === 'Credit';
  const statusColor = isCleared ? '#059669' : isPartial ? '#d97706' : '#e11d48';
  const statusLabel = isCleared ? 'CLEARED / PAID' : isPartial ? 'PARTIALLY PAID' : 'PENDING DUE';
  const invoiceNo = getDebtInvoiceNo(entry);
  const typeLabel = (entry.type || '').trim() || 'Uncategorized';

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Invoice ${invoiceNo} - ${escapeHtml(entry.name)}</title>
        <style>
          @page { size: A5 landscape; margin: 10mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 18px; background: #fff; }
          .invoice-box { border: 2px solid #0f172a; border-radius: 12px; padding: 22px; background: #fafafa; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 16px; }
          .logo-title { font-size: 20px; font-weight: 800; color: #059669; letter-spacing: -0.4px; }
          .subtitle { font-size: 11px; color: #64748b; font-weight: 500; }
          .inv-tag { background: #0f172a; color: #fff; padding: 4px 12px; border-radius: 6px; font-size: 11px; font-weight: 700; font-family: monospace; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
          .field-lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-bottom: 3px; }
          .field-val { font-size: 14px; font-weight: 700; color: #0f172a; }
          .amount-box { background: #ffffff; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 14px; display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; gap: 10px; margin-bottom: 18px; }
          .status-badge { display: inline-block; padding: 5px 12px; border-radius: 20px; font-size: 11px; font-weight: 800; color: #fff; background: ${statusColor}; }
          .footer { display: flex; justify-content: space-between; align-items: flex-end; padding-top: 12px; border-top: 1px dashed #cbd5e1; }
          .sign-line { border-top: 1.5px solid #0f172a; width: 170px; padding-top: 3px; text-align: center; font-size: 10px; font-weight: 700; }
        </style>
      </head>
      <body>
        <div class="invoice-box">
          <div class="header">
            <div style="display: flex; align-items: center; gap: 12px;">
              <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 44px; max-width: 160px; object-fit: contain;" />
              <div>
                <div class="logo-title">ChromaDiaries</div>
                <div class="subtitle">Financial Department • Official ${isCredit ? 'Credit' : 'Debt'} Invoice</div>
                <div class="subtitle" style="font-weight: 700; color: ${isCredit ? '#059669' : '#be123c'};">Category: ${escapeHtml(typeLabel)}</div>
              </div>
            </div>
            <div style="text-align: right;">
              <div class="inv-tag">${invoiceNo}</div>
              <div style="font-size: 10px; color: #64748b; margin-top: 6px;">Date: <strong>${format(new Date(), 'dd-MM-yyyy')}</strong></div>
            </div>
          </div>

          <div class="grid">
            <div>
              <div class="field-lbl">Billed To / Account Name</div>
              <div class="field-val" style="font-size: 16px;">${escapeHtml(entry.name)}</div>
            </div>
            <div>
              <div class="field-lbl">Debt / Credit Type</div>
              <div class="field-val">${escapeHtml(typeLabel)}</div>
            </div>
            <div>
              <div class="field-lbl">Record Serial N.o</div>
              <div class="field-val" style="font-family: monospace;">#${entry.serial_no ?? '—'}</div>
            </div>
            <div>
              <div class="field-lbl">Account Classification</div>
              <div class="field-val" style="color: ${isCredit ? '#059669' : '#e11d48'};">${isCredit ? 'Credit' : 'Debt'}</div>
            </div>
          </div>

          <div class="amount-box">
            <div>
              <div class="field-lbl">Total Amount</div>
              <div class="field-val" style="color: #0f172a; font-size: 16px;">₹${amt.toLocaleString('en-IN')}</div>
            </div>
            <div>
              <div class="field-lbl">Paid Amount</div>
              <div class="field-val" style="color: #059669; font-size: 16px;">₹${pd.toLocaleString('en-IN')}</div>
            </div>
            <div>
              <div class="field-lbl">Balance Due</div>
              <div class="field-val" style="color: ${bal > 0 ? '#e11d48' : '#059669'}; font-size: 18px;">
                ${bal > 0 ? '₹' + bal.toLocaleString('en-IN') : '₹0 (Cleared)'}
              </div>
            </div>
          </div>

          <div class="footer">
            <div>
              <div class="status-badge">${statusLabel}</div>
              <div style="font-size: 9px; color: #94a3b8; margin-top: 6px;">
                Verified ChromaDiaries Computer Generated Invoice • www.chromadiaries.in
              </div>
            </div>
            <div style="text-align: center;">
              <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 46px; max-width: 145px; object-fit: contain; margin: 0 auto 2px auto; display: block;" />
              <div class="sign-line">
                Naseef Ugrapuram<br>
                <span style="font-size: 9px; font-weight: 600; color: #334155;">General Manager (GM)</span><br>
                <span style="font-size: 8px; color: #64748b;">Authorized Signatory • ChromaDiaries</span>
              </div>
            </div>
          </div>
        </div>

        <script>
          window.onload = function() { window.print(); };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

/**
 * Prints consolidated individual invoice slips for multiple Debt/Credit entries (grouped by Type)
 */
export function exportAllDebtInvoicesPdf(debts: DebtEntry[], title = 'Debt & Credit Invoice Slips') {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to print invoices.');
    return;
  }

  const slipsHtml = debts
    .map((entry, idx) => {
      const amt = Math.max(0, Number(entry.amount) || 0);
      const pd = Math.max(0, Number(entry.paid) || 0);
      const bal = Math.max(0, entry.balance !== undefined ? Number(entry.balance) : amt - pd);
      const isCleared = bal <= 0;
      const isPartial = pd > 0 && !isCleared;
      const isCredit = entry.status === 'Credit';
      const statusColor = isCleared ? '#059669' : isPartial ? '#d97706' : '#e11d48';
      const statusLabel = isCleared ? 'CLEARED' : isPartial ? 'PARTIAL' : 'PENDING DUE';
      const invoiceNo = getDebtInvoiceNo(entry, idx + 1);
      const typeLabel = (entry.type || '').trim() || 'Uncategorized';

      return `
        <div style="page-break-inside: avoid; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 12px 16px; margin-bottom: 12px; background: #fff;">
          <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 8px;">
            <div>
              <strong style="color: #059669; font-size: 13px;">ChromaDiaries</strong>
              <span style="font-size: 10px; color: #64748b; margin-left: 8px;">${isCredit ? 'Credit' : 'Debt'} Invoice • <strong>${escapeHtml(typeLabel)}</strong></span>
            </div>
            <div style="font-size: 10px; font-family: monospace; font-weight: 700; background: #f1f5f9; padding: 2px 8px; border-radius: 4px;">
              ${invoiceNo}
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 2fr 1fr 1fr 1fr 1fr; gap: 8px; align-items: center; font-size: 11px;">
            <div>
              <div style="font-size: 9px; color: #64748b; text-transform: uppercase;">Account Name</div>
              <strong>${escapeHtml(entry.name)}</strong>
              <div style="font-size: 9px; color: #64748b;">N.o: ${entry.serial_no ?? idx + 1} | ${isCredit ? 'Credit' : 'Debt'}</div>
            </div>
            <div>
              <div style="font-size: 9px; color: #64748b; text-transform: uppercase;">Amount</div>
              <strong>₹${amt.toLocaleString('en-IN')}</strong>
            </div>
            <div>
              <div style="font-size: 9px; color: #64748b; text-transform: uppercase;">Paid</div>
              <strong style="color: #059669;">₹${pd.toLocaleString('en-IN')}</strong>
            </div>
            <div>
              <div style="font-size: 9px; color: #64748b; text-transform: uppercase;">Balance Due</div>
              <strong style="color: ${bal > 0 ? '#e11d48' : '#059669'};">₹${bal.toLocaleString('en-IN')}</strong>
            </div>
            <div style="text-align: right;">
              <span style="display: inline-block; padding: 3px 8px; border-radius: 12px; font-size: 9px; font-weight: 800; background: ${statusColor}; color: #fff;">
                ${statusLabel}
              </span>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${escapeHtml(title)}</title>
        <style>
          @page { size: A4 portrait; margin: 12mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 14px; }
          .header { border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display: flex; align-items: center; gap: 14px;">
            <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: 44px; max-width: 170px; object-fit: contain;" />
            <div>
              <h2 style="margin: 0; color: #0f172a; font-size: 18px;">${escapeHtml(title)}</h2>
              <div style="font-size: 10px; color: #64748b;">Official Debt & Credit Invoice Slips (${debts.length} ${debts.length === 1 ? 'Invoice' : 'Invoices'})</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 10px; color: #64748b;">
            <div>Printed: ${format(new Date(), 'dd-MM-yyyy HH:mm')}</div>
            <div>www.chromadiaries.in</div>
          </div>
        </div>
        ${slipsHtml}
        <div style="margin-top: 24px; padding-top: 12px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: flex-end; page-break-inside: avoid;">
          <div style="font-size: 10px; color: #94a3b8;">
            <div>ChromaDiaries Financial Department • Verified Invoice Slips</div>
            <div>www.chromadiaries.in</div>
          </div>
          <div style="text-align: center; min-width: 180px;">
            <img src="${GM_SIGN_BASE64}" alt="GM Signature" style="height: 48px; max-width: 150px; object-fit: contain; margin: 0 auto 4px auto; display: block;" />
            <div style="border-top: 1.5px solid #0f172a; padding-top: 4px; font-size: 11px; font-weight: 700; color: #0f172a;">Naseef Ugrapuram</div>
            <div style="font-size: 9px; font-weight: 600; color: #334155;">General Manager (GM)</div>
            <div style="font-size: 8px; color: #64748b;">Authorized Signatory • Finance Control</div>
          </div>
        </div>
        <script>
          window.onload = function() { window.print(); };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

function formatVoucherNoText(raw?: string | null): string {
  const rawBillNo = String(raw || '').trim();
  if (!rawBillNo) return 'Bill.No - 01';
  if (/^\d+$/.test(rawBillNo)) return `Bill.No - ${rawBillNo.padStart(2, '0')}`;
  if (/^bill\.?\s*no/i.test(rawBillNo)) {
    const m = rawBillNo.match(/(\d+)$/);
    return m ? `Bill.No - ${m[1].padStart(2, '0')}` : rawBillNo;
  }
  return `Bill.No - ${rawBillNo}`;
}

function renderAccountingVoucherCardHtml(voucher: BillVoucherRecord, perPage: 1 | 2 | 3 = 1): string {
  const items = (Array.isArray(voucher.items) ? voucher.items : []).filter(
    (it) => (it.description && it.description.trim() !== '') || Number(it.debit) > 0 || Number(it.credit) > 0
  );
  const totalDebit = items.reduce((s, it) => s + (Number(it.debit) || 0), 0);
  const totalCredit = items.reduce((s, it) => s + (Number(it.credit) || 0), 0);
  const netTotal =
    totalDebit > 0 && totalCredit === 0
      ? totalDebit
      : totalCredit > 0 && totalDebit === 0
      ? totalCredit
      : Math.abs(totalCredit - totalDebit);

  const formattedBillId = formatVoucherNoText(voucher.bill_no);
  const isCompact = perPage >= 2;
  const isTight = perPage === 3;

  const sigs = voucher.signatures || {};
  const optionalSigners: Array<{ role: string; name?: string }> = [];
  if (sigs.financial_manager?.enabled) {
    optionalSigners.push({ role: 'Financial Manager', name: sigs.financial_manager.name });
  }
  if (sigs.dealer?.enabled) {
    optionalSigners.push({ role: 'Dealer', name: sigs.dealer.name });
  }
  if (sigs.sub_dealer?.enabled) {
    optionalSigners.push({ role: 'Sub Dealer', name: sigs.sub_dealer.name });
  }

  const cellPad = isTight ? '4px 7px' : isCompact ? '6px 9px' : '7px 11px';
  const fontSz = isTight ? '10px' : isCompact ? '11px' : '12px';

  const itemRowsHtml = items
    .map(
      (it, idx) => `
      <tr>
        <td style="padding: ${cellPad}; border: 1px solid #0f766e; text-align: center; font-family: monospace; font-weight: 700; color: #0f172a; font-size: ${fontSz};">${it.sl_no || idx + 1}</td>
        <td style="padding: ${cellPad}; border: 1px solid #0f766e; font-weight: 600; color: #0f172a; font-size: ${fontSz}; word-break: break-word;">${escapeHtml(it.description || '—')}</td>
        <td style="padding: ${cellPad}; border: 1px solid #0f766e; text-align: right; font-family: monospace; font-weight: 700; color: #be123c; font-size: ${fontSz};">${Number(it.debit) > 0 ? '₹' + Number(it.debit).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : ''}</td>
        <td style="padding: ${cellPad}; border: 1px solid #0f766e; text-align: right; font-family: monospace; font-weight: 700; color: #059669; font-size: ${fontSz};">${Number(it.credit) > 0 ? '₹' + Number(it.credit).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : ''}</td>
      </tr>
    `
    )
    .join('');

  const signerColsHtml = optionalSigners
    .map(
      (s) => `
      <div class="sig-box">
        <div class="sig-space"></div>
        <div class="sig-line">
          <div style="font-weight: 800; color: #0f172a; font-size: ${isTight ? '9.5px' : '10.5px'};">${escapeHtml(s.role)}</div>
          ${s.name ? `<div style="font-size: ${isTight ? '8.5px' : '9px'}; color: #475569; margin-top: 1px;">${escapeHtml(s.name)}</div>` : ''}
        </div>
      </div>
    `
    )
    .join('');

  const sigColsCount = optionalSigners.length + 1;

  return `
    <div class="voucher-card ${isTight ? 'voucher-card-tight' : ''}">
      <div class="voucher-wrap ${isTight ? 'voucher-tight' : isCompact ? 'voucher-compact' : ''}">
        <div class="top-bar">
          <div style="display: flex; align-items: center; gap: 10px;">
            <img src="${CHROMA_LOGO_BASE64}" alt="ChromaDiaries" style="height: ${isTight ? '22px' : isCompact ? '28px' : '32px'}; max-width: 120px; object-fit: contain; background: #fff; padding: 2px 5px; border-radius: 4px;" />
            <div style="font-size: ${isTight ? '13.5px' : isCompact ? '16px' : '18px'}; font-weight: 900; letter-spacing: -0.2px;">ChromaDiaries</div>
          </div>
          <div style="font-size: ${isTight ? '12.5px' : isCompact ? '15px' : '17px'}; font-weight: 900; letter-spacing: 0.7px; text-transform: uppercase;">
            ACCOUNTING VOUCHER
          </div>
        </div>

        <table class="meta-table">
          <tr>
            <td>
              <span class="meta-lbl">VOUCHER NO.:</span>
              <strong style="font-family: monospace; font-size: ${isTight ? '10.5px' : isCompact ? '11.5px' : '12.5px'};">${escapeHtml(formattedBillId)}</strong>
            </td>
            <td>
              <span class="meta-lbl">DATE:</span>
              <strong style="font-family: monospace; font-size: ${isTight ? '10.5px' : isCompact ? '11.5px' : '12.5px'};">${escapeHtml(voucher.date)}</strong>
            </td>
          </tr>
          <tr>
            <td colspan="2">
              <span class="meta-lbl">ACCOUNT:</span>
              <strong style="font-size: ${isTight ? '10.5px' : isCompact ? '11.5px' : '12.5px'};">${escapeHtml(voucher.account)}</strong>
            </td>
          </tr>
        </table>

        ${items.length > 0 ? `
          <table class="items-table">
            <thead>
              <tr>
                <th style="width: 52px; text-align: center;">S.No.</th>
                <th style="text-align: left;">PARTICULARS</th>
                <th style="width: 105px; text-align: right;">DEBIT (₹)</th>
                <th style="width: 105px; text-align: right;">CREDIT (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${itemRowsHtml}
            </tbody>
            <tfoot>
              <tr style="background: #f8fafc; font-weight: 900;">
                <td colspan="2" style="padding: ${cellPad}; border: 1px solid #0f766e; text-align: right; font-size: ${fontSz}; text-transform: uppercase;">TOTAL</td>
                <td style="padding: ${cellPad}; border: 1px solid #0f766e; text-align: right; font-family: monospace; font-size: ${fontSz}; color: #be123c;">${totalDebit > 0 ? '₹' + totalDebit.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : ''}</td>
                <td style="padding: ${cellPad}; border: 1px solid #0f766e; text-align: right; font-family: monospace; font-size: ${fontSz}; color: #059669;">${totalCredit > 0 ? '₹' + totalCredit.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : ''}</td>
              </tr>
            </tfoot>
          </table>
        ` : `
          <div style="padding: ${cellPad}; border-bottom: 1px solid #0f766e; display: flex; justify-content: space-between; font-weight: 800; font-size: ${fontSz}; background: #f8fafc;">
            <span>TOTAL</span>
            <span style="font-family: monospace;">₹${netTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
          </div>
        `}

        ${voucher.remarks ? `
          <div style="padding: ${isTight ? '3px 8px' : '5px 10px'}; border-bottom: 1px solid #cbd5e1; font-size: ${isTight ? '9.5px' : '10.5px'}; color: #334155;">
            <strong style="font-size: 9px; text-transform: uppercase; color: #64748b;">Remarks:</strong> ${escapeHtml(voucher.remarks)}
          </div>
        ` : ''}

        <div class="sig-grid" style="grid-template-columns: repeat(${sigColsCount}, 1fr);">
          ${signerColsHtml}
          <div class="sig-box">
            <div class="sig-space" style="display: flex; align-items: flex-end; justify-content: center;">
              <img src="${GM_SIGN_BASE64}" alt="General Manager Signature" style="height: ${isTight ? '26px' : isCompact ? '36px' : '40px'}; max-width: 130px; object-fit: contain;" />
            </div>
            <div class="sig-line">
              <div style="font-weight: 800; color: #0f172a; font-size: ${isTight ? '9.5px' : '10.5px'};">General Manager</div>
              <div style="font-size: ${isTight ? '8.5px' : '9px'}; color: #475569;">Naseef Ugrapuram</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

const VOUCHER_SHARED_CSS = `
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  html, body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #0f172a;
    margin: 0;
    padding: 0;
    width: 100%;
    max-width: 100%;
    background: #fff;
  }
  .voucher-card {
    width: 100%;
    border: 1.5px solid #cbd5e1;
    border-radius: 10px;
    padding: 8mm;
    background: #ffffff;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .voucher-card-tight {
    padding: 4.5mm;
    border-radius: 8px;
  }
  .voucher-wrap {
    width: 100%;
    max-width: 100%;
    border: 1.5px solid #0f172a;
    background: #ffffff;
    overflow: hidden;
  }
  .top-bar {
    background: #15803d;
    color: #ffffff;
    padding: 9px 14px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .voucher-compact .top-bar { padding: 8px 13px; }
  .voucher-tight .top-bar { padding: 6px 11px; }
  .meta-table, .items-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .meta-table td {
    border: 1px solid #0f766e;
    padding: 6px 10px;
    font-size: 12px;
    width: 50%;
    word-break: break-word;
  }
  .voucher-compact .meta-table td { padding: 5px 9px; font-size: 11.5px; }
  .voucher-tight .meta-table td { padding: 4px 8px; font-size: 10.5px; }
  .meta-lbl {
    font-weight: 800;
    text-transform: uppercase;
    color: #334155;
    font-size: 10px;
    margin-right: 6px;
  }
  .items-table th {
    border: 1px solid #0f766e;
    background: #f0fdf4;
    color: #0f172a;
    padding: 6px 9px;
    font-size: 10px;
    font-weight: 800;
    text-transform: uppercase;
  }
  .voucher-compact .items-table th { padding: 5px 8px; font-size: 9.5px; }
  .voucher-tight .items-table th { padding: 4px 7px; font-size: 9px; }
  .sig-grid {
    display: grid;
    gap: 12px;
    padding: 10px 14px 9px 14px;
    align-items: end;
    border-top: 1px solid #e2e8f0;
  }
  .voucher-compact .sig-grid { padding: 9px 12px 8px 12px; gap: 10px; }
  .voucher-tight .sig-grid { padding: 6px 11px 5px 11px; gap: 8px; }
  .sig-box { text-align: center; }
  .sig-space { height: 40px; }
  .voucher-compact .sig-space { height: 36px; }
  .voucher-tight .sig-space { height: 26px; }
  .sig-line { border-top: 1.2px solid #0f172a; padding-top: 4px; }
`;

export function exportVoucherA4Pdf(voucher: BillVoucherRecord) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to print the Voucher.');
    return;
  }

  const formattedBillId = formatVoucherNoText(voucher.bill_no);
  const markup = renderAccountingVoucherCardHtml(voucher, 1);

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Accounting Voucher - ${escapeHtml(formattedBillId)}</title>
        <style>
          @page { size: A4 portrait; margin: 16mm; }
          ${VOUCHER_SHARED_CSS}
          .single-wrap { width: 100%; max-width: 100%; margin: 0 auto; }
        </style>
      </head>
      <body>
        <div class="single-wrap">${markup}</div>
        <script>
          window.onload = function() { window.print(); };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

export function exportBulkVouchersPdf(vouchers: BillVoucherRecord[], perPage: 2 | 3 = 2) {
  if (!vouchers || vouchers.length === 0) return;
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to print Vouchers.');
    return;
  }

  const pages: BillVoucherRecord[][] = [];
  for (let i = 0; i < vouchers.length; i += perPage) {
    pages.push(vouchers.slice(i, i + perPage));
  }

  const pagesHtml = pages
    .map((group, pageIdx) => {
      const cards = group
        .map((v, cardIdx) => {
          const divider =
            cardIdx < group.length - 1
              ? '<div class="cut-line"><span>✂ Cut Here</span></div>'
              : '';
          return renderAccountingVoucherCardHtml(v, perPage) + divider;
        })
        .join('');
      return `
        <div class="print-page ${pageIdx < pages.length - 1 ? 'page-break' : ''}">
          ${cards}
        </div>
      `;
    })
    .join('');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Bulk Accounting Vouchers (${vouchers.length} Vouchers · ${perPage} per page)</title>
        <style>
          @page { size: A4 portrait; margin: ${perPage === 3 ? '12mm' : '14mm'}; }
          ${VOUCHER_SHARED_CSS}
          .print-page {
            width: 100%;
            display: flex;
            flex-direction: column;
            justify-content: flex-start;
          }
          .page-break {
            page-break-after: always;
            break-after: page;
          }
          .cut-line {
            border-top: 1px dashed #94a3b8;
            margin: ${perPage === 3 ? '3.5mm 0' : '6mm 0'};
            position: relative;
            text-align: center;
            height: 0;
            flex-shrink: 0;
          }
          .cut-line span {
            background: #fff;
            padding: 0 8px;
            font-size: 8.5px;
            color: #64748b;
            position: relative;
            top: -7px;
            font-family: monospace;
          }
        </style>
      </head>
      <body>
        ${pagesHtml}
        <script>
          window.onload = function() { window.print(); };
        </script>
      </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

export function exportBillA4Pdf(bill: BillVoucherRecord) {
  if (bill.attachment_data_url && typeof document !== 'undefined') {
    const a = document.createElement('a');
    a.href = bill.attachment_data_url;
    a.download = bill.attachment_name || `Bill-${bill.bill_no}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}

export function exportBillsVouchersToExcel(records: BillVoucherRecord[]) {
  const rows: (string | number)[][] = [
    ['CHROMADIARIES FINANCIAL WORKSPACE - BILLS & VOUCHERS'],
    ['Exported On', format(new Date(), 'yyyy-MM-dd HH:mm')],
    [],
    ['Type', 'Bill.No', 'Date', 'Account', 'Items', 'Total Debit (₹)', 'Total Credit (₹)', 'Net Total (₹)', 'Remarks'],
  ];

  for (const r of records) {
    const itemsSummary = (r.items || [])
      .map((it, i) => `${it.sl_no || i + 1}. ${it.description} (Dr:${it.debit || 0}/Cr:${it.credit || 0})`)
      .join(' | ');
    rows.push([
      r.record_type === 'voucher' ? 'Voucher' : 'Bill',
      r.bill_no,
      r.date,
      r.account,
      itemsSummary,
      Number(r.total_debit) || 0,
      Number(r.total_credit) || 0,
      Number(r.net_total) || 0,
      r.remarks || '',
    ]);
  }

  downloadExcelCsv(`ChromaDiaries_Bills_Vouchers_${format(new Date(), 'yyyy-MM-dd')}`, rows);
}
