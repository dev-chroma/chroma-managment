'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useData } from '@/lib/context/data-context';
import { useAuth } from '@/lib/context/auth-context';
import { TaskStatus, Department, StatusType } from '@/types/database';
import {
  Settings,
  ShieldCheck,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ArrowUpDown,
  History,
  Layers,
  Save,
  X,
  Printer,
  Download,
  Sparkles,
  FolderKanban,
  ArrowUp,
  ArrowDown,
  ToggleLeft,
  ToggleRight,
  Palette,
  User,
  Megaphone,
  Calendar,
  GitPullRequest,
  CheckSquare,
  Search,
  Filter,
  Mail,
  Send,
  KeyRound,
  ExternalLink,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { exportAuditLogsToExcel, exportAuditLogsToPdf } from '@/lib/services/export-service';
import { TwoStepDeleteModal } from '@/components/common/two-step-delete-modal';
import { getStatusBadgeClasses } from '@/lib/services/status-engine';
import {
  getSystemAuditLogs,
  SystemAuditLog,
  AuditCategory,
} from '@/lib/services/audit-service';

const PRESET_COLORS = [
  { label: 'Amber', hex: '#f59e0b' },
  { label: 'Sky', hex: '#38bdf8' },
  { label: 'Indigo', hex: '#818cf8' },
  { label: 'Emerald', hex: '#10b981' },
  { label: 'Cyan', hex: '#06b6d4' },
  { label: 'Deep Indigo', hex: '#6366f1' },
  { label: 'Green', hex: '#22c55e' },
  { label: 'Rose', hex: '#ef4444' },
  { label: 'Purple', hex: '#a855f7' },
  { label: 'Blue', hex: '#3b82f6' },
  { label: 'Orange', hex: '#f97316' },
  { label: 'Pink', hex: '#ec4899' },
  { label: 'Slate', hex: '#64748b' },
];

export default function SystemControlPage() {
  const { role, user } = useAuth();
  const {
    departments,
    statuses,
    tasks,
    weeklyTargets,
    addStatus,
    updateStatus,
    deactivateStatus,
    updateWeeklyTarget,
    activityLogs,
    getCategoriesForDepartment,
    addCategoryToDepartment,
    removeCategoryFromDepartment,
    programmeCategories,
    programmeStatuses,
    updateProgrammeControlSettings,
  } = useData();

  const [selectedDeptId, setSelectedDeptId] = useState<string>(departments[0]?.id || '');
  const [activeTab, setActiveTab] = useState<'statuses' | 'targets' | 'categories' | 'audit' | 'programme' | 'email'>('categories');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categorySuccess, setCategorySuccess] = useState<string | null>(null);
  const [catToDelete, setCatToDelete] = useState<{ deptSlug: string; deptName: string; category: string } | null>(null);

  // Email Dispatcher state
  const [emailStatus, setEmailStatus] = useState<{
    providers: {
      resend: { configured: boolean; fromEmail: string };
      brevo: { configured: boolean; senderEmail: string };
      smtp: { configured: boolean; host: string; user: string | null };
    };
    activeCount: number;
  } | null>(null);
  const [testEmailAddress, setTestEmailAddress] = useState(user?.email || '');
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; provider?: string } | null>(null);

  const fetchEmailStatus = async () => {
    try {
      const res = await fetch('/api/auth/send-otp-email');
      if (res.ok) {
        const data = await res.json();
        setEmailStatus(data);
      }
    } catch {}
  };

  useEffect(() => {
    if (activeTab === 'email') {
      fetchEmailStatus();
      if (!testEmailAddress && user?.email) {
        setTestEmailAddress(user.email);
      }
    }
  }, [activeTab, user?.email]);

  // Programme Control Settings state
  const [prgCats, setPrgCats] = useState(programmeCategories);
  const [prgStats, setPrgStats] = useState(programmeStatuses);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#3b82f6');
  const [newStatName, setNewStatName] = useState('');
  const [newStatColor, setNewStatColor] = useState('#6366f1');
  const [newStatProgress, setNewStatProgress] = useState(true);
  const [newStatCompleted, setNewStatCompleted] = useState(false);
  const [prgNotice, setPrgNotice] = useState<string | null>(null);

  // System Audit Trail state
  const [systemAuditLogs, setSystemAuditLogs] = useState<SystemAuditLog[]>([]);
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<string>('all');
  const [auditSearchQuery, setAuditSearchQuery] = useState('');

  useEffect(() => {
    setSystemAuditLogs(getSystemAuditLogs());
    const handler = () => setSystemAuditLogs(getSystemAuditLogs());
    window.addEventListener('chroma_audit_log_updated', handler);
    return () => window.removeEventListener('chroma_audit_log_updated', handler);
  }, []);

  const filteredAuditLogs = useMemo(() => {
    return systemAuditLogs.filter((log) => {
      if (auditCategoryFilter !== 'all' && log.category !== auditCategoryFilter) {
        return false;
      }
      if (auditSearchQuery.trim()) {
        const q = auditSearchQuery.toLowerCase();
        const actorMatch = log.actor_name?.toLowerCase().includes(q);
        const targetMatch = log.target_name?.toLowerCase().includes(q);
        const actionMatch = log.action?.toLowerCase().includes(q);
        const detailsMatch = log.details?.toLowerCase().includes(q);
        const deptMatch = log.department_name?.toLowerCase().includes(q);
        if (!actorMatch && !targetMatch && !actionMatch && !detailsMatch && !deptMatch) {
          return false;
        }
      }
      return true;
    });
  }, [systemAuditLogs, auditCategoryFilter, auditSearchQuery]);

  React.useEffect(() => {
    setPrgCats(programmeCategories);
  }, [programmeCategories]);

  React.useEffect(() => {
    setPrgStats(programmeStatuses);
  }, [programmeStatuses]);

  const handleAddPrgCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const newCat = {
      id: `pcat-${Date.now()}`,
      name: newCatName.trim(),
      color: newCatColor,
      is_active: true,
      order: prgCats.length + 1,
    };
    setPrgCats([...prgCats, newCat]);
    setNewCatName('');
  };

  const handleAddPrgStatus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStatName.trim()) return;
    const newStat = {
      id: `pstat-${Date.now()}`,
      name: newStatName.trim(),
      color: newStatColor,
      counts_as_progress: newStatProgress,
      counts_as_completed: newStatCompleted,
      is_active: true,
      order: prgStats.length + 1,
    };
    setPrgStats([...prgStats, newStat]);
    setNewStatName('');
  };

  const moveCat = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= prgCats.length) return;
    const list = [...prgCats];
    const [moved] = list.splice(index, 1);
    list.splice(targetIdx, 0, moved);
    setPrgCats(list.map((c, i) => ({ ...c, order: i + 1 })));
  };

  const moveStat = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= prgStats.length) return;
    const list = [...prgStats];
    const [moved] = list.splice(index, 1);
    list.splice(targetIdx, 0, moved);
    setPrgStats(list.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const handleSavePrgSettings = async () => {
    await updateProgrammeControlSettings(prgCats, prgStats);
    setPrgNotice('Programme categories and workflow statuses updated and saved to database successfully!');
    setTimeout(() => setPrgNotice(null), 3500);
  };

  // New status form state
  const [newStatusName, setNewStatusName] = useState('');
  const [newStatusColor, setNewStatusColor] = useState('#6366f1');
  const [newStatusType, setNewStatusType] = useState<StatusType>('in_progress');
  const [countsAsCompleted, setCountsAsCompleted] = useState(false);
  const [isTerminal, setIsTerminal] = useState(false);

  // Status editing and color control state
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<TaskStatus | null>(null);
  const [activeColorPickerStatusId, setActiveColorPickerStatusId] = useState<string | null>(null);

  // Target editing state
  const [editingTargets, setEditingTargets] = useState<Record<string, number>>(weeklyTargets);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // If user session is cleared (e.g. on logout), return null cleanly while redirecting to /login
  if (!user) {
    return null;
  }

  // Check Owner permissions (SYS-001)
  if (role !== 'owner') {
    return (
      <div className="p-8 text-center max-w-lg mx-auto space-y-3">
        <div className="h-12 w-12 rounded-full bg-rose-500/10 text-rose-500 mx-auto flex items-center justify-center">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h2 className="text-base font-bold text-foreground">Access Restricted</h2>
        <p className="text-xs text-muted-foreground">
          System Control is accessible only to the organization Owner. Please switch persona to Owner in the sidebar persona dropdown to access global settings.
        </p>
    </div>
  );
}

  const currentDeptStatuses = statuses
    .filter((s) => s.department_id === selectedDeptId && s.is_active)
    .sort((a, b) => a.display_order - b.display_order);

  const handleStatusColorChange = async (statusId: string, newColor: string) => {
    await updateStatus(statusId, { color: newColor });
    const target = statuses.find((s) => s.id === statusId);
    setStatusNotice(`Color for "${target?.name || 'Status'}" updated to ${newColor} across all workspaces.`);
    setTimeout(() => setStatusNotice(null), 3500);
  };

  const moveDepartmentStatus = async (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= currentDeptStatuses.length) return;
    const current = currentDeptStatuses[index];
    const target = currentDeptStatuses[targetIdx];
    const tempOrder = current.display_order;
    await Promise.all([
      updateStatus(current.id, { display_order: target.display_order }),
      updateStatus(target.id, { display_order: tempOrder }),
    ]);
    setStatusNotice(`Reordered stage "${current.name}" moved ${direction}.`);
    setTimeout(() => setStatusNotice(null), 3500);
  };

  const handlePrgStatusColorChange = async (statId: string, newColor: string) => {
    const updated = prgStats.map((s) => (s.id === statId ? { ...s, color: newColor } : s));
    setPrgStats(updated);
    await updateProgrammeControlSettings(prgCats, updated);
    setStatusNotice(`Programme stage color updated to ${newColor}.`);
    setTimeout(() => setStatusNotice(null), 3500);
  };

  const handleAddStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStatusName.trim() || !selectedDeptId) return;

    const slug = newStatusName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const nextOrder = currentDeptStatuses.length + 1;

    await addStatus({
      department_id: selectedDeptId,
      name: newStatusName,
      slug,
      color: newStatusColor,
      display_order: nextOrder,
      status_type: newStatusType,
      is_terminal: isTerminal,
      counts_as_completed: countsAsCompleted,
      is_active: true,
    });

    setNewStatusName('');
  };

  const handleSaveTargets = async () => {
    for (const [deptId, target] of Object.entries(editingTargets)) {
      await updateWeeklyTarget(deptId, target);
    }
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 text-xs text-purple-600 dark:text-purple-400 font-semibold">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Owner Global Governance</span>
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground mt-1">
          System Control & Workflow Configuration
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Configure dynamic department statuses, adjust weekly workload quotas, and inspect audit trails.
        </p>
      </div>

      {/* Global Status Notification Banner */}
      {statusNotice && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{statusNotice}</span>
          </div>
          <button
            onClick={() => setStatusNotice(null)}
            className="p-1 rounded-md text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Modal: Edit Workflow Stage */}
      {editingStatus && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                <Palette className="h-4 w-4 text-primary" />
                <span>Edit Workflow Stage</span>
              </h3>
              <button
                onClick={() => setEditingStatus(null)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-foreground mb-1">Status Name</label>
                <input
                  type="text"
                  value={editingStatus.name}
                  onChange={(e) => setEditingStatus({ ...editingStatus, name: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div>
                <label className="block font-semibold text-foreground mb-1">Badge Color & Palette</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={editingStatus.color || '#f59e0b'}
                    onChange={(e) => setEditingStatus({ ...editingStatus, color: e.target.value })}
                    className="h-9 w-12 rounded cursor-pointer border border-border bg-transparent p-0.5"
                  />
                  <input
                    type="text"
                    value={editingStatus.color || '#f59e0b'}
                    onChange={(e) => setEditingStatus({ ...editingStatus, color: e.target.value })}
                    className="flex-1 bg-background border border-border rounded-lg px-3 py-2 text-foreground font-mono"
                  />
                </div>

                {/* Preset Swatches in Modal */}
                <div className="flex items-center gap-1.5 flex-wrap pt-2.5">
                  {PRESET_COLORS.map((p) => (
                    <button
                      key={p.hex}
                      type="button"
                      onClick={() => setEditingStatus({ ...editingStatus, color: p.hex })}
                      className={cn(
                        'h-6 w-6 rounded-full border-2 transition-all cursor-pointer',
                        editingStatus.color?.toLowerCase() === p.hex.toLowerCase()
                          ? 'border-primary ring-2 ring-primary/30 scale-110 shadow-sm'
                          : 'border-transparent hover:scale-110'
                      )}
                      style={{ backgroundColor: p.hex }}
                      title={`${p.label} (${p.hex})`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-foreground mb-1">System Classification</label>
                <select
                  value={editingStatus.status_type}
                  onChange={(e) => setEditingStatus({ ...editingStatus, status_type: e.target.value as StatusType })}
                  className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed / Finished</option>
                  <option value="rejected">Rejected</option>
                  <option value="paused">Paused</option>
                  <option value="ended">Ended / Cancelled</option>
                  <option value="custom">Custom</option>
                </select>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingStatus.counts_as_completed}
                    onChange={(e) => setEditingStatus({ ...editingStatus, counts_as_completed: e.target.checked })}
                    className="rounded border-border text-primary focus:ring-primary"
                  />
                  <span className="text-foreground">Counts as Finished in Workload Telemetry</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingStatus.is_terminal}
                    onChange={(e) => setEditingStatus({ ...editingStatus, is_terminal: e.target.checked })}
                    className="rounded border-border text-primary focus:ring-primary"
                  />
                  <span className="text-foreground">Terminal Status (Archived / Final State)</span>
                </label>
              </div>

              {/* Live Badge Preview */}
              <div className="p-3 bg-muted/40 rounded-xl border border-border flex items-center justify-between">
                <span className="text-muted-foreground font-semibold text-xs">Live Badge Preview:</span>
                {(() => {
                  const pb = getStatusBadgeClasses(editingStatus);
                  return (
                    <span
                      className={cn('inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full border shadow-2xs', pb.bg, pb.text, pb.border)}
                      style={pb.style}
                    >
                      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', pb.dotBg)} style={pb.dotStyle} />
                      <span>{editingStatus.name || 'Preview'}</span>
                    </span>
                  );
                })()}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEditingStatus(null)}
                  className="px-3 py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await updateStatus(editingStatus.id, {
                      name: editingStatus.name,
                      color: editingStatus.color,
                      status_type: editingStatus.status_type,
                      counts_as_completed: editingStatus.counts_as_completed,
                      is_terminal: editingStatus.is_terminal,
                    });
                    setStatusNotice(`Stage "${editingStatus.name}" updated successfully.`);
                    setTimeout(() => setStatusNotice(null), 3500);
                    setEditingStatus(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-border pb-2 text-xs font-semibold flex-wrap">
        <button
          onClick={() => setActiveTab('categories')}
          className={cn(
            'px-3.5 py-2 rounded-xl transition-all cursor-pointer',
            activeTab === 'categories' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          Department Categories (Dropdown Settings)
        </button>
        <button
          onClick={() => setActiveTab('statuses')}
          className={cn(
            'px-3.5 py-2 rounded-xl transition-all cursor-pointer',
            activeTab === 'statuses' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          Dynamic Workflow Statuses
        </button>
        <button
          onClick={() => setActiveTab('targets')}
          className={cn(
            'px-3.5 py-2 rounded-xl transition-all cursor-pointer',
            activeTab === 'targets' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          Weekly Workload Targets
        </button>
        <button
          onClick={() => setActiveTab('programme')}
          className={cn(
            'px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5',
            activeTab === 'programme' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Programme Control Settings</span>
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          className={cn(
            'px-3.5 py-2 rounded-xl transition-all cursor-pointer',
            activeTab === 'audit' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          Activity Audit Logs
        </button>
        <button
          onClick={() => setActiveTab('email')}
          className={cn(
            'px-3.5 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5',
            activeTab === 'email' ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Mail className="h-3.5 w-3.5" />
          <span>Email & Security OTP Dispatcher</span>
        </button>
      </div>

      {/* Tab: Department Categories (Dropdown Settings) */}
      {activeTab === 'categories' && (
        <div className="space-y-6">
          {/* Department Selector */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border p-4 rounded-2xl">
            <div>
              <label className="text-xs font-bold text-foreground block">Select Department Dropdown to Configure:</label>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Categories configure the dropdown options shown when adding assignments or filtering department boards.
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {departments.map((dept) => (
                <button
                  key={dept.id}
                  onClick={() => setSelectedDeptId(dept.id)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer border',
                    selectedDeptId === dept.id
                      ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                      : 'bg-background hover:bg-muted text-muted-foreground border-border'
                  )}
                >
                  {dept.name}
                </button>
              ))}
            </div>
          </div>

          {categorySuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-xs flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{categorySuccess}</span>
            </div>
          )}

          {/* Active Department Categories Manager */}
          {(() => {
            const activeDept = departments.find((d) => d.id === selectedDeptId) || departments[0];
            const categories = getCategoriesForDepartment(activeDept?.slug || 'editing');

            const handleAddCat = async (e: React.FormEvent) => {
              e.preventDefault();
              if (!newCategoryName.trim()) return;
              await addCategoryToDepartment(activeDept.slug, newCategoryName.trim());
              setCategorySuccess(`Added "${newCategoryName.trim()}" to ${activeDept.name} categories.`);
              setNewCategoryName('');
              setTimeout(() => setCategorySuccess(null), 3000);
            };

            const handleRemoveCat = (cat: string) => {
              setCatToDelete({ deptSlug: activeDept.slug, deptName: activeDept.name, category: cat });
            };

            return (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Active Categories List */}
                <div className="lg:col-span-2 bg-card border border-border rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-border">
                    <div>
                      <h3 className="font-bold text-sm text-foreground">
                        {activeDept.name} Active Categories ({categories.length})
                      </h3>
                      <span className="text-[11px] text-muted-foreground">
                        These categories are selectable in the task creation form and board filters
                      </span>
                    </div>
                    <span className="font-mono text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                      {activeDept.slug}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    {categories.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-4">No categories configured yet.</p>
                    ) : (
                      categories.map((cat) => {
                        const usageCount = tasks.filter((t) => t.department_id === activeDept.id && t.category === cat).length;
                        return (
                          <div
                            key={cat}
                            className="flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-xl border border-border bg-muted/40 text-xs font-semibold text-foreground hover:border-primary/50 transition-colors shadow-xs"
                          >
                            <span>{cat}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-md bg-background text-muted-foreground border border-border">
                              {usageCount} tasks
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveCat(cat)}
                              className="text-muted-foreground hover:text-rose-500 p-0.5 rounded transition-colors cursor-pointer"
                              title={`Remove ${cat}`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Add Category Form */}
                <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
                  <div className="pb-3 border-b border-border">
                    <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                      <Plus className="h-4 w-4 text-primary" />
                      <span>Add New Category</span>
                    </h3>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Adds a category option to the {activeDept.name} dropdown.
                    </p>
                  </div>

                  <form onSubmit={handleAddCat} className="space-y-3.5 text-xs">
                    <div>
                      <label className="block font-semibold text-foreground mb-1">Category Name *</label>
                      <input
                        type="text"
                        required
                        value={newCategoryName}
                        onChange={(e) => setNewCategoryName(e.target.value)}
                        placeholder={
                          activeDept.slug === 'editing' ? 'e.g. Essay, Article, Poem...' :
                          activeDept.slug === 'media' ? 'e.g. Promotion Poster, Writings Poster...' :
                          activeDept.slug === 'video' ? 'e.g. Talk Video, AI Video...' :
                          activeDept.slug === 'outreach' ? 'e.g. DH Insitution, CIC Institutuin...' :
                          activeDept.slug === 'programe' ? 'e.g. Promotion Programe, English Programe...' :
                          'e.g. Ledger Entry, Student Donation, Hospitality...'
                        }
                        className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add to {activeDept.name} Dropdown</span>
                    </button>
                  </form>
                </div>
              </div>
            );
          })()}

          {/* All Departments Reference Table */}
          <div className="bg-card border border-border rounded-2xl p-6 space-y-3">
            <h4 className="font-bold text-sm text-foreground">Global Department Dropdown Schema Reference</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              {departments.map((dept) => {
                const cats = getCategoriesForDepartment(dept.slug);
                return (
                  <div key={dept.id} className="p-4 rounded-xl bg-muted/20 border border-border space-y-2">
                    <div className="font-bold text-foreground flex items-center justify-between">
                      <span>{dept.name}</span>
                      <span className="text-[10px] text-muted-foreground font-mono">{cats.length} options</span>
                    </div>
                    <ul className="space-y-1 text-muted-foreground text-[11px]">
                      {cats.map((c) => (
                        <li key={c} className="flex items-center gap-1.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tab 1: Dynamic Workflow Statuses (Section 7) */}
      {activeTab === 'statuses' && (
        <div className="space-y-6">
          {/* Department Selector */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label className="text-xs font-bold text-foreground shrink-0">Select Department:</label>
            <div className="flex items-center gap-2 flex-wrap">
              {departments.map((dept) => (
                <button
                  key={dept.id}
                  onClick={() => setSelectedDeptId(dept.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer',
                    selectedDeptId === dept.id
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground'
                  )}
                >
                  {dept.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Statuses List & Order */}
            <div className="lg:col-span-2 bg-card border border-border rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <h3 className="font-bold text-sm text-foreground">
                  Configured Workflow Stages ({currentDeptStatuses.length})
                </h3>
                <span className="text-xs text-muted-foreground">Order determines dropdown sequence</span>
              </div>

              <div className="space-y-2.5">
                {currentDeptStatuses.map((st, index) => {
                  const badge = getStatusBadgeClasses(st);
                  const isPickerOpen = activeColorPickerStatusId === st.id;

                  return (
                    <div key={st.id} className="space-y-1.5">
                      <div className="p-3 rounded-xl bg-muted/40 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs transition-colors hover:bg-muted/60">
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Reordering Controls */}
                          <div className="flex flex-col gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => moveDepartmentStatus(index, 'up')}
                              disabled={index === 0}
                              title="Move Stage Up"
                              className="p-0.5 rounded text-muted-foreground hover:text-foreground disabled:opacity-20 cursor-pointer"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveDepartmentStatus(index, 'down')}
                              disabled={index === currentDeptStatuses.length - 1}
                              title="Move Stage Down"
                              className="p-0.5 rounded text-muted-foreground hover:text-foreground disabled:opacity-20 cursor-pointer"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                          </div>

                          <span className="h-6 w-6 rounded-md bg-background border border-border flex items-center justify-center font-mono font-bold text-muted-foreground text-[11px] shrink-0">
                            {index + 1}
                          </span>

                          {/* Direct Interactive Color Picker Swatch */}
                          <div className="relative group shrink-0">
                            <label className="cursor-pointer block" title="Click to choose custom color">
                              <span
                                className="h-5 w-5 rounded-full shrink-0 border-2 border-background shadow-xs ring-1 ring-border group-hover:scale-115 transition-transform block cursor-pointer"
                                style={{ backgroundColor: st.color || '#f59e0b' }}
                              />
                              <input
                                type="color"
                                value={st.color || '#f59e0b'}
                                onChange={(e) => handleStatusColorChange(st.id, e.target.value)}
                                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                              />
                            </label>
                          </div>

                          <div>
                            <div className="font-semibold text-foreground flex items-center gap-2 flex-wrap">
                              <span>{st.name}</span>
                              <span className="text-[10px] font-mono text-muted-foreground">({st.slug})</span>
                              {/* Quick Palette Toggle Button */}
                              <button
                                type="button"
                                onClick={() => setActiveColorPickerStatusId(isPickerOpen ? null : st.id)}
                                className={cn(
                                  'text-[10px] font-mono px-1.5 py-0.5 rounded border transition-colors flex items-center gap-1 cursor-pointer',
                                  isPickerOpen
                                    ? 'bg-primary/10 border-primary text-primary'
                                    : 'bg-background border-border text-muted-foreground hover:text-primary hover:border-primary'
                                )}
                                title="Click to toggle quick palette presets"
                              >
                                <Palette className="h-3 w-3" />
                                <span>{st.color || '#f59e0b'}</span>
                              </button>
                            </div>
                            <div className="text-[10px] text-muted-foreground flex items-center gap-2 mt-0.5 flex-wrap">
                              <span>Classification: <strong className="text-foreground capitalize">{st.status_type}</strong></span>
                              {st.counts_as_completed && (
                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                  · Counts as Finished
                                </span>
                              )}
                              {st.is_terminal && <span>· Terminal</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                          {/* Live System Badge Preview */}
                          <span
                            className={cn('inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border shadow-2xs', badge.bg, badge.text, badge.border)}
                            style={badge.style}
                            title="Live status badge preview as shown in workspace"
                          >
                            <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', badge.dotBg)} style={badge.dotStyle} />
                            <span>Preview</span>
                          </span>

                          <button
                            type="button"
                            onClick={() => setEditingStatus(st)}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                            title="Edit Stage Details"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => deactivateStatus(st.id)}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Deactivate status (preserves historical tasks)"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Expandable Palette Presets Bar for this status */}
                      {isPickerOpen && (
                        <div className="p-2.5 rounded-xl bg-background border border-primary/40 flex items-center gap-2 flex-wrap shadow-sm">
                          <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                            <Palette className="h-3 w-3 text-primary" />
                            <span>Select Color:</span>
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {PRESET_COLORS.map((p) => (
                              <button
                                key={p.hex}
                                type="button"
                                onClick={() => {
                                  handleStatusColorChange(st.id, p.hex);
                                  setActiveColorPickerStatusId(null);
                                }}
                                className={cn(
                                  'h-5 w-5 rounded-full border-2 transition-transform cursor-pointer',
                                  st.color?.toLowerCase() === p.hex.toLowerCase()
                                    ? 'border-primary ring-2 ring-primary/30 scale-110 shadow-xs'
                                    : 'border-background hover:scale-115'
                                )}
                                style={{ backgroundColor: p.hex }}
                                title={`${p.label} (${p.hex})`}
                              />
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveColorPickerStatusId(null)}
                            className="ml-auto text-[10px] text-muted-foreground hover:text-foreground px-2 py-0.5 rounded-md bg-muted"
                          >
                            Close
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Add New Status Card (Section 7.1, 7.2 & 7.3) */}
            <div className="bg-card border border-border rounded-2xl p-5 space-y-4 h-fit">
              <div className="pb-3 border-b border-border">
                <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                  <Plus className="h-4 w-4 text-primary" />
                  <span>Add Department Status</span>
                </h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Immediately updates task forms, board tabs, charts, and reports system-wide.
                </p>
              </div>

              <form onSubmit={handleAddStatus} className="space-y-3.5 text-xs">
                <div>
                  <label className="block font-semibold text-foreground mb-1">Status Name *</label>
                  <input
                    type="text"
                    required
                    value={newStatusName}
                    onChange={(e) => setNewStatusName(e.target.value)}
                    placeholder="e.g. Needs Revision, In Review"
                    className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-foreground mb-1">Badge Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={newStatusColor}
                      onChange={(e) => setNewStatusColor(e.target.value)}
                      className="h-9 w-12 rounded cursor-pointer border border-border bg-transparent p-0.5"
                    />
                    <input
                      type="text"
                      value={newStatusColor}
                      onChange={(e) => setNewStatusColor(e.target.value)}
                      className="flex-1 bg-background border border-border rounded-lg px-3 py-2 text-foreground font-mono"
                    />
                  </div>
                  {/* Preset swatches for Add Status */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-2">
                    {PRESET_COLORS.map((p) => (
                      <button
                        key={p.hex}
                        type="button"
                        onClick={() => setNewStatusColor(p.hex)}
                        className={cn(
                          'h-5 w-5 rounded-full border-2 transition-all cursor-pointer',
                          newStatusColor.toLowerCase() === p.hex.toLowerCase()
                            ? 'border-primary ring-2 ring-primary/30 scale-110 shadow-xs'
                            : 'border-transparent hover:scale-110'
                        )}
                        style={{ backgroundColor: p.hex }}
                        title={`${p.label} (${p.hex})`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-foreground mb-1">System Classification</label>
                  <select
                    value={newStatusType}
                    onChange={(e) => setNewStatusType(e.target.value as StatusType)}
                    className="w-full bg-background border border-border rounded-lg px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed / Finished</option>
                    <option value="rejected">Rejected</option>
                    <option value="paused">Paused</option>
                    <option value="ended">Ended / Cancelled</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>

                <div className="space-y-2 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={countsAsCompleted}
                      onChange={(e) => setCountsAsCompleted(e.target.checked)}
                      className="rounded border-border text-primary focus:ring-primary"
                    />
                    <span className="font-semibold text-foreground">Counts toward Member Completed Quota</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isTerminal}
                      onChange={(e) => setIsTerminal(e.target.checked)}
                      className="rounded border-border text-primary focus:ring-primary"
                    />
                    <span className="font-semibold text-foreground">Terminal / Final Stage</span>
                  </label>
                </div>

                <button
                  type="submit"
                  className="w-full mt-2 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors shadow-sm"
                >
                  Add Status to Department
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Weekly Targets (Section 12.2 & 21.1) */}
      {activeTab === 'targets' && (
        <div className="bg-card border border-border rounded-2xl p-6 max-w-2xl space-y-6">
          <div className="pb-3 border-b border-border">
            <h3 className="font-bold text-base text-foreground">
              Department Weekly Target Quotas (Per Member)
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              These quotas feed into the Section 21 carry-forward engine across consecutive weeks.
            </p>
          </div>

          <div className="space-y-4">
            {departments.map((dept) => (
              <div
                key={dept.id}
                className="p-4 rounded-xl bg-muted/30 border border-border flex items-center justify-between gap-4 text-xs"
              >
                <div>
                  <h4 className="font-bold text-foreground text-sm">{dept.name}</h4>
                  <p className="text-muted-foreground text-[11px]">
                    Role Title: <strong className="text-foreground">{dept.responsible_role_title}</strong>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={editingTargets[dept.id] ?? dept.default_weekly_target}
                    onChange={(e) =>
                      setEditingTargets((prev) => ({
                        ...prev,
                        [dept.id]: parseInt(e.target.value) || 1,
                      }))
                    }
                    className="w-20 bg-background border border-border rounded-lg px-3 py-1.5 text-center font-mono font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <span className="text-muted-foreground font-semibold">per week</span>
                </div>
              </div>
            ))}
          </div>

          {saveSuccess && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" />
              <span>Weekly targets updated successfully!</span>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              onClick={handleSaveTargets}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-xs hover:bg-primary/90 transition-colors shadow-sm"
            >
              <Save className="h-4 w-4" />
              <span>Save Target Changes</span>
            </button>
          </div>
        </div>
      )}

      {/* Tab: Programme Control Settings */}
      {activeTab === 'programme' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border p-5 rounded-2xl">
            <div>
              <div className="flex items-center gap-2 text-xs text-primary font-bold">
                <Sparkles className="h-4 w-4" />
                <span>Centralized Programme Architecture</span>
              </div>
              <h2 className="text-base font-extrabold text-foreground mt-0.5">
                Programme Categories & Workflow Status Governance
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Add, reorder, and toggle programme categories and statuses. Deactivating preserves historical logs and assignments.
              </p>
            </div>
            <button
              onClick={handleSavePrgSettings}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-xs hover:bg-primary/90 transition-all shadow-sm cursor-pointer shrink-0"
            >
              <Save className="h-4 w-4" />
              <span>Save Programme Settings</span>
            </button>
          </div>

          {prgNotice && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-xs flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{prgNotice}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Programme Categories Column */}
            <div className="bg-card border border-border rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <div>
                  <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                    <FolderKanban className="h-4 w-4 text-primary" />
                    <span>Programme Categories</span>
                  </h3>
                  <span className="text-[11px] text-muted-foreground">
                    Categories shown in programme creation and filter tabs ({prgCats.length})
                  </span>
                </div>
              </div>

              {/* Existing Categories List */}
              <div className="space-y-2">
                {prgCats.map((cat, idx) => (
                  <div
                    key={cat.id}
                    className="p-3 rounded-xl border border-border/80 bg-background/50 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-border shadow-xs"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="font-semibold text-foreground truncate">{cat.name}</span>
                      <span
                        className={cn(
                          'text-[10px] font-mono px-2 py-0.5 rounded-full uppercase font-bold shrink-0',
                          cat.is_active ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-muted text-muted-foreground'
                        )}
                      >
                        {cat.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveCat(idx, 'up')}
                        disabled={idx === 0}
                        title="Move Up"
                        className="p-1 rounded-md text-muted-foreground hover:text-foreground disabled:opacity-20 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCat(idx, 'down')}
                        disabled={idx === prgCats.length - 1}
                        title="Move Down"
                        className="p-1 rounded-md text-muted-foreground hover:text-foreground disabled:opacity-20 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const updated = prgCats.map((c, i) => (i === idx ? { ...c, is_active: !c.is_active } : c));
                          setPrgCats(updated);
                        }}
                        className="p-1 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
                        title={cat.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {cat.is_active ? <ToggleRight className="h-4 w-4 text-emerald-500" /> : <ToggleLeft className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Add New Category */}
              <form onSubmit={handleAddPrgCategory} className="pt-3 border-t border-border space-y-3 text-xs">
                <span className="font-bold text-foreground block">Add New Programme Category</span>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    required
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="e.g. Literary Conclave"
                    className="sm:col-span-3 bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs"
                  />
                  <input
                    type="color"
                    value={newCatColor}
                    onChange={(e) => setNewCatColor(e.target.value)}
                    className="w-full h-9 rounded-xl bg-background border border-border cursor-pointer p-1"
                    title="Choose Category Color"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2 rounded-xl bg-muted hover:bg-muted/80 text-foreground font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Category to Scheme</span>
                </button>
              </form>
            </div>

            {/* Programme Statuses Column */}
            <div className="bg-card border border-border rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <div>
                  <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                    <History className="h-4 w-4 text-primary" />
                    <span>Programme Workflow Statuses</span>
                  </h3>
                  <span className="text-[11px] text-muted-foreground">
                    Execution stages & progress weightings ({prgStats.length})
                  </span>
                </div>
              </div>

              {/* Existing Statuses List */}
              <div className="space-y-2">
                {prgStats.map((stat, idx) => (
                  <div
                    key={stat.id}
                    className="p-3 rounded-xl border border-border/80 bg-background/50 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                      <label className="relative group cursor-pointer block" title="Click to choose custom stage color">
                        <span
                          className="w-4 h-4 rounded-full shrink-0 border border-border shadow-xs block group-hover:scale-115 transition-transform cursor-pointer"
                          style={{ backgroundColor: stat.color || '#6366f1' }}
                        />
                        <input
                          type="color"
                          value={stat.color || '#6366f1'}
                          onChange={(e) => handlePrgStatusColorChange(stat.id, e.target.value)}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                      </label>
                      <span className="font-semibold text-foreground truncate">{stat.name}</span>
                      {stat.counts_as_progress && (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400">
                          Progress
                        </span>
                      )}
                      {stat.counts_as_completed && (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                          Done
                        </span>
                      )}
                      <span
                        className={cn(
                          'text-[10px] font-mono px-2 py-0.5 rounded-full uppercase font-bold shrink-0',
                          stat.is_active ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-muted text-muted-foreground'
                        )}
                      >
                        {stat.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveStat(idx, 'up')}
                        disabled={idx === 0}
                        title="Move Up"
                        className="p-1 rounded-md text-muted-foreground hover:text-foreground disabled:opacity-20 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStat(idx, 'down')}
                        disabled={idx === prgStats.length - 1}
                        title="Move Down"
                        className="p-1 rounded-md text-muted-foreground hover:text-foreground disabled:opacity-20 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const updated = prgStats.map((s, i) => (i === idx ? { ...s, is_active: !s.is_active } : s));
                          setPrgStats(updated);
                        }}
                        className="p-1 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
                        title={stat.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {stat.is_active ? <ToggleRight className="h-4 w-4 text-emerald-500" /> : <ToggleLeft className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Add New Status */}
              <form onSubmit={handleAddPrgStatus} className="pt-3 border-t border-border space-y-3 text-xs">
                <span className="font-bold text-foreground block">Add New Programme Workflow Status</span>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    required
                    value={newStatName}
                    onChange={(e) => setNewStatName(e.target.value)}
                    placeholder="e.g. In Review"
                    className="sm:col-span-3 bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs"
                  />
                  <input
                    type="color"
                    value={newStatColor}
                    onChange={(e) => setNewStatColor(e.target.value)}
                    className="w-full h-9 rounded-xl bg-background border border-border cursor-pointer p-1"
                    title="Choose Status Color"
                  />
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={newStatProgress}
                      onChange={(e) => setNewStatProgress(e.target.checked)}
                      className="rounded border-border text-primary focus:ring-primary"
                    />
                    <span>Counts as Progress</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={newStatCompleted}
                      onChange={(e) => setNewStatCompleted(e.target.checked)}
                      className="rounded border-border text-primary focus:ring-primary"
                    />
                    <span>Counts as Completed</span>
                  </label>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 rounded-xl bg-muted hover:bg-muted/80 text-foreground font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Status to Scheme</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: System Audit Logs (With Filters, Search, Human Names, and Excluded Task Data) */}
      {activeTab === 'audit' && (
        <div className="bg-card border border-border rounded-2xl p-5 md:p-6 space-y-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-border gap-3">
            <div>
              <h3 className="font-extrabold text-base text-foreground flex items-center gap-2">
                <History className="h-5 w-5 text-primary" />
                <span>Executive Activity & Governance Audit Trail</span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Human-readable logs for accounts, meetings, announcements, role requests, to-dos, and deletions. Workspace tasks are tracked in their respective workspace.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => exportAuditLogsToPdf(filteredAuditLogs)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card text-foreground text-xs font-semibold hover:bg-muted transition-colors cursor-pointer"
                title="Export Filtered Audit Trail as PDF Report"
              >
                <Printer className="h-3.5 w-3.5 text-primary" />
                <span>Export PDF</span>
              </button>

              <button
                onClick={() => exportAuditLogsToExcel(filteredAuditLogs)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors cursor-pointer shadow-xs"
                title="Export Filtered Audit Trail as Excel / CSV"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel</span>
              </button>
            </div>
          </div>

          {/* Filter Bar & Search */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <input
                type="text"
                value={auditSearchQuery}
                onChange={(e) => setAuditSearchQuery(e.target.value)}
                placeholder="Search audit trail by actor, action, target, or details..."
                className="w-full bg-background border border-border rounded-xl pl-9 pr-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-2xs"
              />
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'all', label: 'All Activity' },
                { id: 'account', label: 'Accounts & Sign-in' },
                { id: 'announcement', label: 'Announcements' },
                { id: 'meeting', label: 'Meetings' },
                { id: 'role_request', label: 'Role Requests' },
                { id: 'todo', label: 'Workspace To-Dos' },
                { id: 'deletion', label: 'Deletions' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setAuditCategoryFilter(cat.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-xl font-semibold transition-all cursor-pointer text-xs',
                    auditCategoryFilter === cat.id
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted'
                  )}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Audit Events List */}
          <div className="space-y-3">
            <div className="text-[11px] text-muted-foreground font-semibold flex items-center justify-between px-1">
              <span>Showing {filteredAuditLogs.length} of {systemAuditLogs.length} events logged</span>
              <span className="font-mono uppercase text-[10px]">Realtime Audit Persistence</span>
            </div>

            {filteredAuditLogs.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground bg-muted/20 border border-border rounded-2xl">
                No activity records found matching your filter or search query.
              </div>
            ) : (
              <div className="divide-y divide-border/60 border border-border rounded-2xl overflow-hidden bg-background">
                {filteredAuditLogs.map((log) => {
                  const dateStr = log.created_at;
                  let categoryColor = 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20';
                  let IconComponent = User;

                  if (log.category === 'announcement') {
                    categoryColor = 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20';
                    IconComponent = Megaphone;
                  } else if (log.category === 'meeting') {
                    categoryColor = 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20';
                    IconComponent = Calendar;
                  } else if (log.category === 'role_request') {
                    categoryColor = 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20';
                    IconComponent = GitPullRequest;
                  } else if (log.category === 'todo') {
                    categoryColor = 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20';
                    IconComponent = CheckSquare;
                  } else if (log.category === 'deletion') {
                    categoryColor = 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20';
                    IconComponent = Trash2;
                  }

                  return (
                    <div key={log.id} className="p-4 hover:bg-muted/30 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className={cn('p-2 rounded-xl shrink-0 mt-0.5 border', categoryColor)}>
                          <IconComponent className="h-4 w-4" />
                        </span>

                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-foreground text-sm">{log.action}</span>
                            <span className={cn('text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border', categoryColor)}>
                              {log.category.replace('_', ' ')}
                            </span>
                            {log.target_name && (
                              <span className="text-[11px] font-semibold text-foreground/90 bg-muted px-2 py-0.5 rounded-lg truncate max-w-xs">
                                {log.target_name}
                              </span>
                            )}
                            {log.department_name && (
                              <span className="text-[10px] text-muted-foreground font-mono">
                                • {log.department_name}
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {log.details}
                          </p>

                          <div className="flex items-center gap-2 text-[10px] text-muted-foreground pt-0.5">
                            <span>Performed by:</span>
                            <strong className="text-foreground">{log.actor_name}</strong>
                            {log.actor_role && (
                              <span className="uppercase text-[9px] font-mono px-1.5 py-0.2 rounded bg-muted">
                                {log.actor_role}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 self-end md:self-center font-mono text-[11px] text-muted-foreground">
                        {dateStr ? new Date(dateStr).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        }) : 'Recent'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab: Email & Security OTP Dispatcher */}
      {activeTab === 'email' && (
        <div className="space-y-6">
          <div className="p-6 rounded-3xl bg-card border border-border space-y-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
              <div>
                <h3 className="font-extrabold text-base text-foreground flex items-center gap-2">
                  <Mail className="h-5 w-5 text-primary" />
                  <span>Transactional Email & OTP Delivery Engine</span>
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Sends one-time security codes exclusively to registered user email inboxes for password reveals and resets.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'text-xs font-mono font-bold px-3 py-1 rounded-full border',
                    emailStatus && emailStatus.activeCount > 0
                      ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-600 border-amber-500/30'
                  )}
                >
                  {emailStatus ? `${emailStatus.activeCount} Provider(s) Connected` : 'Checking Providers...'}
                </span>
                <button
                  type="button"
                  onClick={fetchEmailStatus}
                  className="px-3 py-1 text-xs border border-border rounded-xl hover:bg-muted text-muted-foreground font-semibold cursor-pointer"
                >
                  Refresh
                </button>
              </div>
            </div>

            {/* Provider Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Resend */}
              <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-foreground">Resend API</span>
                  <span
                    className={cn(
                      'text-[10px] font-mono font-bold px-2 py-0.5 rounded-full',
                      emailStatus?.providers?.resend?.configured
                        ? 'bg-emerald-500/20 text-emerald-600'
                        : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {emailStatus?.providers?.resend?.configured ? 'Active' : 'Not Set'}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Fast Next.js transactional email API. Free tier provides 3,000 emails/month.
                </p>
                <div className="text-[10px] text-muted-foreground font-mono bg-background p-2 rounded-lg border border-border">
                  ENV: RESEND_API_KEY
                </div>
              </div>

              {/* Brevo */}
              <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-foreground">Brevo API</span>
                  <span
                    className={cn(
                      'text-[10px] font-mono font-bold px-2 py-0.5 rounded-full',
                      emailStatus?.providers?.brevo?.configured
                        ? 'bg-emerald-500/20 text-emerald-600'
                        : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {emailStatus?.providers?.brevo?.configured ? 'Active' : 'Not Set'}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Sends directly to any email address. Free tier provides 300 emails/day.
                </p>
                <div className="text-[10px] text-muted-foreground font-mono bg-background p-2 rounded-lg border border-border">
                  ENV: BREVO_API_KEY
                </div>
              </div>

              {/* SMTP / Gmail */}
              <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-foreground">SMTP / Gmail</span>
                  <span
                    className={cn(
                      'text-[10px] font-mono font-bold px-2 py-0.5 rounded-full',
                      emailStatus?.providers?.smtp?.configured
                        ? 'bg-emerald-500/20 text-emerald-600'
                        : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {emailStatus?.providers?.smtp?.configured ? 'Active' : 'Not Set'}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Uses Nodemailer with your Gmail App Password or custom SMTP server.
                </p>
                <div className="text-[10px] text-muted-foreground font-mono bg-background p-2 rounded-lg border border-border">
                  ENV: SMTP_USER, SMTP_PASS
                </div>
              </div>
            </div>

            {/* Test Email Dispatch Form */}
            <div className="p-5 rounded-2xl bg-primary/5 border border-primary/20 space-y-4">
              <div>
                <h4 className="font-bold text-sm text-foreground flex items-center gap-2">
                  <Send className="h-4 w-4 text-primary" />
                  <span>Send Test Verification Email</span>
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Verify real email reception by sending a live test security OTP email to your inbox.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Mail className="absolute left-3.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <input
                    type="email"
                    value={testEmailAddress}
                    onChange={(e) => setTestEmailAddress(e.target.value)}
                    placeholder="Enter email e.g. naseefugr1022@gmail.com"
                    className="w-full bg-background border border-border rounded-xl pl-10 pr-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary shadow-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!testEmailAddress.trim()) return;
                    setIsSendingTest(true);
                    setTestResult(null);
                    try {
                      const res = await fetch('/api/auth/send-otp-email', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          email: testEmailAddress,
                          code: Math.floor(100000 + Math.random() * 900000).toString(),
                          purpose: 'test_email',
                          recipientName: user?.full_name || 'Administrator',
                        }),
                      });
                      const data = await res.json();
                      if (res.ok && data.success) {
                        setTestResult({
                          success: true,
                          message: data.message || `Test verification email dispatched to ${testEmailAddress}.`,
                          provider: data.provider,
                        });
                      } else {
                        setTestResult({
                          success: false,
                          message: data.error || 'Failed to dispatch test email.',
                        });
                      }
                    } catch {
                      setTestResult({
                        success: false,
                        message: 'Network error communicating with email dispatch route.',
                      });
                    } finally {
                      setIsSendingTest(false);
                    }
                  }}
                  disabled={isSendingTest || !testEmailAddress.trim()}
                  className="px-5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer shadow-xs shrink-0"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{isSendingTest ? 'Dispatching Test Mail...' : 'Send Test Security Email'}</span>
                </button>
              </div>

              {testResult && (
                <div
                  className={cn(
                    'p-3.5 rounded-xl text-xs space-y-1 border',
                    testResult.success
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-600'
                  )}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    {testResult.success ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                    <span>{testResult.success ? 'Dispatch Succeeded' : 'Dispatch Failed'}</span>
                    {testResult.provider && (
                      <span className="font-mono text-[10px] px-2 py-0.2 rounded-full bg-emerald-500/20 ml-auto">
                        Provider: {testResult.provider}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] leading-relaxed opacity-90">{testResult.message}</p>
                </div>
              )}
            </div>

            {/* Quick Setup Instructions */}
            <div className="space-y-3 pt-2 border-t border-border">
              <h4 className="font-bold text-xs text-foreground uppercase tracking-wider">
                How to Connect a Live Email Provider
              </h4>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Add any one of the following configurations to your{' '}
                <code className="px-1.5 py-0.5 rounded bg-muted font-mono text-[11px] text-foreground">.env.local</code>{' '}
                file in your project root, then restart your server:
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-muted/30 border border-border space-y-1.5">
                  <span className="font-bold text-foreground block">1. Free Resend API</span>
                  <p className="text-[11px] text-muted-foreground">Sign up at resend.com, grab your free API key, and add:</p>
                  <pre className="text-[10px] font-mono p-2 rounded-lg bg-background border border-border overflow-x-auto text-foreground">
                    RESEND_API_KEY=re_12345...
                  </pre>
                </div>
                <div className="p-3.5 rounded-xl bg-muted/30 border border-border space-y-1.5">
                  <span className="font-bold text-foreground block">2. Free Brevo API</span>
                  <p className="text-[11px] text-muted-foreground">Sign up at brevo.com, generate an API key, and add:</p>
                  <pre className="text-[10px] font-mono p-2 rounded-lg bg-background border border-border overflow-x-auto text-foreground">
                    BREVO_API_KEY=xkeysib-...
                  </pre>
                </div>
                <div className="p-3.5 rounded-xl bg-muted/30 border border-border space-y-1.5">
                  <span className="font-bold text-foreground block">3. Gmail SMTP</span>
                  <p className="text-[11px] text-muted-foreground">Enable 2-Step Verification & create a Google App Password:</p>
                  <pre className="text-[10px] font-mono p-2 rounded-lg bg-background border border-border overflow-x-auto text-foreground">
                    SMTP_USER=you@gmail.com&#10;SMTP_PASS=xxxx-xxxx-xxxx
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
          {catToDelete && (
        <TwoStepDeleteModal
          isOpen={Boolean(catToDelete)}
          title={`Remove Category from ${catToDelete.deptName}`}
          itemTitle={catToDelete.category}
          itemDetails={`Department: ${catToDelete.deptName} (${catToDelete.deptSlug})`}
          onClose={() => setCatToDelete(null)}
          onConfirmDelete={async () => {
            await removeCategoryFromDepartment(catToDelete.deptSlug, catToDelete.category);
            setCategorySuccess(`Removed "${catToDelete.category}" from ${catToDelete.deptName}.`);
            setCatToDelete(null);
            setTimeout(() => setCategorySuccess(null), 3000);
          }}
        />
      )}
</div>
  );
}
