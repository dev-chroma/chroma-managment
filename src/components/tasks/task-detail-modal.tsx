'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Task, TaskStatus, Profile, Department } from '@/types/database';
import { useData } from '@/lib/context/data-context';
import { useAuth } from '@/lib/context/auth-context';
import {
  validateStatusTransition,
  getStatusBadgeClasses,
  getOrderedDepartmentStatuses,
} from '@/lib/services/status-engine';
import {
  X,
  Clock,
  Calendar,
  User,
  ExternalLink,
  History,
  Archive,
  AlertTriangle,
  CheckCircle2,
  Share2,
  Lock,
  RotateCcw,
  ChevronRight,
} from 'lucide-react';
import { GoogleDocsButton } from '@/components/tasks/google-docs-button';
import { cn } from '@/lib/utils';
import { format, parseISO } from 'date-fns';
import { TwoStepDeleteModal } from '@/components/common/two-step-delete-modal';

interface TaskDetailModalProps {
  task: Task;
  department: Department;
  statuses: TaskStatus[];
  members: Profile[];
  isOpen: boolean;
  onClose: () => void;
}

export function TaskDetailModal({
  task: taskProp,
  department,
  statuses,
  members,
  isOpen,
  onClose,
}: TaskDetailModalProps) {
  const { user, role } = useAuth();
  const { tasks, authors, updateTaskStatus, updateTask, archiveTask, activityLogs } = useData();

  // Resolve live task from context so status/history changes reflect immediately without reopening modal
  const task = tasks.find((t) => t.id === taskProp.id) || taskProp;

  // Auto-connect profile link from System Control Authors Directory if not stored directly on task
  const matchedDirectoryAuthor = useMemo(() => {
    const nm = (task.author_name || '').trim().toLowerCase();
    if (!nm) return null;
    return authors.find((a) => a.full_name.trim().toLowerCase() === nm) || null;
  }, [authors, task.author_name]);
  const resolvedProfileLink = task.profile_link || matchedDirectoryAuthor?.profile_link || '';

  const orderedStatuses = useMemo(
    () => getOrderedDepartmentStatuses(statuses, department.id),
    [statuses, department.id]
  );

  const currentStatus = orderedStatuses.find((s) => s.id === task.status_id) || statuses.find((s) => s.id === task.status_id);
  const currentIndex = orderedStatuses.findIndex((s) => s.id === task.status_id);
  const assignee = members.find((m) => m.id === task.assigned_to);

  const [selectedStatusId, setSelectedStatusId] = useState(task.status_id);
  const [rejectionRemarks, setRejectionRemarks] = useState(task.rejection_reason || '');
  const [showRejectionInput, setShowRejectionInput] = useState(false);
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    setSelectedStatusId(task.status_id);
    setRejectionRemarks(task.rejection_reason || '');
    setShowRejectionInput(false);
    setTransitionError(null);
  }, [task.id, task.status_id, task.rejection_reason]);

  if (!isOpen) return null;

  const isAssigned = user?.id === task.assigned_to;
  const isPrivileged = role === 'owner' || role === 'admin';
  const canEditStatus = isPrivileged || isAssigned;
  const taskLogs = activityLogs.filter((l) => l.task_id === task.id);

  const handleStatusChange = async (newId: string) => {
    if (newId === task.status_id || isUpdating) return;
    setTransitionError(null);

    const targetStatus = orderedStatuses.find((s) => s.id === newId) || statuses.find((s) => s.id === newId);
    const validation = validateStatusTransition(
      currentStatus,
      targetStatus,
      role,
      isAssigned,
      orderedStatuses,
      department.slug
    );

    if (!validation.allowed) {
      setTransitionError(validation.reason || 'Transition not allowed.');
      return;
    }

    setSelectedStatusId(newId);

    if (targetStatus?.slug === 'rejected' || targetStatus?.status_type === 'rejected') {
      setShowRejectionInput(true);
      return;
    }

    setShowRejectionInput(false);
    setIsUpdating(true);
    try {
      const ok = await updateTaskStatus(task.id, newId);
      if (!ok) {
        setSelectedStatusId(task.status_id);
        setTransitionError('Cannot skip stages. Move to the next stage or return to any previous stage.');
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleConfirmRejection = async () => {
    setIsUpdating(true);
    try {
      const ok = await updateTaskStatus(
        task.id,
        selectedStatusId,
        rejectionRemarks.trim() || 'Rejected by editorial review'
      );
      if (!ok) {
        setSelectedStatusId(task.status_id);
        setTransitionError('Unable to update rejection status.');
      }
      setShowRejectionInput(false);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleAssigneeChange = async (newAssigneeId: string) => {
    if (!isPrivileged) return;
    await updateTask(task.id, { assigned_to: newAssigneeId || null });
  };

  const handleArchive = async () => {
    if (!isPrivileged) return;
    setIsDeleteOpen(true);
  };

  const badgeStyle = getStatusBadgeClasses(currentStatus);

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      <div className="bg-card border border-border rounded-2xl max-w-2xl w-full p-6 animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-border">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                {task.auto_id}
              </span>
              <span
                className={cn('inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full border shadow-2xs', badgeStyle.bg, badgeStyle.text, badgeStyle.border)}
                style={badgeStyle.style}
              >
                <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', badgeStyle.dotBg)} style={badgeStyle.dotStyle} />
                <span>{currentStatus?.name || 'Unknown'}</span>
              </span>
              {task.category && (
                <span className="text-xs text-muted-foreground px-2 py-0.5 rounded bg-muted/60">
                  {task.category}
                </span>
              )}
            </div>
            <h2 className="text-lg font-bold text-foreground mt-1">{task.title}</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Status Transition Control (Sequential Forward + Jump Back to Any Previous) */}
        <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                Workflow Status Transition
              </label>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Move forward one stage at a time, or jump back to any previous stage (returning automatically removes later stage data).
              </p>
            </div>
            <span className="text-[11px] text-muted-foreground shrink-0">
              {isPrivileged ? 'Admin/Owner Access' : isAssigned ? 'Assigned Member Access' : 'View Only'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {orderedStatuses.map((status, idx) => {
              const isActive = status.id === task.status_id;
              const isSelected = status.id === selectedStatusId;
              const isStatusRejected = status.slug === 'rejected' || status.status_type === 'rejected';
              const canClickStatus = canEditStatus || (isStatusRejected && department.slug === 'editing' && Boolean(user));
              const isLockedForward = !isStatusRejected && currentIndex !== -1 && idx > currentIndex + 1;
              const isNextStep = currentIndex !== -1 && idx === currentIndex + 1;
              const isPreviousStep = currentIndex !== -1 && idx < currentIndex;
              const isDisabled = !canClickStatus || isLockedForward || isUpdating;

              const tooltip = isActive
                ? `Current stage: ${status.name}`
                : isStatusRejected
                ? `Reject anytime: mark as "${status.name}" from any stage`
                : isLockedForward
                ? `Locked: advance to "${orderedStatuses[currentIndex + 1]?.name}" first (cannot skip stages)`
                : isPreviousStep
                ? `Return to "${status.name}" (automatically clears later stage & completion data)`
                : `Advance to next stage: ${status.name}`;

              return (
                <button
                  key={status.id}
                  type="button"
                  onClick={() => handleStatusChange(status.id)}
                  disabled={isDisabled}
                  title={tooltip}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all inline-flex items-center gap-1.5',
                    isDisabled && !isActive ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
                    isActive
                      ? 'ring-2 ring-primary ring-offset-1 text-white'
                      : isStatusRejected && canClickStatus
                      ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40'
                      : isNextStep && canClickStatus
                      ? 'bg-primary/5 hover:bg-primary/15 text-foreground border-primary/50 shadow-2xs'
                      : 'bg-background hover:bg-muted text-foreground border-border',
                    isSelected && !isActive && 'border-primary bg-primary/10'
                  )}
                  style={{
                    backgroundColor: isActive ? status.color : undefined,
                    borderColor: isSelected && !isActive ? status.color : undefined,
                  }}
                >
                  {isLockedForward && <Lock className="h-3 w-3 shrink-0 opacity-70" />}
                  {isPreviousStep && !isLockedForward && <RotateCcw className="h-3 w-3 shrink-0 opacity-70" />}
                  <span>{status.name}</span>
                  {isNextStep && !isActive && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-primary" />}
                </button>
              );
            })}
          </div>

          {/* Rejection Prompt (Editing Rule) */}
          {showRejectionInput && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 space-y-2 mt-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-4 w-4" />
                <span>Editorial Rejection Remarks (Optional)</span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                This writing will count as finished work for the Editor, and can be rejected directly from any stage.
              </p>
              <textarea
                rows={2}
                value={rejectionRemarks}
                onChange={(e) => setRejectionRemarks(e.target.value)}
                placeholder="Optional: specify rejection grounds and mentor constructive feedback..."
                className="w-full bg-background border border-border rounded px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-rose-500"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  onClick={() => setShowRejectionInput(false)}
                  className="px-2.5 py-1 text-xs rounded border border-border text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmRejection}
                  disabled={isUpdating}
                  className="px-3 py-1 text-xs rounded bg-rose-600 text-white font-semibold hover:bg-rose-700"
                >
                  {isUpdating ? 'Recording...' : 'Confirm Rejection'}
                </button>
              </div>
            </div>
          )}

          {transitionError && (
            <div className="text-xs text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{transitionError}</span>
            </div>
          )}
        </div>

        {/* Rejection notice if already rejected */}
        {task.rejection_reason && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs space-y-1">
            <span className="font-bold text-rose-600 dark:text-rose-400">Recorded Rejection Reason:</span>
            <p className="text-foreground leading-relaxed">{task.rejection_reason}</p>
          </div>
        )}

        {/* Details Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <span className="text-muted-foreground block text-[11px]">Responsible Assignee</span>
            {isPrivileged ? (
              <select
                value={task.assigned_to || ''}
                onChange={(e) => handleAssigneeChange(e.target.value)}
                className="mt-1 bg-background border border-border rounded px-2 py-1 text-foreground font-medium w-full"
              >
                <option value="">Unassigned</option>
                {members
                  .filter(
                    (m) =>
                      m.system_role !== 'owner' &&
                      m.system_role !== 'admin' &&
                      (m.department_id === department.id || m.system_role === 'general_member')
                  )
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} ({m.system_role === 'general_member' ? 'General Member' : `${department.responsible_role_title || 'Member'}`})
                    </option>
                  ))}
              </select>
            ) : (
              <span className="font-semibold text-foreground mt-1 block">
                {assignee?.full_name || 'Unassigned'}
              </span>
            )}
          </div>

          <div>
            <span className="text-muted-foreground block text-[11px]">Target Deadline</span>
            <span className="font-semibold text-foreground mt-1 block">
              {task.deadline ? format(parseISO(task.deadline), 'MMM dd, yyyy') : 'No deadline'}
            </span>
          </div>

          <div>
            <span className="text-muted-foreground block text-[11px]">Created On</span>
            <span className="font-semibold text-foreground mt-1 block">
              {format(parseISO(task.created_at), 'MMM dd, yyyy')}
            </span>
          </div>

          {task.author_name && department.slug === 'editing' && (
            <div>
              <span className="text-muted-foreground block text-[11px]">Author</span>
              <span className="font-semibold text-foreground mt-1 block">{task.author_name}</span>
            </div>
          )}

          {department.slug === 'media' && task.custom_fields?.file_link && (
            <div>
              <span className="text-muted-foreground block text-[11px]">File Link</span>
              <a
                href={task.custom_fields.file_link}
                target="_blank"
                rel="noreferrer"
                className="text-primary hover:underline mt-1 inline-flex items-center gap-1 font-medium"
              >
                <span>Open File</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          {resolvedProfileLink && (department.slug === 'editing' || department.slug === 'programe') && (
            <div>
              <span className="text-muted-foreground block text-[11px]">
                Profile / Link {!task.profile_link && matchedDirectoryAuthor ? '(Auto-linked)' : ''}
              </span>
              <a
                href={resolvedProfileLink}
                target="_blank"
                rel="noreferrer"
                className="text-primary hover:underline mt-1 inline-flex items-center gap-1 font-medium"
              >
                <span>View Link</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          {department.slug === 'editing' && (
            <div>
              <span className="text-muted-foreground block text-[11px] mb-1">Google Docs</span>
              <GoogleDocsButton
                url={task.custom_fields?.google_doc_link}
                linkedLabel="Open Google Docs"
                missingLabel="No Docs Link"
              />
            </div>
          )}
        </div>

        {/* Instructions / Description */}
        {task.description && (
          <div className="space-y-1.5">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Instructions & Notes
            </span>
            <p className="text-xs text-foreground bg-muted/30 border border-border/60 p-3 rounded-xl leading-relaxed whitespace-pre-wrap">
              {task.description}
            </p>
          </div>
        )}

        {/* Activity History Timeline (Section 8.1 & 8.2) */}
        <div className="space-y-2 pt-2 border-t border-border">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
              <History className="h-3.5 w-3.5" />
              <span>Activity History & Audit</span>
            </div>
            <span className="text-[10px] text-muted-foreground font-mono">
              {taskLogs.length} events logged
            </span>
          </div>

          <div className="space-y-2 max-h-40 overflow-y-auto text-xs pr-1">
            {taskLogs.length === 0 ? (
              <div className="text-muted-foreground text-[11px] py-1">
                Initial assignment record created on {format(parseISO(task.created_at), 'MMM dd, yyyy')}.
              </div>
            ) : (
              taskLogs.map((log) => {
                const prev = statuses.find((s) => s.id === log.previous_status_id);
                const next = statuses.find((s) => s.id === log.new_status_id);
                const author = members.find((m) => m.id === log.changed_by);
                return (
                  <div key={log.id} className="p-2 rounded-lg bg-muted/40 border border-border/50 space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-foreground">
                        {log.action === 'created' ? 'Task Created' : 'Status Transition'}
                      </span>
                      <span className="text-muted-foreground font-mono">
                        {format(parseISO(log.created_at), 'MMM dd, HH:mm')}
                      </span>
                    </div>
                    {prev && next && (
                      <div className="text-[11px] text-muted-foreground">
                        Moved from <strong className="text-foreground">{prev.name}</strong> →{' '}
                        <strong className="text-foreground">{next.name}</strong>
                      </div>
                    )}
                    {log.remarks && (
                      <div className="text-[11px] italic text-muted-foreground">
                        &quot;{log.remarks}&quot;
                      </div>
                    )}
                    <div className="text-[10px] text-muted-foreground">
                      By {author?.full_name || 'System / Member'}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-border">
          {isPrivileged ? (
            <button
              onClick={handleArchive}
              className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
            >
              <Archive className="h-3.5 w-3.5" />
              <span>Archive Task</span>
            </button>
          ) : <div />}

          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors"
          >
            Done
          </button>
        </div>
              {isDeleteOpen && (
          <TwoStepDeleteModal
            isOpen={isDeleteOpen}
            title="Archive / Delete Task Assignment"
            itemTitle={task.title}
            itemDetails={`Auto ID: ${task.auto_id} · Department: ${department.name}`}
            onClose={() => setIsDeleteOpen(false)}
            onConfirmDelete={async () => {
              await archiveTask(task.id);
              setIsDeleteOpen(false);
              onClose();
            }}
          />
        )}
</div>
    </div>
  );
}
