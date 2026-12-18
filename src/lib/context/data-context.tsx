'use client';

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  Department,
  TaskStatus,
  Task,
  TaskActivityLog,
  Announcement,
  Meeting,
  ResourceItem,
  RoleRequest,
  WeeklyTarget,
  DepartmentSlug,
  LedgerEntry,
  StudentDonation,
  MoneyHolding,
  DebtEntry,
  FinanceSheetConfig,
  WorkspaceTodo,
  Programme,
  ProgrammeCategoryConfig,
  ProgrammeStatusConfig,
  ProgrammeTask,
  ProgrammeNote,
  ProgrammeGuest,
  ProgrammeCandidate,
  ProgrammeParticipant,
  ProgrammeActivity,
  AuthorProfile,
  BillVoucherRecord,
} from '@/types/database';
import {
  INITIAL_DEPARTMENTS,
  INITIAL_STATUSES,
  INITIAL_TASKS,
  INITIAL_ANNOUNCEMENTS,
  INITIAL_MEETINGS,
  INITIAL_RESOURCES,
  INITIAL_ROLE_REQUESTS,
  DEFAULT_DEPARTMENT_CATEGORIES,
  INITIAL_MONEY_HOLDINGS,
  INITIAL_STUDENT_DONATIONS,
  INITIAL_DEBT_ENTRIES,
  INITIAL_FINANCE_SHEET_CONFIG,
  INITIAL_TODOS,
  INITIAL_PROGRAMMES,
  INITIAL_PROGRAMME_CATEGORIES,
  INITIAL_PROGRAMME_STATUSES,
  INITIAL_PROGRAMME_TASKS,
  INITIAL_PROGRAMME_NOTES,
  INITIAL_PROGRAMME_GUESTS,
  INITIAL_PROGRAMME_CANDIDATES,
  INITIAL_PROGRAMME_PARTICIPANTS,
  INITIAL_PROGRAMME_ACTIVITIES,
} from '@/lib/mock/initial-data';
import { useAuth } from './auth-context';
import { isTaskQualifyingFinished } from '@/lib/services/workload-engine';
import { getOrderedDepartmentStatuses } from '@/lib/services/status-engine';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { sortTasksDescending } from '@/lib/utils';
import { recordAuditLog } from '@/lib/services/audit-service';

const generateUUID = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

const toValidUUIDOrNull = (val?: string | null, depts?: Department[]): string | null => {
  if (!val || typeof val !== 'string' || !val.trim()) return null;
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(val)) return val;
  if (depts) {
    const d = depts.find((dept) => dept.slug === val || dept.id === val);
    if (d && uuidRegex.test(d.id)) return d.id;
  }
  return null;
};

interface DataContextType {
  departments: Department[];
  statuses: TaskStatus[];
  tasks: Task[];
  activityLogs: TaskActivityLog[];
  announcements: Announcement[];
  meetings: Meeting[];
  resources: ResourceItem[];
  roleRequests: RoleRequest[];
  weeklyTargets: Record<string, number>;
  departmentCategories: Record<string, string[]>;
  getCategoriesForDepartment: (deptSlugOrId: string) => string[];
  addCategoryToDepartment: (deptSlugOrId: string, category: string) => Promise<boolean>;
  removeCategoryFromDepartment: (deptSlugOrId: string, category: string) => Promise<boolean>; // departmentId -> target
  getDepartmentBySlug: (slug: string) => Department | undefined;
  getStatusesForDepartment: (departmentId: string) => TaskStatus[];
  getTasksForDepartment: (departmentId: string) => Task[];
  createTask: (data: Partial<Task> & { department_id: string; title: string }) => Promise<Task>;
  bulkCreateTasks: (tasksData: Array<Partial<Task> & { department_id: string; title: string }>) => Promise<Task[]>;
  updateTaskStatus: (taskId: string, newStatusId: string, remarks?: string) => Promise<boolean>;
  updateTask: (taskId: string, updates: Partial<Task>) => Promise<boolean>;
  archiveTask: (taskId: string) => Promise<boolean>;
  deleteTask: (taskId: string) => Promise<boolean>;
  toggleTaskPause: (taskId: string) => Promise<boolean>;
  addStatus: (statusData: Omit<TaskStatus, 'id' | 'created_at' | 'updated_at'>) => Promise<TaskStatus>;
  updateStatus: (statusId: string, updates: Partial<TaskStatus>) => Promise<boolean>;
  deactivateStatus: (statusId: string) => Promise<boolean>;
  updateWeeklyTarget: (departmentId: string, newTarget: number) => Promise<boolean>;
  createRoleRequest: (data: Omit<RoleRequest, 'id' | 'status' | 'created_at'>) => Promise<RoleRequest>;
  reviewRoleRequest: (requestId: string, decision: 'approved' | 'rejected', remarks?: string) => Promise<boolean>;
  deleteRoleRequest: (requestId: string, permanent?: boolean) => Promise<boolean>;
  restoreRoleRequest: (requestId: string) => Promise<boolean>;
  addAnnouncement: (data: Omit<Announcement, 'id' | 'created_at'>) => Promise<Announcement>;
  updateAnnouncement: (id: string, updates: Partial<Announcement>) => Promise<boolean>;
  deleteAnnouncement: (id: string) => Promise<boolean>;
  addMeeting: (data: Omit<Meeting, 'id' | 'created_at'>) => Promise<Meeting>;
  updateMeeting: (id: string, updates: Partial<Meeting>) => Promise<boolean>;
  deleteMeeting: (id: string) => Promise<boolean>;
  addResource: (data: Omit<ResourceItem, 'id' | 'created_at'>) => Promise<ResourceItem>;
  deleteResource: (id: string) => Promise<boolean>;
  ledgerEntries: LedgerEntry[];
  studentDonations: StudentDonation[];
  moneyHoldings: MoneyHolding[];
  customBookBalance: number | null;
  sheetConfig: FinanceSheetConfig;
  addLedgerEntry: (entry: Omit<LedgerEntry, 'id' | 'created_at' | 'updated_at'>) => Promise<LedgerEntry>;
  updateLedgerEntry: (id: string, updates: Partial<LedgerEntry>) => Promise<boolean>;
  deleteLedgerEntry: (id: string) => Promise<boolean>;
  bulkImportLedger: (entries: Array<Omit<LedgerEntry, 'id' | 'created_at' | 'updated_at'>>) => Promise<number>;
  addStudentDonation: (donation: Omit<StudentDonation, 'id' | 'created_at' | 'updated_at'>) => Promise<StudentDonation>;
  updateStudentDonation: (id: string, updates: Partial<StudentDonation>) => Promise<boolean>;
  deleteStudentDonation: (id: string) => Promise<boolean>;
  updateMoneyHolding: (id: string, updates: Partial<MoneyHolding>) => Promise<boolean>;
  addMoneyHolding: (holding: Omit<MoneyHolding, 'id' | 'updated_at'>) => Promise<MoneyHolding>;
  deleteMoneyHolding: (id: string) => Promise<boolean>;
  setCustomBookBalance: (amount: number | null) => void;
  updateSheetConfig: (config: Partial<FinanceSheetConfig>) => void;
  syncFromGoogleSheet: (sheetUrlOrCsv?: string) => Promise<{ success: boolean; count: number; error?: string }>;
  todos: WorkspaceTodo[];
  addTodo: (todo: Omit<WorkspaceTodo, 'id' | 'created_at' | 'updated_at'>) => Promise<WorkspaceTodo>;
  updateTodo: (id: string, updates: Partial<WorkspaceTodo>) => Promise<boolean>;
  deleteTodo: (id: string) => Promise<boolean>;
  toggleTodoStatus: (id: string) => Promise<boolean>;
  syncStudentDonationsFromSheet: (sheetName: 'SS1' | 'SS2' | 'ALL') => Promise<{ success: boolean; count: number; error?: string }>;
  pushToGoogleSheet: (webhookUrl?: string) => Promise<{ success: boolean; error?: string }>;
  debtEntries: DebtEntry[];
  addDebtEntry: (entry: Omit<DebtEntry, 'id' | 'balance' | 'created_at' | 'updated_at'>) => Promise<DebtEntry>;
  updateDebtEntry: (id: string, updates: Partial<DebtEntry>) => Promise<boolean>;
  deleteDebtEntry: (id: string) => Promise<boolean>;
  syncDebtsFromSheet: () => Promise<{ success: boolean; count: number; error?: string }>;
  pushDebtsToSheet: () => Promise<{ success: boolean; error?: string }>;
  billsVouchers: BillVoucherRecord[];
  addBillVoucher: (record: Omit<BillVoucherRecord, 'id' | 'created_at' | 'updated_at'>) => Promise<BillVoucherRecord>;
  updateBillVoucher: (id: string, updates: Partial<BillVoucherRecord>) => Promise<boolean>;
  deleteBillVoucher: (id: string) => Promise<boolean>;
  toggleTaskTodo: (taskId: string, todoId: string) => Promise<boolean>;
  addTaskTodo: (taskId: string, text: string) => Promise<boolean>;
  // Programme Management
  programmes: Programme[];
  programmeCategories: ProgrammeCategoryConfig[];
  programmeStatuses: ProgrammeStatusConfig[];
  programmeTasks: ProgrammeTask[];
  programmeNotes: ProgrammeNote[];
  programmeGuests: ProgrammeGuest[];
  programmeCandidates: ProgrammeCandidate[];
  programmeParticipants: ProgrammeParticipant[];
  programmeActivities: ProgrammeActivity[];
  addProgramme: (programme: Omit<Programme, 'id' | 'unique_code' | 'created_at' | 'updated_at'>) => Promise<Programme>;
  updateProgramme: (id: string, updates: Partial<Programme>) => Promise<boolean>;
  deleteProgramme: (id: string) => Promise<boolean>;
  toggleProgrammePause: (id: string) => Promise<boolean>;
  addProgrammeTask: (task: Omit<ProgrammeTask, 'id' | 'created_at'>) => Promise<ProgrammeTask>;
  updateProgrammeTask: (id: string, updates: Partial<ProgrammeTask>) => Promise<boolean>;
  deleteProgrammeTask: (id: string) => Promise<boolean>;
  toggleProgrammeTaskStatus: (id: string) => Promise<boolean>;
  addProgrammeNote: (note: Omit<ProgrammeNote, 'id' | 'created_at' | 'updated_at'>) => Promise<ProgrammeNote>;
  updateProgrammeNote: (id: string, updates: Partial<ProgrammeNote>) => Promise<boolean>;
  deleteProgrammeNote: (id: string) => Promise<boolean>;
  addProgrammeGuest: (guest: Omit<ProgrammeGuest, 'id' | 'created_at' | 'updated_at'>) => Promise<ProgrammeGuest>;
  updateProgrammeGuest: (id: string, updates: Partial<ProgrammeGuest>) => Promise<boolean>;
  deleteProgrammeGuest: (id: string) => Promise<boolean>;
  addProgrammeCandidate: (candidate: Omit<ProgrammeCandidate, 'id' | 'created_at' | 'updated_at'>) => Promise<ProgrammeCandidate>;
  updateProgrammeCandidate: (id: string, updates: Partial<ProgrammeCandidate>) => Promise<boolean>;
  deleteProgrammeCandidate: (id: string) => Promise<boolean>;
  addProgrammeParticipant: (participant: Omit<ProgrammeParticipant, 'id' | 'created_at' | 'updated_at'>) => Promise<ProgrammeParticipant>;
  updateProgrammeParticipant: (id: string, updates: Partial<ProgrammeParticipant>) => Promise<boolean>;
  deleteProgrammeParticipant: (id: string) => Promise<boolean>;
  addProgrammeActivity: (activity: Omit<ProgrammeActivity, 'id' | 'created_at'>) => Promise<ProgrammeActivity>;
  updateProgrammeControlSettings: (categories: ProgrammeCategoryConfig[], statuses: ProgrammeStatusConfig[]) => Promise<boolean>;
  // Authors Directory (Control Settings)
  authors: AuthorProfile[];
  addAuthor: (author: Omit<AuthorProfile, 'id' | 'created_at' | 'updated_at'>) => Promise<AuthorProfile>;
  updateAuthor: (id: string, updates: Partial<AuthorProfile>) => Promise<boolean>;
  deleteAuthor: (id: string) => Promise<boolean>;
  importAuthorsFromTasks: () => Promise<number>;
  bulkUpsertAuthors: (
    items: Array<Omit<AuthorProfile, 'id' | 'created_at' | 'updated_at'>>,
    options?: { updateExisting?: boolean }
  ) => Promise<{ added: number; updated: number; skipped: number }>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { user, role } = useAuth();
  const [departments, setDepartments] = useState<Department[]>(INITIAL_DEPARTMENTS);
  const [statuses, setStatuses] = useState<TaskStatus[]>(INITIAL_STATUSES);
  const [tasks, setTasks] = useState<Task[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_tasks');
      if (stored) {
        try {
          const parsed: Task[] = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const existingIds = new Set(parsed.map((t) => t.id));
            const missingInitials = INITIAL_TASKS.filter((t) => !existingIds.has(t.id));
            return [...parsed, ...missingInitials].sort(sortTasksDescending);
          }
        } catch {}
      }
    }
    return [...INITIAL_TASKS].sort(sortTasksDescending);
  });
  const [activityLogs, setActivityLogs] = useState<TaskActivityLog[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_activity_logs');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) return parsed;
        } catch {}
      }
    }
    return [];
  });
  const appendActivityLogs = (incoming: TaskActivityLog[]) => {
    if (!incoming.length) return;
    setActivityLogs((prev) => {
      const seen = new Set(incoming.map((l) => l.id));
      const updated = [...incoming, ...prev.filter((l) => !seen.has(l.id))];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_activity_logs', JSON.stringify(updated));
      }
      return updated;
    });
  };
  const [announcements, setAnnouncements] = useState<Announcement[]>(INITIAL_ANNOUNCEMENTS);
  const [meetings, setMeetings] = useState<Meeting[]>(INITIAL_MEETINGS);
  const [resources, setResources] = useState<ResourceItem[]>(INITIAL_RESOURCES);
  const [roleRequests, setRoleRequests] = useState<RoleRequest[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_role_requests');
      if (stored) {
        try {
          return JSON.parse(stored);
        } catch {}
      }
    }
    return INITIAL_ROLE_REQUESTS;
  });
  const [weeklyTargets, setWeeklyTargets] = useState<Record<string, number>>({
    'd1111111-1111-1111-1111-111111111111': 3, // Editing
    'd2222222-2222-2222-2222-222222222222': 3, // Media
    'd3333333-3333-3333-3333-333333333333': 2, // Video
    'd4444444-4444-4444-4444-444444444444': 3, // Outreach
    'd5555555-5555-5555-5555-555555555555': 2, // Programe
    'd6666666-6666-6666-6666-666666666666': 1, // Finance
  });

  // Workspace To-Do State
  const [todos, setTodos] = useState<WorkspaceTodo[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_workspace_todos');
      if (stored) {
        try { return JSON.parse(stored); } catch {}
      }
    }
    return INITIAL_TODOS;
  });

  // Financial Workspace States (Ledger is strictly synced ONLY from/to Google Sheet)
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);

  const [billsVouchers, setBillsVouchers] = useState<BillVoucherRecord[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_bills_vouchers');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) return parsed;
        } catch {}
      }
    }
    return [];
  });

  const [studentDonations, setStudentDonations] = useState<StudentDonation[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_student_donations');
      if (stored) {
        try {
          const parsed: StudentDonation[] = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            let migrated = false;
            const cleaned = parsed.map((d) => {
              const pledged = Number(d.pledged_amount) || 250;
              const collected = Math.max(0, Number(d.collected_amount) || 0);
              const balance = Math.max(0, pledged - collected);
              const status: 'paid' | 'partial' | 'pending' =
                collected >= pledged ? 'paid' : collected > 0 ? 'partial' : 'pending';
              let id = d.id;
              if (!uuidRegex.test(String(id || ''))) {
                migrated = true;
                const sheetPrefix = d.sheet_name === 'SS2' ? '10000002' : '10000001';
                const numPart = String(d.admission_no || d.serial_no || Math.floor(Math.random() * 999999)).replace(/\D/g, '') || '0';
                id = `${sheetPrefix}-0000-4000-8000-${numPart.padStart(12, '0').slice(-12)}`;
              }
              return {
                ...d,
                id,
                pledged_amount: pledged,
                collected_amount: collected,
                balance,
                status,
                receipt_no: collected > 0 ? (d.receipt_no || `REC-${d.sheet_name || 'SS1'}-${d.admission_no || d.serial_no || '01'}`) : null,
              };
            });
            if (migrated) {
              localStorage.setItem('chromadiaries_student_donations', JSON.stringify(cleaned));
            }
            return cleaned;
          }
        } catch {}
      }
    }
    return INITIAL_STUDENT_DONATIONS;
  });

  const [moneyHoldings, setMoneyHoldings] = useState<MoneyHolding[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_money_holdings');
      if (stored) {
        try { return JSON.parse(stored); } catch {}
      }
    }
    return INITIAL_MONEY_HOLDINGS;
  });

  const [customBookBalance, setCustomBookBalanceState] = useState<number | null>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_custom_book_balance');
      if (stored !== null) {
        const num = parseFloat(stored);
        if (!isNaN(num)) return num;
      }
    }
    return 5655;
  });

  const [sheetConfig, setSheetConfigState] = useState<FinanceSheetConfig>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_sheet_config');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed === 'object') {
            if (
              !parsed.apps_script_url ||
              parsed.apps_script_url.includes('AKfycbzFLHRck8uno6AyP9EKg7ej_8un_tZz22_lh0I1IFD0a76ubiPV1XrMYsqbyfefxCpj') ||
              parsed.apps_script_url.includes('AKfycbzgK9hQUjKqtQaEd6mV901X19iF1d0i78NgVQHYsPjWMMImucl-I_Ts3m233N6gOGVY') ||
              parsed.apps_script_url.includes('AKfycbwxaCy4L62S5NcoiuU3S2K260P0qT5gsdDeiNYrYRFsgSuHzATdF2H4feF7QJmQWfHh') ||
              parsed.apps_script_url.includes('AKfycbyWGqXxMQw63JVAX1LjJ_RXqIQX-RtoXRZxbpnmQtPEKn9UL2jeLG2z8DolAPRPWkpN')
            ) {
              parsed.apps_script_url = INITIAL_FINANCE_SHEET_CONFIG.apps_script_url;
            }
            if (
              !parsed.google_sheet_url ||
              parsed.google_sheet_url.includes('1YtLXElTsedWX3kFPqoE4iJn84ige3-U1ftojhmfcxxM')
            ) {
              parsed.google_sheet_url = INITIAL_FINANCE_SHEET_CONFIG.google_sheet_url;
              parsed.google_sheet_csv_url = INITIAL_FINANCE_SHEET_CONFIG.google_sheet_csv_url;
            }
            const migratedConfig = {
              ...INITIAL_FINANCE_SHEET_CONFIG,
              ...parsed,
              ledger_sheet_name: parsed.ledger_sheet_name || 'Income & Expense',
              ss1_sheet_name: parsed.ss1_sheet_name || 'SS1 (250)',
              ss2_sheet_name: parsed.ss2_sheet_name || 'SS2 (250)',
              debt_sheet_name: parsed.debt_sheet_name || 'Debt',
            };
            localStorage.setItem('chromadiaries_sheet_config', JSON.stringify(migratedConfig));
            return migratedConfig;
          }
        } catch {}
      }
    }
    return INITIAL_FINANCE_SHEET_CONFIG;
  });

  // Debt & Credit State (retrieved from and saved to Google Sheet "Debt" tab)
  const [debtEntries, setDebtEntries] = useState<DebtEntry[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_debt_entries');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) return parsed;
        } catch {}
      }
    }
    return INITIAL_DEBT_ENTRIES;
  });

  // Authors Directory State (managed in System Control Settings & used for autocomplete + Writings Report)
  const [authors, setAuthors] = useState<AuthorProfile[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_authors');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) return parsed;
        } catch {}
      }
    }
    return [];
  });

  // Programme Management States
  const [programmeCategories, setProgrammeCategories] = useState<ProgrammeCategoryConfig[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_programme_categories');
      if (stored) {
        try { return JSON.parse(stored); } catch {}
      }
    }
    return INITIAL_PROGRAMME_CATEGORIES;
  });

  const [programmeStatuses, setProgrammeStatuses] = useState<ProgrammeStatusConfig[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_programme_statuses');
      if (stored) {
        try { return JSON.parse(stored); } catch {}
      }
    }
    return INITIAL_PROGRAMME_STATUSES;
  });

  const [programmes, setProgrammes] = useState<Programme[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_programmes');
      if (stored) {
        try { return JSON.parse(stored); } catch {}
      }
    }
    return INITIAL_PROGRAMMES;
  });

  const [programmeTasks, setProgrammeTasks] = useState<ProgrammeTask[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_programme_tasks');
      if (stored) {
        try { return JSON.parse(stored); } catch {}
      }
    }
    return INITIAL_PROGRAMME_TASKS;
  });

  const [programmeNotes, setProgrammeNotes] = useState<ProgrammeNote[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_programme_notes');
      if (stored) {
        try { return JSON.parse(stored); } catch {}
      }
    }
    return INITIAL_PROGRAMME_NOTES;
  });

  const [programmeGuests, setProgrammeGuests] = useState<ProgrammeGuest[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_programme_guests');
      if (stored) {
        try { return JSON.parse(stored); } catch {}
      }
    }
    return INITIAL_PROGRAMME_GUESTS;
  });

  const [programmeCandidates, setProgrammeCandidates] = useState<ProgrammeCandidate[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_programme_candidates');
      if (stored) {
        try { return JSON.parse(stored); } catch {}
      }
    }
    return INITIAL_PROGRAMME_CANDIDATES;
  });

  const [programmeParticipants, setProgrammeParticipants] = useState<ProgrammeParticipant[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_programme_participants');
      if (stored) {
        try { return JSON.parse(stored); } catch {}
      }
    }
    return INITIAL_PROGRAMME_PARTICIPANTS;
  });

  const [programmeActivities, setProgrammeActivities] = useState<ProgrammeActivity[]>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_programme_activities');
      if (stored) {
        try { return JSON.parse(stored); } catch {}
      }
    }
    return INITIAL_PROGRAMME_ACTIVITIES;
  });

  const [departmentCategories, setDepartmentCategories] = useState<Record<string, string[]>>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('chromadiaries_dept_categories');
      if (stored) {
        try {
          return JSON.parse(stored);
        } catch {}
      }
    }
    return DEFAULT_DEPARTMENT_CATEGORIES;
  });

  const getCategoriesForDepartment = (deptSlugOrId: string): string[] => {
    const slug = deptSlugOrId.startsWith('d1') ? 'editing' :
                 deptSlugOrId.startsWith('d2') ? 'media' :
                 deptSlugOrId.startsWith('d3') ? 'video' :
                 deptSlugOrId.startsWith('d4') ? 'outreach' :
                 deptSlugOrId.toLowerCase();

    return departmentCategories[slug] || DEFAULT_DEPARTMENT_CATEGORIES[slug as DepartmentSlug] || [];
  };

  const addCategoryToDepartment = async (deptSlugOrId: string, category: string): Promise<boolean> => {
    const slug = deptSlugOrId.startsWith('d1') ? 'editing' :
                 deptSlugOrId.startsWith('d2') ? 'media' :
                 deptSlugOrId.startsWith('d3') ? 'video' :
                 deptSlugOrId.startsWith('d4') ? 'outreach' :
                 deptSlugOrId.toLowerCase();

    const cleanCat = category.trim();
    if (!cleanCat) return false;

    setDepartmentCategories((prev) => {
      const current = prev[slug] || DEFAULT_DEPARTMENT_CATEGORIES[slug as DepartmentSlug] || [];
      if (current.includes(cleanCat)) return prev;
      const updated = { ...prev, [slug]: [...current, cleanCat] };
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_dept_categories', JSON.stringify(updated));
      }
      return updated;
    });
    return true;
  };

  const removeCategoryFromDepartment = async (deptSlugOrId: string, category: string): Promise<boolean> => {
    const slug = deptSlugOrId.startsWith('d1') ? 'editing' :
                 deptSlugOrId.startsWith('d2') ? 'media' :
                 deptSlugOrId.startsWith('d3') ? 'video' :
                 deptSlugOrId.startsWith('d4') ? 'outreach' :
                 deptSlugOrId.toLowerCase();

    setDepartmentCategories((prev) => {
      const current = prev[slug] || DEFAULT_DEPARTMENT_CATEGORIES[slug as DepartmentSlug] || [];
      const updated = { ...prev, [slug]: current.filter((c) => c !== category) };
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_dept_categories', JSON.stringify(updated));
      }
      return updated;
    });
    return true;
  };

  const ledgerSyncInFlightRef = useRef<Promise<{ success: boolean; count: number; error?: string }> | null>(null);

  // Fetch live Supabase data in parallel once authenticated (replaces 21 sequential round-trips)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('chromadiaries_ledger_entries');
    }

    if (!user?.id) return;
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    if (!supabase) return;

    let isCancelled = false;

    const loadLive = async () => {
      try {
        // Tier 1: Core workspace data fetched simultaneously in a single parallel batch
        const corePromise = Promise.all([
          supabase.from('departments').select('*'),
          supabase.from('task_statuses').select('*'),
          supabase.from('tasks').select('*'),
          supabase.from('announcements').select('*'),
          supabase.from('meetings').select('*'),
          supabase.from('resources').select('*'),
          supabase.from('role_requests').select('*'),
          supabase.from('weekly_targets').select('*'),
          supabase.from('task_activity_logs').select('*').order('created_at', { ascending: false }),
          supabase.from('workspace_todos').select('*').order('created_at', { ascending: false }),
        ]);

        // Tier 2: Finance & Programme modules launched immediately in parallel alongside Tier 1
        const secondaryPromise = Promise.all([
          supabase.from('student_donations').select('*').order('sheet_name', { ascending: true }).order('serial_no', { ascending: true }),
          supabase.from('money_holdings').select('*'),
          supabase.from('programme_categories').select('*').order('display_order', { ascending: true }),
          supabase.from('programme_statuses').select('*').order('display_order', { ascending: true }),
          supabase.from('programmes').select('*').order('created_at', { ascending: false }),
          supabase.from('programme_tasks').select('*'),
          supabase.from('programme_notes').select('*').order('created_at', { ascending: false }),
          supabase.from('programme_guests').select('*'),
          supabase.from('programme_candidates').select('*'),
          supabase.from('programme_participants').select('*'),
          supabase.from('programme_activities').select('*').order('created_at', { ascending: false }),
          supabase.from('authors').select('*').order('full_name', { ascending: true }),
          supabase.from('bills_vouchers').select('*').order('created_at', { ascending: false }),
        ]);

        const [
          deptRes,
          statusRes,
          taskRes,
          annRes,
          mtgRes,
          resRes,
          reqRes,
          targetRes,
          logsRes,
          todoRes,
        ] = await corePromise;

        if (isCancelled) return;

        // Batch all Tier 1 state updates together so React renders once
        if (!deptRes.error && deptRes.data && deptRes.data.length > 0) {
          const map = new Map<string, Department>();
          INITIAL_DEPARTMENTS.forEach((d) => map.set(d.id, d));
          (deptRes.data as Department[]).forEach((d) => map.set(d.id, d));
          setDepartments(Array.from(map.values()));
        }

        if (!statusRes.error && statusRes.data && statusRes.data.length > 0) {
          setStatuses(statusRes.data as TaskStatus[]);
        }

        if (!taskRes.error && taskRes.data) {
          const sortedTasks = (taskRes.data as Task[]).sort(sortTasksDescending);
          setTasks(sortedTasks);
          if (typeof window !== 'undefined') {
            localStorage.setItem('chromadiaries_tasks', JSON.stringify(sortedTasks));
          }
        }

        if (!annRes.error && annRes.data && annRes.data.length > 0) {
          setAnnouncements(annRes.data as Announcement[]);
        }

        if (!mtgRes.error && mtgRes.data && mtgRes.data.length > 0) {
          setMeetings(mtgRes.data as Meeting[]);
        }

        if (!resRes.error && resRes.data) {
          setResources(resRes.data as ResourceItem[]);
        }

        if (!reqRes.error && reqRes.data) {
          setRoleRequests((prev) => {
            const map = new Map<string, RoleRequest>();
            (reqRes.data as RoleRequest[]).forEach((r) => map.set(r.id, r));
            prev.forEach((r) => {
              if (!map.has(r.id)) map.set(r.id, r);
            });
            const merged = Array.from(map.values()).sort(
              (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
            );
            if (typeof window !== 'undefined') {
              localStorage.setItem('chromadiaries_role_requests', JSON.stringify(merged));
            }
            return merged;
          });
        }

        if (!targetRes.error && targetRes.data && targetRes.data.length > 0) {
          const tMap: Record<string, number> = {};
          targetRes.data.forEach((t: any) => {
            tMap[t.department_id] = t.target_per_member;
          });
          setWeeklyTargets((prev) => ({ ...prev, ...tMap }));
        }

        if (!logsRes.error && logsRes.data) {
          const remoteLogs = (logsRes.data as TaskActivityLog[]).sort(
            (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
          setActivityLogs(remoteLogs);
          if (typeof window !== 'undefined') {
            localStorage.setItem('chromadiaries_activity_logs', JSON.stringify(remoteLogs));
          }
        }

        if (!todoRes.error && todoRes.data && todoRes.data.length > 0) {
          setTodos(todoRes.data as WorkspaceTodo[]);
        }

        // Now resolve Tier 2 (already fetched in parallel!)
        const [
          donRes,
          holdRes,
          pcatRes,
          pstatRes,
          prgRes,
          ptskRes,
          pnoteRes,
          pguestRes,
          pcandRes,
          ppartRes,
          pactRes,
          authorsRes,
          billsRes,
        ] = await secondaryPromise;

        if (isCancelled) return;

        // Batch all Tier 2 state updates together
        if (!donRes.error && donRes.data && donRes.data.length > 0) {
          setStudentDonations(donRes.data as StudentDonation[]);
        }

        if (!holdRes.error && holdRes.data && holdRes.data.length > 0) {
          setMoneyHoldings(holdRes.data as MoneyHolding[]);
        }

        if (!pcatRes.error && pcatRes.data && pcatRes.data.length > 0) {
          setProgrammeCategories(pcatRes.data.map((c: any) => ({
            id: c.id,
            name: c.name,
            color: c.color,
            is_active: c.is_active,
            order: c.display_order ?? c.order ?? 1,
          })));
        }

        if (!pstatRes.error && pstatRes.data && pstatRes.data.length > 0) {
          setProgrammeStatuses(pstatRes.data.map((s: any) => ({
            id: s.id,
            name: s.name,
            color: s.color,
            counts_as_progress: s.counts_as_progress,
            counts_as_completed: s.counts_as_completed,
            is_active: s.is_active,
            order: s.display_order ?? s.order ?? 1,
          })));
        }

        if (!prgRes.error && prgRes.data && prgRes.data.length > 0) {
          setProgrammes(prgRes.data as Programme[]);
        }

        if (!ptskRes.error && ptskRes.data && ptskRes.data.length > 0) {
          setProgrammeTasks(ptskRes.data as ProgrammeTask[]);
        }

        if (!pnoteRes.error && pnoteRes.data && pnoteRes.data.length > 0) {
          setProgrammeNotes(pnoteRes.data as ProgrammeNote[]);
        }

        if (!pguestRes.error && pguestRes.data && pguestRes.data.length > 0) {
          setProgrammeGuests(pguestRes.data as ProgrammeGuest[]);
        }

        if (!pcandRes.error && pcandRes.data && pcandRes.data.length > 0) {
          setProgrammeCandidates(pcandRes.data as ProgrammeCandidate[]);
        }

        if (!ppartRes.error && ppartRes.data && ppartRes.data.length > 0) {
          setProgrammeParticipants(ppartRes.data as ProgrammeParticipant[]);
        }

        if (!pactRes.error && pactRes.data && pactRes.data.length > 0) {
          setProgrammeActivities(pactRes.data as ProgrammeActivity[]);
        }

        if (!authorsRes.error && authorsRes.data && authorsRes.data.length > 0) {
          const remoteAuthors = authorsRes.data as AuthorProfile[];
          setAuthors(remoteAuthors);
          if (typeof window !== 'undefined') {
            localStorage.setItem('chromadiaries_authors', JSON.stringify(remoteAuthors));
          }
        }

        if (!billsRes.error && billsRes.data && billsRes.data.length > 0) {
          const remoteBills = billsRes.data as BillVoucherRecord[];
          setBillsVouchers(remoteBills);
          if (typeof window !== 'undefined') {
            localStorage.setItem('chromadiaries_bills_vouchers', JSON.stringify(remoteBills));
          }
        }
      } catch (err) {
        // Fall back gracefully to initialized state
        console.warn('Supabase fetch notice: using local state fallback.', err);
      }
    };

    loadLive();

    // Supabase Realtime subscription for instant updates across devices/tabs
    let roleReqChannel: any = null;
    let tasksChannel: any = null;
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        roleReqChannel = supabase
          .channel('public:role_requests')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'role_requests' },
            (payload) => {
              if (payload.eventType === 'INSERT') {
                const newReq = payload.new as RoleRequest;
                setRoleRequests((prev) => {
                  if (prev.some((r) => r.id === newReq.id)) return prev;
                  const updated = [newReq, ...prev];
                  if (typeof window !== 'undefined') {
                    localStorage.setItem('chromadiaries_role_requests', JSON.stringify(updated));
                  }
                  return updated;
                });
              } else if (payload.eventType === 'UPDATE') {
                const updatedReq = payload.new as RoleRequest;
                setRoleRequests((prev) => {
                  const updated = prev.map((r) => (r.id === updatedReq.id ? { ...r, ...updatedReq } : r));
                  if (typeof window !== 'undefined') {
                    localStorage.setItem('chromadiaries_role_requests', JSON.stringify(updated));
                  }
                  return updated;
                });
              } else if (payload.eventType === 'DELETE') {
                const oldId = (payload.old as any)?.id;
                if (oldId) {
                  setRoleRequests((prev) => {
                    const updated = prev.filter((r) => r.id !== oldId);
                    if (typeof window !== 'undefined') {
                      localStorage.setItem('chromadiaries_role_requests', JSON.stringify(updated));
                    }
                    return updated;
                  });
                }
              }
            }
          )
          .subscribe();

        tasksChannel = supabase
          .channel('public:tasks')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'tasks' },
            (payload) => {
              if (payload.eventType === 'INSERT') {
                const incoming = payload.new as Task;
                setTasks((prev) => {
                  if (prev.some((t) => t.id === incoming.id)) return prev;
                  const updated = [incoming, ...prev].sort(sortTasksDescending);
                  if (typeof window !== 'undefined') {
                    localStorage.setItem('chromadiaries_tasks', JSON.stringify(updated));
                  }
                  return updated;
                });
              } else if (payload.eventType === 'UPDATE') {
                const incoming = payload.new as Task;
                setTasks((prev) => {
                  const updated = prev
                    .map((t) => (t.id === incoming.id ? { ...t, ...incoming } : t))
                    .sort(sortTasksDescending);
                  if (typeof window !== 'undefined') {
                    localStorage.setItem('chromadiaries_tasks', JSON.stringify(updated));
                  }
                  return updated;
                });
              } else if (payload.eventType === 'DELETE') {
                const oldId = (payload.old as any)?.id;
                if (oldId) {
                  setTasks((prev) => {
                    const updated = prev.filter((t) => t.id !== oldId);
                    if (typeof window !== 'undefined') {
                      localStorage.setItem('chromadiaries_tasks', JSON.stringify(updated));
                    }
                    return updated;
                  });
                }
              }
            }
          )
          .subscribe();
      }
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'chromadiaries_role_requests' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setRoleRequests(parsed);
          }
        } catch {}
      }
      if (e.key === 'chromadiaries_tasks' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setTasks(parsed);
          }
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      isCancelled = true;
      window.removeEventListener('storage', handleStorage);
      if (isSupabaseConfigured()) {
        const supabase = createClient();
        if (supabase) {
          if (roleReqChannel) supabase.removeChannel(roleReqChannel);
          if (tasksChannel) supabase.removeChannel(tasksChannel);
        }
      }
    };
  }, [user?.id]);

  const getDepartmentBySlug = (slug: string) => departments.find((d) => d.slug === slug);

  const getStatusesForDepartment = (departmentId: string) =>
    statuses
      .filter((s) => s.department_id === departmentId && s.is_active)
      .sort((a, b) => a.display_order - b.display_order);

  const getTasksForDepartment = (departmentId: string) =>
    tasks.filter((t) => t.department_id === departmentId).sort(sortTasksDescending);

  const getDeptPrefix = (slug?: string) => {
    switch (slug) {
      case 'editing': return 'CD-W';
      case 'media': return 'CD-M';
      case 'video': return 'CD-V';
      case 'outreach': return 'CD-O';
      case 'programe': return 'CD-P';
      case 'finance': return 'CD-F';
      default: return 'CD-W';
    }
  };

  const createTask = async (data: Partial<Task> & { department_id: string; title: string }): Promise<Task> => {
    const dept = departments.find((d) => d.id === data.department_id);
    const prefix = getDeptPrefix(dept?.slug);

    // Compute lowest unused sequence number across ALL tasks in this department (including archived)
    const computeNextAutoId = (sourceTasks: Array<{ auto_id?: string | null; department_id?: string }>) => {
      const existingSeqs = new Set<number>(
        sourceTasks
          .filter((t) => (!t.department_id || t.department_id === data.department_id) && t.auto_id)
          .map((t) => {
            const match = t.auto_id?.match(/-(\d+)$/);
            return match ? parseInt(match[1], 10) : 0;
          })
          .filter((n) => n > 0)
      );
      let nextSeq = 1;
      while (existingSeqs.has(nextSeq)) {
        nextSeq++;
      }
      return `${prefix}-${String(nextSeq).padStart(3, '0')}`;
    };

    let auto_id = computeNextAutoId(tasks);

    // Get default initial status if not supplied (must be valid UUID for Supabase)
    const deptStatuses = getStatusesForDepartment(data.department_id);
    let resolvedStatusId = toValidUUIDOrNull(data.status_id) || toValidUUIDOrNull(deptStatuses[0]?.id) || '';

    const cleanAuthorName = (data.author_name || '').trim();
    const matchedAuthor = cleanAuthorName
      ? authors.find((a) => a.full_name.trim().toLowerCase() === cleanAuthorName.toLowerCase())
      : undefined;
    const autoProfileLink = (data.profile_link || '').trim() || matchedAuthor?.profile_link || '';

    const nowIso = new Date().toISOString();
    let newTask: Task = {
      id: generateUUID(),
      auto_id,
      department_id: data.department_id,
      title: data.title.trim(),
      description: data.description || '',
      status_id: resolvedStatusId,
      category: data.category || 'General',
      assigned_to: toValidUUIDOrNull(data.assigned_to),
      deadline: data.deadline || null,
      author_name: cleanAuthorName,
      profile_link: autoProfileLink,
      custom_fields: data.custom_fields || {},
      is_archived: false,
      created_by: toValidUUIDOrNull(user?.id),
      created_at: nowIso,
      updated_at: nowIso,
    };

    // Sync to Supabase if live (AWAIT insertion & recover from FK / unique auto_id / status_id issues)
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        // Ensure we have a valid live status_id UUID from DB if missing
        if (!newTask.status_id) {
          const { data: liveStatuses } = await supabase
            .from('task_statuses')
            .select('id')
            .eq('department_id', data.department_id)
            .eq('is_active', true)
            .order('display_order', { ascending: true })
            .limit(1);
          if (liveStatuses && liveStatuses.length > 0) {
            newTask.status_id = liveStatuses[0].id;
          }
        }

        // Fetch latest auto_ids from DB for this department to avoid collisions with other users/sessions
        const { data: existingDbTasks } = await supabase
          .from('tasks')
          .select('auto_id, department_id')
          .eq('department_id', data.department_id);
        if (existingDbTasks && existingDbTasks.length > 0) {
          newTask.auto_id = computeNextAutoId(existingDbTasks);
        }

        const buildPayload = (t: Task) => {
          const { department: _d, status: _s, assignee: _a, is_paused: _p, ...dbPayload } = t;
          return dbPayload;
        };

        let inserted = false;
        let lastError: any = null;

        for (let attempt = 0; attempt < 5; attempt++) {
          const { data: insertedRow, error } = await supabase
            .from('tasks')
            .insert([buildPayload(newTask)])
            .select()
            .single();

          if (!error) {
            if (insertedRow) {
              newTask = insertedRow as Task;
            }
            inserted = true;
            break;
          }

          lastError = error;
          const errMsg = `${error.message || ''} ${error.details || ''}`.toLowerCase();
          console.warn(`Supabase task insert attempt ${attempt + 1} error:`, error);

          // Recover from duplicate auto_id (23505)
          if (error.code === '23505' || errMsg.includes('auto_id')) {
            const { data: latestDbTasks } = await supabase
              .from('tasks')
              .select('auto_id, department_id')
              .eq('department_id', data.department_id);
            const fallbackSeq = Math.floor(Date.now() % 10000);
            newTask = {
              ...newTask,
              auto_id: latestDbTasks
                ? computeNextAutoId([...latestDbTasks, { auto_id: newTask.auto_id, department_id: data.department_id }])
                : `${prefix}-${String(fallbackSeq).padStart(3, '0')}`,
            };
            continue;
          }

          // Recover from missing profile foreign key on created_by or assigned_to (23503)
          if (error.code === '23503') {
            if (errMsg.includes('created_by') && newTask.created_by) {
              newTask = { ...newTask, created_by: null };
              continue;
            }
            if (errMsg.includes('assigned_to') && newTask.assigned_to) {
              newTask = { ...newTask, assigned_to: null };
              continue;
            }
            if (errMsg.includes('status_id')) {
              const { data: liveStatuses } = await supabase
                .from('task_statuses')
                .select('id')
                .eq('department_id', data.department_id)
                .order('display_order', { ascending: true })
                .limit(1);
              if (liveStatuses && liveStatuses.length > 0 && liveStatuses[0].id !== newTask.status_id) {
                newTask = { ...newTask, status_id: liveStatuses[0].id };
                continue;
              }
            }
          }

          // Recover from invalid UUID syntax on status_id (22P02)
          if (error.code === '22P02') {
            const { data: liveStatuses } = await supabase
              .from('task_statuses')
              .select('id')
              .eq('department_id', data.department_id)
              .order('display_order', { ascending: true })
              .limit(1);
            if (liveStatuses && liveStatuses.length > 0 && liveStatuses[0].id !== newTask.status_id) {
              newTask = { ...newTask, status_id: liveStatuses[0].id };
              continue;
            }
          }

          break;
        }

        if (!inserted) {
          console.error('Supabase task insert failed permanently:', lastError);
          throw new Error(lastError?.message || 'Failed to save task to database. Please try again.');
        }

        // Insert activity log AFTER task row is committed
        const log: TaskActivityLog = {
          id: generateUUID(),
          task_id: newTask.id,
          action: 'created',
          new_status_id: newTask.status_id,
          changed_by: newTask.created_by || null,
          remarks: 'Task created',
          created_at: new Date().toISOString(),
        };
        appendActivityLogs([log]);

        const { error: logErr } = await supabase.from('task_activity_logs').insert([log]);
        if (logErr && logErr.code === '23503') {
          await supabase.from('task_activity_logs').insert([{ ...log, changed_by: null }]);
        }
      }
    } else {
      const log: TaskActivityLog = {
        id: generateUUID(),
        task_id: newTask.id,
        action: 'created',
        new_status_id: newTask.status_id,
        changed_by: user?.id || null,
        remarks: 'Task created',
        created_at: new Date().toISOString(),
      };
      appendActivityLogs([log]);
    }

    setTasks((prev) => {
      const exists = prev.some((t) => t.id === newTask.id);
      const updated = exists
        ? prev.map((t) => (t.id === newTask.id ? newTask : t)).sort(sortTasksDescending)
        : [newTask, ...prev].sort(sortTasksDescending);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_tasks', JSON.stringify(updated));
      }
      return updated;
    });

    return newTask;
  };

  const bulkCreateTasks = async (
    tasksData: Array<Partial<Task> & { department_id: string; title: string }>
  ): Promise<Task[]> => {
    if (tasksData.length === 0) return [];

    const now = new Date().toISOString();
    const deptExistingSeqs: Record<string, Set<number>> = {};
    const createdTasks: Task[] = [];
    const createdLogs: TaskActivityLog[] = [];

    const supabase = isSupabaseConfigured() ? createClient() : null;

    // Pre-fetch existing auto_ids per department from Supabase to guarantee zero collisions
    const uniqueDeptIds = Array.from(new Set(tasksData.map((d) => d.department_id)));
    if (supabase) {
      for (const deptId of uniqueDeptIds) {
        const { data: existingDbTasks } = await supabase
          .from('tasks')
          .select('auto_id')
          .eq('department_id', deptId);
        const combined = [
          ...tasks.filter((t) => t.department_id === deptId).map((t) => t.auto_id),
          ...(existingDbTasks || []).map((t: any) => t.auto_id),
        ];
        deptExistingSeqs[deptId] = new Set<number>(
          combined
            .filter(Boolean)
            .map((aid) => {
              const match = String(aid).match(/-(\d+)$/);
              return match ? parseInt(match[1], 10) : 0;
            })
            .filter((n) => n > 0)
        );
      }
    }

    for (const data of tasksData) {
      const deptId = data.department_id;
      if (!deptExistingSeqs[deptId]) {
        deptExistingSeqs[deptId] = new Set<number>(
          tasks
            .filter((t) => t.department_id === deptId && t.auto_id)
            .map((t) => {
              const match = t.auto_id?.match(/-(\d+)$/);
              return match ? parseInt(match[1], 10) : 0;
            })
            .filter((n) => n > 0)
        );
      }

      let nextSeq = 1;
      while (deptExistingSeqs[deptId].has(nextSeq)) {
        nextSeq++;
      }
      deptExistingSeqs[deptId].add(nextSeq);

      const dept = departments.find((d) => d.id === deptId);
      const prefix = getDeptPrefix(dept?.slug);
      const auto_id = `${prefix}-${String(nextSeq).padStart(3, '0')}`;

      const deptStatuses = getStatusesForDepartment(deptId);
      const initialStatus = toValidUUIDOrNull(deptStatuses[0]?.id) || '';

      const trimmedAuthorName = data.author_name?.trim() || '';
      const matchedControlAuthor = trimmedAuthorName
        ? authors.find(
            (a) =>
              a.is_active &&
              a.full_name.trim().toLowerCase() === trimmedAuthorName.toLowerCase()
          )
        : undefined;
      const resolvedProfileLink =
        data.profile_link?.trim() || matchedControlAuthor?.profile_link?.trim() || '';

      const newTask: Task = {
        id: generateUUID(),
        auto_id,
        department_id: deptId,
        title: data.title.trim(),
        description: data.description?.trim() || '',
        status_id: toValidUUIDOrNull(data.status_id) || initialStatus,
        category: data.category?.trim() || 'General',
        assigned_to: toValidUUIDOrNull(data.assigned_to),
        deadline: data.deadline || null,
        author_name: trimmedAuthorName,
        profile_link: resolvedProfileLink,
        custom_fields: data.custom_fields || {},
        is_archived: false,
        created_by: toValidUUIDOrNull(user?.id),
        created_at: now,
        updated_at: now,
      };

      createdTasks.push(newTask);

      createdLogs.push({
        id: generateUUID(),
        task_id: newTask.id,
        action: 'created',
        new_status_id: newTask.status_id,
        changed_by: toValidUUIDOrNull(user?.id),
        remarks: 'Bulk imported from Excel file',
        created_at: now,
      });
    }

    // Sync to Supabase if live (await & recover from created_by FK error if needed)
    if (supabase) {
      let payloads = createdTasks.map(({ department: _d, status: _s, assignee: _a, is_paused: _p, ...dbPayload }) => dbPayload);
      let { error } = await supabase.from('tasks').insert(payloads);
      if (error && error.code === '23503') {
        const errMsg = `${error.message || ''} ${error.details || ''}`.toLowerCase();
        if (errMsg.includes('created_by')) {
          payloads = payloads.map((p) => ({ ...p, created_by: null }));
          const retry = await supabase.from('tasks').insert(payloads);
          error = retry.error;
        }
        if (error && error.code === '23503' && `${error.message || ''} ${error.details || ''}`.toLowerCase().includes('assigned_to')) {
          payloads = payloads.map((p) => ({ ...p, assigned_to: null }));
          const retry = await supabase.from('tasks').insert(payloads);
          error = retry.error;
        }
      }
      if (error) {
        console.error('Supabase bulk task insert error:', error);
      } else {
        const { error: logErr } = await supabase.from('task_activity_logs').insert(createdLogs);
        if (logErr && logErr.code === '23503') {
          await supabase.from('task_activity_logs').insert(createdLogs.map((l) => ({ ...l, changed_by: null })));
        }
      }
    }

    setTasks((prev) => {
      const updated = [...createdTasks, ...prev].sort(sortTasksDescending);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_tasks', JSON.stringify(updated));
      }
      return updated;
    });
    appendActivityLogs(createdLogs);

    return createdTasks;
  };

  const updateTaskStatus = async (taskId: string, newStatusId: string, remarks?: string): Promise<boolean> => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return false;

    const previousStatusId = task.status_id;
    if (previousStatusId === newStatusId) return true;

    const dept = departments.find((d) => d.id === task.department_id);
    const deptSlug = (dept?.slug || 'editing') as DepartmentSlug;

    // Enforce sequential forward progression (+1 step only) and free jump back to ANY previous status,
    // while allowing Rejected to be clicked anytime without stage hierarchy restriction
    const orderedDeptStatuses = getOrderedDepartmentStatuses(statuses, task.department_id);
    const statusIndexMap = new Map<string, number>(orderedDeptStatuses.map((s, idx) => [s.id, idx]));
    const fromIdx = statusIndexMap.get(previousStatusId) ?? -1;
    const toIdx = statusIndexMap.get(newStatusId) ?? -1;

    const targetStatus = statuses.find((s) => s.id === newStatusId);
    const isTargetRejected =
      targetStatus?.slug === 'rejected' || targetStatus?.status_type === 'rejected';

    if (!isTargetRejected && fromIdx !== -1 && toIdx !== -1 && toIdx > fromIdx + 1) {
      return false;
    }

    const isBackward = fromIdx !== -1 && toIdx !== -1 && toIdx < fromIdx;

    const tempUpdatedTask: Task = { ...task, status_id: newStatusId };
    const { isFinished } = isTaskQualifyingFinished(tempUpdatedTask, statuses, deptSlug);

    const now = new Date().toISOString();
    const nextCompletedAt = isFinished ? now : null;
    const nextRejectionReason: string | undefined = isTargetRejected ? (remarks || task.rejection_reason || undefined) : undefined;

    setTasks((prev) => {
      const updated = prev.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            status_id: newStatusId,
            updated_at: now,
            completed_at: nextCompletedAt,
            rejection_reason: nextRejectionReason,
          };
        }
        return t;
      });
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_tasks', JSON.stringify(updated));
      }
      return updated;
    });

    // Clean up rolled-back / stale forward logs so returning to an earlier status removes completed/forward data automatically
    // and only the last valid transition data for each stage is retained.
    const statusIdsToPrune =
      toIdx !== -1
        ? orderedDeptStatuses
            .slice(isBackward ? toIdx + 1 : toIdx)
            .map((s) => s.id)
        : [];
    const pruneSet = new Set(statusIdsToPrune);

    const log: TaskActivityLog | null = !isBackward
      ? {
          id: generateUUID(),
          task_id: taskId,
          action: 'status_changed',
          previous_status_id: previousStatusId,
          new_status_id: newStatusId,
          changed_by: toValidUUIDOrNull(user?.id),
          remarks: remarks || '',
          created_at: now,
        }
      : null;

    const removedLogIds: string[] = [];
    setActivityLogs((prev) => {
      const cleaned = prev.filter((l) => {
        if (l.task_id !== taskId || l.action !== 'status_changed') return true;
        const newInPrune = Boolean(l.new_status_id && pruneSet.has(l.new_status_id));
        const prevInPrune = isBackward && Boolean(l.previous_status_id && pruneSet.has(l.previous_status_id));
        if (newInPrune || prevInPrune) {
          removedLogIds.push(l.id);
          return false;
        }
        return true;
      });
      const updated = log ? [log, ...cleaned] : cleaned;
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_activity_logs', JSON.stringify(updated));
      }
      return updated;
    });

    // Try sync to Supabase if live
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { error } = await supabase
          .from('tasks')
          .update({
            status_id: newStatusId,
            updated_at: now,
            completed_at: nextCompletedAt,
            rejection_reason: nextRejectionReason ?? null,
          })
          .eq('id', taskId);
        if (error) console.error('Supabase updateTaskStatus error:', error);

        // Remove pruned/rolled-back status logs in Supabase so mistaken/returned transitions never persist
        if (removedLogIds.length > 0) {
          await supabase
            .from('task_activity_logs')
            .delete()
            .eq('task_id', taskId)
            .in('id', removedLogIds);
        }
        if (statusIdsToPrune.length > 0) {
          await supabase
            .from('task_activity_logs')
            .delete()
            .eq('task_id', taskId)
            .eq('action', 'status_changed')
            .in('new_status_id', statusIdsToPrune);
          if (isBackward) {
            await supabase
              .from('task_activity_logs')
              .delete()
              .eq('task_id', taskId)
              .eq('action', 'status_changed')
              .in('previous_status_id', statusIdsToPrune);
          }
        }

        if (log) {
          const { error: logErr } = await supabase.from('task_activity_logs').insert([log]);
          if (logErr && logErr.code === '23503') {
            await supabase.from('task_activity_logs').insert([{ ...log, changed_by: null }]);
          }
        }
      }
    }

    return true;
  };

  const updateTask = async (taskId: string, updates: Partial<Task>): Promise<boolean> => {
    const nowIso = new Date().toISOString();
    const existingTask = tasks.find((t) => t.id === taskId);
    const statusChanged =
      Boolean(existingTask) &&
      Boolean(updates.status_id) &&
      updates.status_id !== existingTask?.status_id;

    // Delegate any status change through updateTaskStatus to enforce step rules and rollback log cleanup
    if (statusChanged && updates.status_id) {
      const ok = await updateTaskStatus(taskId, updates.status_id, updates.rejection_reason || undefined);
      if (!ok) return false;
      const { status_id: _sid, completed_at: _cat, rejection_reason: _rr, ...restUpdates } = updates;
      if (Object.keys(restUpdates).length === 0) return true;
      updates = restUpdates;
    }

    const finalUpdates: Partial<Task> = updates;

    setTasks((prev) => {
      const updated = prev.map((t) => (t.id === taskId ? { ...t, ...finalUpdates, updated_at: nowIso } : t));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_tasks', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { department: _d, status: _s, assignee: _a, is_paused: _p, ...rawUpdates } = finalUpdates;
        const dbUpdates: Record<string, any> = { ...rawUpdates, updated_at: nowIso };
        if ('assigned_to' in dbUpdates) {
          dbUpdates.assigned_to = toValidUUIDOrNull(dbUpdates.assigned_to);
        }
        const { error } = await supabase.from('tasks').update(dbUpdates).eq('id', taskId);
        if (error) {
          if (error.code === '23503' && 'assigned_to' in dbUpdates) {
            await supabase.from('tasks').update({ ...dbUpdates, assigned_to: null }).eq('id', taskId);
          } else {
            console.error('Supabase updateTask error:', error);
          }
        }
      }
    }
    return true;
  };

  const archiveTask = async (taskId: string): Promise<boolean> => {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, is_archived: true, updated_at: new Date().toISOString() } : t))
    );
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('tasks').update({ is_archived: true }).eq('id', taskId).then();
      }
    }
    return true;
  };

  const deleteTask = async (taskId: string): Promise<boolean> => {
    // Remove from tasks state immediately so the auto_id number is freed up for next task
    setTasks((prev) => {
      const updated = prev.filter((t) => t.id !== taskId);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_tasks', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('task_activity_logs').delete().eq('task_id', taskId).then(() => {
          supabase.from('tasks').delete().eq('id', taskId).then(({ error }) => {
            if (error) {
              console.warn('Could not hard delete task in Supabase, falling back to archiving:', error);
              supabase.from('tasks').update({ is_archived: true }).eq('id', taskId).then();
            }
          });
        });
      }
    }
    return true;
  };

  const toggleTaskPause = async (taskId: string): Promise<boolean> => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return false;
    const isPaused = Boolean(task.is_paused || task.custom_fields?.is_paused);
    return updateTask(taskId, {
      is_paused: !isPaused,
      custom_fields: { ...task.custom_fields, is_paused: !isPaused },
    });
  };

  const toggleTaskTodo = async (taskId: string, todoId: string): Promise<boolean> => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const currentTodos = t.custom_fields?.program_todos || [];
        const updatedTodos = currentTodos.map((pt: any) =>
          pt.id === todoId ? { ...pt, done: !pt.done } : pt
        );
        return {
          ...t,
          custom_fields: {
            ...t.custom_fields,
            program_todos: updatedTodos,
          },
          updated_at: new Date().toISOString(),
        };
      })
    );
    return true;
  };

  const addTaskTodo = async (taskId: string, text: string): Promise<boolean> => {
    const cleanText = text.trim();
    if (!cleanText) return false;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const currentTodos = t.custom_fields?.program_todos || [];
        const newTodo = {
          id: `pt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          text: cleanText,
          done: false,
        };
        return {
          ...t,
          custom_fields: {
            ...t.custom_fields,
            program_todos: [...currentTodos, newTodo],
          },
          updated_at: new Date().toISOString(),
        };
      })
    );
    return true;
  };

  // Section 7.3: Dynamic status addition updates entire system automatically
  const addStatus = async (
    statusData: Omit<TaskStatus, 'id' | 'created_at' | 'updated_at'>
  ): Promise<TaskStatus> => {
    const newStatus: TaskStatus = {
      ...statusData,
      id: generateUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setStatuses((prev) => [...prev, newStatus]);

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('task_statuses').insert([newStatus]).then(({ error }) => {
          if (error) console.error('Supabase addStatus error:', error);
        });
      }
    }
    return newStatus;
  };

  const updateStatus = async (statusId: string, updates: Partial<TaskStatus>): Promise<boolean> => {
    setStatuses((prev) =>
      prev.map((s) => (s.id === statusId ? { ...s, ...updates, updated_at: new Date().toISOString() } : s))
    );
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('task_statuses').update(updates).eq('id', statusId).then(({ error }) => {
          if (error) console.error('Supabase updateStatus error:', error);
        });
      }
    }
    return true;
  };

  const deactivateStatus = async (statusId: string): Promise<boolean> => {
    // Preserve existing task records while deactivating from dropdown
    setStatuses((prev) =>
      prev.map((s) => (s.id === statusId ? { ...s, is_active: false, updated_at: new Date().toISOString() } : s))
    );
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('task_statuses').update({ is_active: false }).eq('id', statusId).then(({ error }) => {
          if (error) console.error('Supabase deactivateStatus error:', error);
        });
      }
    }
    return true;
  };

  const updateWeeklyTarget = async (departmentId: string, newTarget: number): Promise<boolean> => {
    setWeeklyTargets((prev) => ({ ...prev, [departmentId]: newTarget }));
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('weekly_targets').upsert([{ department_id: departmentId, target_per_member: newTarget }]).then(({ error }) => {
          if (error) console.error('Supabase updateWeeklyTarget error:', error);
        });
      }
    }
    return true;
  };

  const createRoleRequest = async (
    data: Omit<RoleRequest, 'id' | 'status' | 'created_at'>
  ): Promise<RoleRequest> => {
    const generatedId = generateUUID();
    const targetDeptId = toValidUUIDOrNull(data.requested_department_id, departments);
    const currDeptId = toValidUUIDOrNull(data.current_department_id, departments);
    const validUserId = toValidUUIDOrNull(data.user_id);

    const req: RoleRequest = {
      ...data,
      id: generatedId,
      user_id: validUserId || undefined,
      requested_department_id: targetDeptId,
      current_department_id: currDeptId,
      status: 'submitted',
      created_at: new Date().toISOString(),
    };

    setRoleRequests((prev) => {
      const updated = [req, ...prev.filter((r) => r.id !== generatedId)];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_role_requests', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        try {
          const dbPayload = {
            id: generatedId,
            user_id: validUserId,
            applicant_name: data.applicant_name?.trim() || null,
            applicant_email: data.applicant_email?.trim() || null,
            requested_password: data.requested_password?.trim() || null,
            current_role: data.current_role || 'visitor',
            requested_role: data.requested_role,
            current_department_id: currDeptId,
            requested_department_id: targetDeptId,
            reason: data.reason.trim(),
            status: 'submitted',
            created_at: req.created_at,
          };
          const { error } = await supabase.from('role_requests').insert([dbPayload]);
          if (error) {
            console.error('Supabase role_request insert error:', error);
          }
        } catch (err) {
          console.error('Supabase role_request insert exception:', err);
        }
      }
    }

    const reqDept = departments.find((d) => d.id === targetDeptId);
    const applicant = data.applicant_name?.trim() || user?.full_name || 'Applicant';
    recordAuditLog({
      category: 'role_request',
      action: 'Role Request Submitted',
      actor_name: applicant,
      actor_role: data.current_role || 'visitor',
      target_name: `${applicant} (${data.requested_role})`,
      department_name: reqDept?.name || 'General / Organization',
      details: `${applicant} requested elevation to ${data.requested_role}${reqDept ? ` in ${reqDept.name}` : ''}. Reason: ${data.reason.trim()}`,
      status: 'submitted',
    });

    return req;
  };

  const reviewRoleRequest = async (
    requestId: string,
    decision: 'approved' | 'rejected',
    remarks?: string
  ): Promise<boolean> => {
    const decDate = new Date().toISOString();
    const reviewerId = toValidUUIDOrNull(user?.id);

    setRoleRequests((prev) => {
      const updated = prev.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: decision,
              reviewed_by: reviewerId || null,
              reviewer_remarks: remarks || '',
              decision_date: decDate,
            }
          : r
      );
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_role_requests', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        try {
          const { error } = await supabase
            .from('role_requests')
            .update({
              status: decision,
              reviewed_by: reviewerId,
              reviewer_remarks: remarks || '',
              decision_date: decDate,
            })
            .eq('id', requestId);
          if (error) console.error('Supabase reviewRoleRequest error:', error);
        } catch (err) {
          console.error('Supabase reviewRoleRequest exception:', err);
        }
      }
    }

    const reqItem = roleRequests.find((r) => r.id === requestId);
    const reqDept = departments.find((d) => d.id === reqItem?.requested_department_id);
    const applicantName = reqItem?.applicant_name || 'Applicant';
    recordAuditLog({
      category: 'role_request',
      action: decision === 'approved' ? 'Role Request Approved' : 'Role Request Rejected',
      actor_name: user?.full_name || 'Owner',
      actor_role: role || 'owner',
      target_name: applicantName,
      department_name: reqDept?.name || 'General / Organization',
      details: `${decision === 'approved' ? 'Approved' : 'Rejected'} role request for ${applicantName} (${reqItem?.requested_role || 'member'}). ${remarks ? `Remarks: ${remarks}` : ''}`.trim(),
      status: decision,
    });

    return true;
  };

  const deleteRoleRequest = async (
    requestId: string,
    permanent: boolean = false
  ): Promise<boolean> => {
    if (permanent) {
      setRoleRequests((prev) => {
        const updated = prev.filter((r) => r.id !== requestId);
        if (typeof window !== 'undefined') {
          localStorage.setItem('chromadiaries_role_requests', JSON.stringify(updated));
        }
        return updated;
      });
      if (isSupabaseConfigured()) {
        const supabase = createClient();
        if (supabase) {
          try {
            const { error } = await supabase.from('role_requests').delete().eq('id', requestId);
            if (error) console.error('Supabase deleteRoleRequest (permanent) error:', error);
          } catch (err) {
            console.error('Supabase deleteRoleRequest exception:', err);
          }
        }
      }
    } else {
      setRoleRequests((prev) => {
        const updated = prev.map((r) => (r.id === requestId ? { ...r, is_deleted: true } : r));
        if (typeof window !== 'undefined') {
          localStorage.setItem('chromadiaries_role_requests', JSON.stringify(updated));
        }
        return updated;
      });
      if (isSupabaseConfigured()) {
        const supabase = createClient();
        if (supabase) {
          try {
            const { error } = await supabase
              .from('role_requests')
              .update({ is_deleted: true })
              .eq('id', requestId);
            if (error) console.error('Supabase deleteRoleRequest (soft) error:', error);
          } catch (err) {
            console.error('Supabase deleteRoleRequest exception:', err);
          }
        }
      }
    }

    const reqItem = roleRequests.find((r) => r.id === requestId);
    const applicantName = reqItem?.applicant_name || 'Applicant';
    recordAuditLog({
      category: 'deletion',
      action: permanent ? 'Role Request Permanently Removed' : 'Role Request Moved to Trash',
      actor_name: user?.full_name || 'Admin',
      actor_role: role || 'admin',
      target_name: applicantName,
      department_name: 'Authorizations',
      details: `${permanent ? 'Permanently deleted' : 'Moved to trash'} role request for ${applicantName}.`,
      status: 'deleted',
    });

    return true;
  };

  const restoreRoleRequest = async (requestId: string): Promise<boolean> => {
    setRoleRequests((prev) => {
      const updated = prev.map((r) =>
        r.id === requestId
          ? {
              ...r,
              is_deleted: false,
              status: 'submitted' as const,
              reviewed_by: null,
              reviewer_remarks: null,
              decision_date: null,
            }
          : r
      );
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_role_requests', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        try {
          const { error } = await supabase
            .from('role_requests')
            .update({
              is_deleted: false,
              status: 'submitted',
              reviewed_by: null,
              reviewer_remarks: null,
              decision_date: null,
            })
            .eq('id', requestId);
          if (error) console.error('Supabase restoreRoleRequest error:', error);
        } catch (err) {
          console.error('Supabase restoreRoleRequest exception:', err);
        }
      }
    }

    const reqItem = roleRequests.find((r) => r.id === requestId);
    const applicantName = reqItem?.applicant_name || 'Applicant';
    recordAuditLog({
      category: 'role_request',
      action: 'Role Request Restored',
      actor_name: user?.full_name || 'Admin',
      actor_role: role || 'admin',
      target_name: applicantName,
      department_name: 'Authorizations',
      details: `Restored rejected role request for ${applicantName} back to pending queue.`,
      status: 'submitted',
    });

    return true;
  };

  const addAnnouncement = async (data: Omit<Announcement, 'id' | 'created_at'>): Promise<Announcement> => {
    const ann: Announcement = {
      ...data,
      id: generateUUID(),
      created_at: new Date().toISOString(),
    };
    setAnnouncements((prev) => [ann, ...prev]);
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { department: _d, author: _a, ...dbPayload } = ann;
        supabase.from('announcements').insert([dbPayload]).then(({ error }) => {
          if (error) console.error('Supabase addAnnouncement error:', error);
        });
      }
    }

    const targetDept = departments.find((d) => d.id === data.department_id);
    const deptName = targetDept?.name || 'Organization-wide';
    recordAuditLog({
      category: 'announcement',
      action: 'Announcement Created',
      actor_name: user?.full_name || 'Admin',
      actor_role: role || 'admin',
      target_name: data.title,
      department_name: deptName,
      details: `Created announcement "${data.title}" for ${deptName}.`,
      status: 'active',
    });

    return ann;
  };

  const updateAnnouncement = async (id: string, updates: Partial<Announcement>): Promise<boolean> => {
    setAnnouncements((prev) =>
      prev.map((a) => (a.id === id ? { ...a, ...updates } : a))
    );
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { department: _d, author: _a, ...dbPayload } = updates as any;
        supabase.from('announcements').update(dbPayload).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase updateAnnouncement error:', error);
        });
      }
    }
    return true;
  };

  const deleteAnnouncement = async (id: string): Promise<boolean> => {
    const ann = announcements.find((a) => a.id === id);
    setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('announcements').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteAnnouncement error:', error);
        });
      }
    }

    const targetDept = departments.find((d) => d.id === ann?.department_id);
    recordAuditLog({
      category: 'deletion',
      action: 'Announcement Deleted',
      actor_name: user?.full_name || 'Admin',
      actor_role: role || 'admin',
      target_name: ann?.title || 'Announcement',
      department_name: targetDept?.name || 'Organization-wide',
      details: `Permanently removed announcement "${ann?.title || id}".`,
      status: 'deleted',
    });

    return true;
  };

  const addMeeting = async (data: Omit<Meeting, 'id' | 'created_at'>): Promise<Meeting> => {
    const mtg: Meeting = {
      ...data,
      id: generateUUID(),
      created_at: new Date().toISOString(),
    };
    setMeetings((prev) => [mtg, ...prev]);
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { department: _d, creator: _c, ...dbPayload } = mtg;
        supabase.from('meetings').insert([dbPayload]).then(({ error }) => {
          if (error) console.error('Supabase addMeeting error:', error);
        });
      }
    }

    const targetDept = departments.find((d) => d.id === data.department_id);
    const deptName = targetDept?.name || 'Organization-wide';
    recordAuditLog({
      category: 'meeting',
      action: 'Meeting Scheduled',
      actor_name: user?.full_name || 'Admin',
      actor_role: role || 'admin',
      target_name: data.title,
      department_name: deptName,
      details: `Scheduled meeting "${data.title}" at ${data.meeting_time || 'scheduled time'} for ${deptName}.`,
      status: 'scheduled',
    });

    return mtg;
  };

  const updateMeeting = async (id: string, updates: Partial<Meeting>): Promise<boolean> => {
    setMeetings((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...updates } : m))
    );
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { department: _d, creator: _c, ...dbPayload } = updates as any;
        supabase.from('meetings').update(dbPayload).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase updateMeeting error:', error);
        });
      }
    }
    return true;
  };

  const deleteMeeting = async (id: string): Promise<boolean> => {
    const mtg = meetings.find((m) => m.id === id);
    setMeetings((prev) => prev.filter((m) => m.id !== id));
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('meetings').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteMeeting error:', error);
        });
      }
    }

    const targetDept = departments.find((d) => d.id === mtg?.department_id);
    recordAuditLog({
      category: 'deletion',
      action: 'Meeting Deleted',
      actor_name: user?.full_name || 'Admin',
      actor_role: role || 'admin',
      target_name: mtg?.title || 'Meeting',
      department_name: targetDept?.name || 'Organization-wide',
      details: `Cancelled and removed meeting "${mtg?.title || id}".`,
      status: 'deleted',
    });

    return true;
  };

  const addResource = async (data: Omit<ResourceItem, 'id' | 'created_at'>): Promise<ResourceItem> => {
    const res: ResourceItem = {
      ...data,
      id: generateUUID(),
      created_at: new Date().toISOString(),
    };
    setResources((prev) => [res, ...prev]);
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { department: _d, uploader: _u, ...dbPayload } = res;
        supabase.from('resources').insert([dbPayload]).then(({ error }) => {
          if (error) console.error('Supabase addResource error:', error);
        });
      }
    }
    return res;
  };

  const deleteResource = async (id: string): Promise<boolean> => {
    setResources((prev) => prev.filter((r) => r.id !== id));
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('resources').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteResource error:', error);
        });
      }
    }
    return true;
  };

  // Financial Methods: Ledger (Strictly synced ONLY from Google Sheet and to Google Sheet)
  const addLedgerEntry = async (data: Omit<LedgerEntry, 'id' | 'created_at' | 'updated_at'>): Promise<LedgerEntry> => {
    const newEntry: LedgerEntry = {
      ...data,
      id: generateUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setLedgerEntries((prev) => [...prev, newEntry]);

    if (sheetConfig.apps_script_url) {
      fetch('/api/finance/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push',
          webhookUrl: sheetConfig.apps_script_url,
          ledgerSheetName: sheetConfig.ledger_sheet_name || 'Income & Expense',
          rows: [newEntry],
        }),
      })
        .then((res) => {
          if (res.ok) {
            setTimeout(() => {
              syncFromGoogleSheet().catch(() => {});
            }, 800);
          }
        })
        .catch((e) => console.error('Failed to push new entry to sheet webhook:', e));
    }

    return newEntry;
  };

  const updateLedgerEntry = async (id: string, updates: Partial<LedgerEntry>): Promise<boolean> => {
    const prevEntry = ledgerEntries.find((e) => e.id === id);
    const mergedEntry: LedgerEntry | null = prevEntry
      ? { ...prevEntry, ...updates, updated_at: new Date().toISOString() }
      : null;

    setLedgerEntries((prev) =>
      prev.map((entry) =>
        entry.id === id ? { ...entry, ...updates, updated_at: new Date().toISOString() } : entry
      )
    );

    if (sheetConfig.apps_script_url && mergedEntry) {
      fetch('/api/finance/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_ledger',
          webhookUrl: sheetConfig.apps_script_url,
          ledgerSheetName: sheetConfig.ledger_sheet_name || 'Income & Expense',
          prevEntry,
          entry: mergedEntry,
        }),
      }).catch((e) => console.error('Failed to update ledger entry in sheet webhook:', e));
    }

    return true;
  };

  const deleteLedgerEntry = async (id: string): Promise<boolean> => {
    const targetEntry = ledgerEntries.find((e) => e.id === id);

    setLedgerEntries((prev) => prev.filter((entry) => entry.id !== id));

    if (sheetConfig.apps_script_url && targetEntry) {
      fetch('/api/finance/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_ledger',
          webhookUrl: sheetConfig.apps_script_url,
          ledgerSheetName: sheetConfig.ledger_sheet_name || 'Income & Expense',
          entry: targetEntry,
        }),
      }).catch((e) => console.error('Failed to delete ledger entry in sheet webhook:', e));
    }

    return true;
  };

  const bulkImportLedger = async (entries: Array<Omit<LedgerEntry, 'id' | 'created_at' | 'updated_at'>>): Promise<number> => {
    const formatted: LedgerEntry[] = entries.map((e) => ({
      ...e,
      id: generateUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));

    setLedgerEntries((prev) => [...prev, ...formatted]);

    if (sheetConfig.apps_script_url && formatted.length > 0) {
      fetch('/api/finance/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push',
          webhookUrl: sheetConfig.apps_script_url,
          ledgerSheetName: sheetConfig.ledger_sheet_name || 'Income & Expense',
          rows: formatted,
        }),
      }).catch((e) => console.error('Failed to push bulk ledger entries to sheet webhook:', e));
    }

    return formatted.length;
  };

  // Financial Methods: Student Donations
  const addStudentDonation = async (donation: Omit<StudentDonation, 'id' | 'created_at' | 'updated_at'>): Promise<StudentDonation> => {
    const pledged = Number(donation.pledged_amount) || 250;
    const collected = Math.max(0, Number(donation.collected_amount) || 0);
    const balance = Math.max(0, pledged - collected);
    const status: 'paid' | 'partial' | 'pending' =
      collected >= pledged ? 'paid' : collected > 0 ? 'partial' : 'pending';
    const sheetKey = donation.sheet_name || 'SS1';
    const existingInSheet = studentDonations.filter((d) => d.sheet_name === sheetKey);
    const nextSerial =
      donation.serial_no ||
      (existingInSheet.length > 0
        ? Math.max(...existingInSheet.map((d) => Number(d.serial_no) || 0)) + 1
        : 1);

    const newDonation: StudentDonation = {
      ...donation,
      id: generateUUID(),
      serial_no: nextSerial,
      sheet_name: sheetKey,
      pledged_amount: pledged,
      collected_amount: collected,
      balance,
      status,
      receipt_no: collected > 0 ? (donation.receipt_no || `REC-${sheetKey}-${donation.admission_no || nextSerial}`) : null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setStudentDonations((prev) => {
      const updated = [...prev, newDonation];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_student_donations', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { error } = await supabase.from('student_donations').upsert([newDonation]);
        if (error) console.error('Supabase addStudentDonation error:', error);
      }
    }

    if (sheetConfig.apps_script_url) {
      fetch('/api/finance/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push_student',
          webhookUrl: sheetConfig.apps_script_url,
          ss1SheetName: sheetConfig.ss1_sheet_name || 'SS1 (250)',
          ss2SheetName: sheetConfig.ss2_sheet_name || 'SS2 (250)',
          sheet: newDonation.sheet_name || 'SS1',
          student: newDonation,
        }),
      }).catch((e) => console.error('Failed to push student to sheet:', e));
    }

    return newDonation;
  };

  const updateStudentDonation = async (id: string, updates: Partial<StudentDonation>): Promise<boolean> => {
    const existing = studentDonations.find((d) => d.id === id);
    const mergedPledged = Number(updates.pledged_amount !== undefined ? updates.pledged_amount : existing?.pledged_amount) || 250;
    const mergedCollected = Math.max(0, Number(updates.collected_amount !== undefined ? updates.collected_amount : existing?.collected_amount) || 0);
    const mergedBalance = Math.max(0, mergedPledged - mergedCollected);
    const mergedStatus: 'paid' | 'partial' | 'pending' =
      mergedCollected >= mergedPledged ? 'paid' : mergedCollected > 0 ? 'partial' : 'pending';
    const mergedSheet = updates.sheet_name || existing?.sheet_name || 'SS1';
    const mergedAdNo = updates.admission_no ?? existing?.admission_no ?? existing?.serial_no ?? '01';
    const mergedReceipt =
      mergedCollected > 0
        ? (updates.receipt_no || existing?.receipt_no || `REC-${mergedSheet}-${mergedAdNo}`)
        : null;

    const normalizedUpdates: Partial<StudentDonation> = {
      ...updates,
      pledged_amount: mergedPledged,
      collected_amount: mergedCollected,
      balance: mergedBalance,
      status: mergedStatus,
      receipt_no: mergedReceipt,
      payment_mode: mergedCollected > 0 ? (updates.payment_mode || existing?.payment_mode || 'Cash') : undefined,
      updated_at: new Date().toISOString(),
    };

    const targetDonation: StudentDonation | undefined = existing
      ? { ...existing, ...normalizedUpdates }
      : undefined;

    setStudentDonations((prev) => {
      const updated = prev.map((d) => (d.id === id ? { ...d, ...normalizedUpdates } : d));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_student_donations', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        if (targetDonation && toValidUUIDOrNull(targetDonation.id)) {
          const { error } = await supabase.from('student_donations').upsert([targetDonation]);
          if (error) console.error('Supabase updateStudentDonation upsert error:', error);
        } else if (toValidUUIDOrNull(id)) {
          const { error } = await supabase.from('student_donations').update(normalizedUpdates).eq('id', id);
          if (error) console.error('Supabase updateStudentDonation error:', error);
        }
      }
    }

    // Auto-push updated donation to Google Sheet
    if (targetDonation && sheetConfig.apps_script_url) {
      fetch('/api/finance/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push_student',
          webhookUrl: sheetConfig.apps_script_url,
          ss1SheetName: sheetConfig.ss1_sheet_name || 'SS1 (250)',
          ss2SheetName: sheetConfig.ss2_sheet_name || 'SS2 (250)',
          sheet: targetDonation.sheet_name || 'SS1',
          student: targetDonation,
        }),
      }).catch((e) => console.error('Failed to auto-push updated student to sheet:', e));
    }

    return true;
  };

  const deleteStudentDonation = async (id: string): Promise<boolean> => {
    setStudentDonations((prev) => {
      const updated = prev.filter((d) => d.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_student_donations', JSON.stringify(updated));
      }
      return updated;
    });
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('student_donations').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteStudentDonation error:', error);
        });
      }
    }
    return true;
  };

  // Financial Methods: Money Holdings
  const updateMoneyHolding = async (id: string, updates: Partial<MoneyHolding>): Promise<boolean> => {
    setMoneyHoldings((prev) => {
      const updated = prev.map((h) =>
        h.id === id ? { ...h, ...updates, updated_at: new Date().toISOString() } : h
      );
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_money_holdings', JSON.stringify(updated));
      }
      return updated;
    });
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('money_holdings').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase updateMoneyHolding error:', error);
        });
      }
    }
    return true;
  };

  const addMoneyHolding = async (holding: Omit<MoneyHolding, 'id' | 'updated_at'>): Promise<MoneyHolding> => {
    const newHolding: MoneyHolding = {
      ...holding,
      id: generateUUID(),
      updated_at: new Date().toISOString(),
    };

    setMoneyHoldings((prev) => {
      const updated = [...prev, newHolding];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_money_holdings', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('money_holdings').insert([newHolding]).then(({ error }) => {
          if (error) console.error('Supabase addMoneyHolding error:', error);
        });
      }
    }

    return newHolding;
  };

  const deleteMoneyHolding = async (id: string): Promise<boolean> => {
    setMoneyHoldings((prev) => {
      const updated = prev.filter((h) => h.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_money_holdings', JSON.stringify(updated));
      }
      return updated;
    });
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('money_holdings').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteMoneyHolding error:', error);
        });
      }
    }
    return true;
  };

  const setCustomBookBalance = (amount: number | null) => {
    setCustomBookBalanceState(amount);
    if (typeof window !== 'undefined') {
      if (amount === null) {
        localStorage.removeItem('chromadiaries_custom_book_balance');
      } else {
        localStorage.setItem('chromadiaries_custom_book_balance', amount.toString());
      }
    }
  };

  const updateSheetConfig = (config: Partial<FinanceSheetConfig>) => {
    setSheetConfigState((prev) => {
      const updated = { ...prev, ...config };
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_sheet_config', JSON.stringify(updated));
      }
      return updated;
    });
  };

  // Financial Methods: Bills & Vouchers
  const addBillVoucher = async (
    record: Omit<BillVoucherRecord, 'id' | 'created_at' | 'updated_at'>
  ): Promise<BillVoucherRecord> => {
    const nowIso = new Date().toISOString();
    const newRecord: BillVoucherRecord = {
      ...record,
      id: generateUUID(),
      created_by: toValidUUIDOrNull(record.created_by ?? user?.id),
      created_at: nowIso,
      updated_at: nowIso,
    };

    setBillsVouchers((prev) => {
      const updated = [newRecord, ...prev];
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('chromadiaries_bills_vouchers', JSON.stringify(updated));
        } catch {
          try {
            const lightweight = updated.map((b) =>
              b.drive_file_url ? { ...b, attachment_data_url: null } : b
            );
            localStorage.setItem('chromadiaries_bills_vouchers', JSON.stringify(lightweight));
          } catch (err) {
            console.warn('localStorage bills_vouchers quota notice:', err);
          }
        }
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('bills_vouchers').insert([newRecord]).then(({ error }) => {
          if (error && error.code !== 'PGRST205') {
            console.warn('Supabase addBillVoucher notice:', error.message);
            if (newRecord.drive_file_url && newRecord.attachment_data_url) {
              void supabase
                .from('bills_vouchers')
                .insert([{ ...newRecord, attachment_data_url: null }]);
            }
          }
        });
      }
    }

    return newRecord;
  };

  const updateBillVoucher = async (
    id: string,
    updates: Partial<BillVoucherRecord>
  ): Promise<boolean> => {
    const nowIso = new Date().toISOString();
    setBillsVouchers((prev) => {
      const updated = prev.map((b) =>
        b.id === id ? { ...b, ...updates, updated_at: nowIso } : b
      );
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('chromadiaries_bills_vouchers', JSON.stringify(updated));
        } catch {
          try {
            const lightweight = updated.map((b) =>
              b.drive_file_url ? { ...b, attachment_data_url: null } : b
            );
            localStorage.setItem('chromadiaries_bills_vouchers', JSON.stringify(lightweight));
          } catch (err) {
            console.warn('localStorage bills_vouchers quota notice:', err);
          }
        }
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase
          .from('bills_vouchers')
          .update({ ...updates, updated_at: nowIso })
          .eq('id', id)
          .then(({ error }) => {
            if (error && error.code !== 'PGRST205') {
              console.warn('Supabase updateBillVoucher notice:', error.message);
            }
          });
      }
    }

    return true;
  };

  const deleteBillVoucher = async (id: string): Promise<boolean> => {
    setBillsVouchers((prev) => {
      const updated = prev.filter((b) => b.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_bills_vouchers', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('bills_vouchers').delete().eq('id', id).then(({ error }) => {
          if (error && error.code !== 'PGRST205') {
            console.warn('Supabase deleteBillVoucher notice:', error.message);
          }
        });
      }
    }

    return true;
  };

  const syncFromGoogleSheet = async (sheetUrlOrCsv?: string): Promise<{ success: boolean; count: number; error?: string }> => {
    const targetUrl = sheetUrlOrCsv || sheetConfig.google_sheet_url || sheetConfig.google_sheet_csv_url;
    if (!targetUrl && !sheetConfig.apps_script_url) {
      return { success: false, count: 0, error: 'No Google Sheet URL or Apps Script URL configured.' };
    }

    if (ledgerSyncInFlightRef.current && !sheetUrlOrCsv) {
      return ledgerSyncInFlightRef.current;
    }

    const requestPromise = (async () => {
      try {
        const res = await fetch('/api/finance/sync-sheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'pull',
            sheetUrl: targetUrl,
            webhookUrl: sheetConfig.apps_script_url || '',
            ledgerSheetName: sheetConfig.ledger_sheet_name || 'Income & Expense',
          }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          return { success: false, count: 0, error: data.error || 'Failed to pull from Google Sheet.' };
        }

        if (data.rows && Array.isArray(data.rows)) {
          setLedgerEntries(data.rows);
          if (typeof window !== 'undefined') {
            localStorage.removeItem('chromadiaries_ledger_entries');
          }
          updateSheetConfig({ last_synced_at: new Date().toISOString() });
          return { success: true, count: data.rows.length };
        }

        return { success: false, count: 0, error: 'No data rows returned from Google Sheet.' };
      } catch (err: any) {
        return { success: false, count: 0, error: err.message || 'Network error syncing sheet.' };
      } finally {
        ledgerSyncInFlightRef.current = null;
      }
    })();

    if (!sheetUrlOrCsv) {
      ledgerSyncInFlightRef.current = requestPromise;
    }
    return requestPromise;
  };

  const pushToGoogleSheet = async (webhookUrl?: string): Promise<{ success: boolean; error?: string }> => {
    const targetUrl = webhookUrl || sheetConfig.apps_script_url;
    if (!targetUrl) {
      return { success: false, error: 'No Google Apps Script Webhook URL configured.' };
    }

    try {
      const res = await fetch('/api/finance/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push',
          webhookUrl: targetUrl,
          ledgerSheetName: sheetConfig.ledger_sheet_name || 'Income & Expense',
          rows: ledgerEntries,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to push to Google Sheet.' };
      }

      updateSheetConfig({ last_synced_at: new Date().toISOString() });
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error pushing to sheet.' };
    }
  };

  const syncStudentDonationsFromSheet = async (sheetName: 'SS1' | 'SS2' | 'ALL'): Promise<{ success: boolean; count: number; error?: string }> => {
    const sheetsToSync: Array<'SS1' | 'SS2'> = sheetName === 'ALL' ? ['SS1', 'SS2'] : [sheetName];
    let totalCount = 0;
    const errors: string[] = [];

    const results = await Promise.all(
      sheetsToSync.map(async (targetSheet) => {
        try {
          const tabName = targetSheet === 'SS2' ? (sheetConfig.ss2_sheet_name || 'SS2 (250)') : (sheetConfig.ss1_sheet_name || 'SS1 (250)');
          const params = new URLSearchParams({
            sheet: targetSheet,
            tabName,
            sheetUrl: sheetConfig.google_sheet_url || '',
            webhookUrl: sheetConfig.apps_script_url || '',
          });
          const res = await fetch(`/api/finance/sync-sheet?${params.toString()}`, {
            method: 'GET',
          });
          const data = await res.json();
          if (!res.ok || !data.success) {
            return { targetSheet, students: null as StudentDonation[] | null, error: data.error || `Failed to pull ${tabName}.` };
          }
          if (data.students && Array.isArray(data.students) && data.students.length > 0) {
            return { targetSheet, students: data.students as StudentDonation[], error: null as string | null };
          }
          return { targetSheet, students: null as StudentDonation[] | null, error: `No rows returned for ${tabName}` };
        } catch (err: any) {
          return { targetSheet, students: null as StudentDonation[] | null, error: err.message || `Error syncing ${targetSheet}` };
        }
      })
    );

    const syncedMap = new Map<'SS1' | 'SS2', StudentDonation[]>();
    for (const r of results) {
      if (r.error) errors.push(r.error);
      if (r.students && r.students.length > 0) {
        totalCount += r.students.length;
        syncedMap.set(r.targetSheet, r.students);
      }
    }

    if (syncedMap.size > 0) {
      setStudentDonations((prev) => {
        const untouched = prev.filter((s) => !syncedMap.has((s.sheet_name || 'SS1') as 'SS1' | 'SS2'));
        const updated = [...untouched, ...Array.from(syncedMap.values()).flat()];
        if (typeof window !== 'undefined') {
          localStorage.setItem('chromadiaries_student_donations', JSON.stringify(updated));
        }
        return updated;
      });
    }

    if (totalCount > 0) {
      updateSheetConfig({ last_synced_at: new Date().toISOString() });
      return {
        success: true,
        count: totalCount,
        error: errors.length > 0 ? errors.join(' | ') : undefined,
      };
    }

    return {
      success: false,
      count: 0,
      error: errors.join(' | ') || `Failed to pull ${sheetName} from Google Sheet.`,
    };
  };

  // Debt & Credit Methods (2-Way Google Sheet "Debt" tab sync)
  const syncDebtsFromSheet = async (): Promise<{ success: boolean; count: number; error?: string }> => {
    try {
      const tabName = sheetConfig.debt_sheet_name || 'Debt';
      const params = new URLSearchParams({
        sheet: 'Debt',
        tabName,
        sheetUrl: sheetConfig.google_sheet_url || '',
        webhookUrl: sheetConfig.apps_script_url || '',
      });
      const res = await fetch(`/api/finance/sync-sheet?${params.toString()}`, {
        method: 'GET',
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, count: 0, error: data.error || `Failed to pull ${tabName} from Google Sheet.` };
      }
      if (Array.isArray(data.debts)) {
        setDebtEntries(data.debts);
        if (typeof window !== 'undefined') {
          localStorage.setItem('chromadiaries_debt_entries', JSON.stringify(data.debts));
        }
        updateSheetConfig({ last_synced_at: new Date().toISOString() });
        return { success: true, count: data.debts.length };
      }
      return { success: false, count: 0, error: `No rows returned from ${tabName}.` };
    } catch (err: any) {
      return { success: false, count: 0, error: err.message || 'Error syncing Debt tab.' };
    }
  };

  const pushDebtsToSheet = async (overrideList?: DebtEntry[]): Promise<{ success: boolean; error?: string }> => {
    const targetWebhook = sheetConfig.apps_script_url;
    if (!targetWebhook) {
      return { success: false, error: 'No Google Apps Script Webhook URL configured.' };
    }
    try {
      const listToPush = overrideList || debtEntries;
      const res = await fetch('/api/finance/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sync_debts',
          sheet: sheetConfig.debt_sheet_name || 'Debt',
          debtSheetName: sheetConfig.debt_sheet_name || 'Debt',
          webhookUrl: targetWebhook,
          debts: listToPush,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to push debts to Google Sheet.' };
      }
      updateSheetConfig({ last_synced_at: new Date().toISOString() });
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Error pushing debts to sheet.' };
    }
  };

  const addDebtEntry = async (
    entry: Omit<DebtEntry, 'id' | 'balance' | 'created_at' | 'updated_at'>
  ): Promise<DebtEntry> => {
    const amount = Math.max(0, Number(entry.amount) || 0);
    const paid = Math.max(0, Number(entry.paid) || 0);
    const balance = Math.max(0, amount - paid);
    const nextSerial =
      entry.serial_no ||
      (debtEntries.length > 0 ? Math.max(...debtEntries.map((d) => Number(d.serial_no) || 0)) + 1 : 1);

    const newDebt: DebtEntry = {
      ...entry,
      id: generateUUID(),
      serial_no: nextSerial,
      name: entry.name.trim(),
      type: entry.type?.trim() || 'Uncategorized',
      amount,
      paid,
      balance,
      status: entry.status === 'Credit' ? 'Credit' : 'Debt',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const nextList = [...debtEntries, newDebt];
    setDebtEntries(nextList);
    if (typeof window !== 'undefined') {
      localStorage.setItem('chromadiaries_debt_entries', JSON.stringify(nextList));
    }

    if (sheetConfig.apps_script_url) {
      fetch('/api/finance/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push_debt',
          sheet: sheetConfig.debt_sheet_name || 'Debt',
          debtSheetName: sheetConfig.debt_sheet_name || 'Debt',
          webhookUrl: sheetConfig.apps_script_url,
          debt: newDebt,
        }),
      }).catch((e) => console.error('Failed to push new debt to sheet:', e));
    }

    return newDebt;
  };

  const updateDebtEntry = async (id: string, updates: Partial<DebtEntry>): Promise<boolean> => {
    const existing = debtEntries.find((d) => d.id === id);
    if (!existing) return false;

    const amount = Math.max(0, Number(updates.amount !== undefined ? updates.amount : existing.amount) || 0);
    const paid = Math.max(0, Number(updates.paid !== undefined ? updates.paid : existing.paid) || 0);
    const balance = Math.max(0, amount - paid);
    const updatedItem: DebtEntry = {
      ...existing,
      ...updates,
      name: (updates.name !== undefined ? updates.name : existing.name).trim(),
      type: (updates.type !== undefined ? updates.type : existing.type)?.trim() || 'Uncategorized',
      amount,
      paid,
      balance,
      status: (updates.status || existing.status) === 'Credit' ? 'Credit' : 'Debt',
      updated_at: new Date().toISOString(),
    };

    const nextList = debtEntries.map((d) => (d.id === id ? updatedItem : d));
    setDebtEntries(nextList);
    if (typeof window !== 'undefined') {
      localStorage.setItem('chromadiaries_debt_entries', JSON.stringify(nextList));
    }

    if (sheetConfig.apps_script_url) {
      fetch('/api/finance/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'push_debt',
          sheet: sheetConfig.debt_sheet_name || 'Debt',
          debtSheetName: sheetConfig.debt_sheet_name || 'Debt',
          webhookUrl: sheetConfig.apps_script_url,
          debt: updatedItem,
        }),
      }).catch((e) => console.error('Failed to update debt in sheet:', e));
    }

    return true;
  };

  const deleteDebtEntry = async (id: string): Promise<boolean> => {
    const target = debtEntries.find((d) => d.id === id);
    const nextList = debtEntries.filter((d) => d.id !== id);
    setDebtEntries(nextList);
    if (typeof window !== 'undefined') {
      localStorage.setItem('chromadiaries_debt_entries', JSON.stringify(nextList));
    }

    if (target && sheetConfig.apps_script_url) {
      fetch('/api/finance/sync-sheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_debt',
          sheet: sheetConfig.debt_sheet_name || 'Debt',
          debtSheetName: sheetConfig.debt_sheet_name || 'Debt',
          webhookUrl: sheetConfig.apps_script_url,
          debt: target,
        }),
      }).catch((e) => console.error('Failed to delete debt in sheet:', e));
    }

    return true;
  };

  // Workspace To-Do Methods
  const addTodo = async (todoData: Omit<WorkspaceTodo, 'id' | 'created_at' | 'updated_at'>): Promise<WorkspaceTodo> => {
    const newTodo: WorkspaceTodo = {
      ...todoData,
      id: generateUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setTodos((prev) => {
      const updated = [newTodo, ...prev];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_workspace_todos', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { assignee: _a, creator: _c, ...dbPayload } = newTodo;
        supabase.from('workspace_todos').insert([dbPayload]).then(({ error }) => {
          if (error) console.error('Supabase addTodo error:', error);
        });
      }
    }

    const targetDept = departments.find((d) => d.id === todoData.department_id);
    recordAuditLog({
      category: 'todo',
      action: 'Workspace To-Do Created',
      actor_name: user?.full_name || 'Admin',
      actor_role: role || 'admin',
      target_name: todoData.title,
      department_name: targetDept?.name || 'Workspace',
      details: `Created new workspace to-do item "${todoData.title}".`,
      status: 'pending',
    });

    return newTodo;
  };

  const updateTodo = async (id: string, updates: Partial<WorkspaceTodo>): Promise<boolean> => {
    setTodos((prev) => {
      const updated = prev.map((t) => (t.id === id ? { ...t, ...updates, updated_at: new Date().toISOString() } : t));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_workspace_todos', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { assignee: _a, creator: _c, ...dbPayload } = updates as any;
        supabase.from('workspace_todos').update({ ...dbPayload, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase updateTodo error:', error);
        });
      }
    }

    return true;
  };

  const deleteTodo = async (id: string): Promise<boolean> => {
    const todoItem = todos.find((t) => t.id === id);
    setTodos((prev) => {
      const updated = prev.filter((t) => t.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_workspace_todos', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('workspace_todos').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteTodo error:', error);
        });
      }
    }

    const targetDept = departments.find((d) => d.id === todoItem?.department_id);
    recordAuditLog({
      category: 'deletion',
      action: 'Workspace To-Do Deleted',
      actor_name: user?.full_name || 'Admin',
      actor_role: role || 'admin',
      target_name: todoItem?.title || 'To-Do Task',
      department_name: targetDept?.name || 'Workspace',
      details: `Removed workspace to-do item "${todoItem?.title || id}".`,
      status: 'deleted',
    });

    return true;
  };

  const toggleTodoStatus = async (id: string): Promise<boolean> => {
    const todoItem = todos.find((t) => t.id === id);
    let nextStatus: 'pending' | 'completed' = 'completed';
    setTodos((prev) => {
      const updated: WorkspaceTodo[] = prev.map((t) => {
        if (t.id === id) {
          nextStatus = t.status === 'completed' ? 'pending' : 'completed';
          return { ...t, status: nextStatus, updated_at: new Date().toISOString() };
        }
        return t;
      });
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_workspace_todos', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('workspace_todos').update({ status: nextStatus, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase toggleTodoStatus error:', error);
        });
      }
    }

    const targetDept = departments.find((d) => d.id === todoItem?.department_id);
    const newStatusTitle = todoItem?.status === 'completed' ? 'Reopened' : 'Completed';
    recordAuditLog({
      category: 'todo',
      action: `To-Do ${newStatusTitle}`,
      actor_name: user?.full_name || 'Admin',
      actor_role: role || 'admin',
      target_name: todoItem?.title || 'To-Do Task',
      department_name: targetDept?.name || 'Workspace',
      details: `Marked workspace to-do "${todoItem?.title || id}" as ${newStatusTitle.toLowerCase()}.`,
      status: todoItem?.status === 'completed' ? 'pending' : 'completed',
    });

    return true;
  };

  // Programme Methods
  const addProgramme = async (programmeData: Omit<Programme, 'id' | 'unique_code' | 'created_at' | 'updated_at'>): Promise<Programme> => {
    const existingCodes = programmes.map((p) => {
      const m = p.unique_code?.match(/CD-PRG-(\d+)/);
      return m ? parseInt(m[1], 10) : 0;
    });
    const nextSeq = existingCodes.length > 0 ? Math.max(...existingCodes) + 1 : 1;
    const unique_code = `CD-PRG-${String(nextSeq).padStart(3, '0')}`;

    const newProgramme: Programme = {
      ...programmeData,
      id: generateUUID(),
      unique_code,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setProgrammes((prev) => {
      const updated = [newProgramme, ...prev];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programmes', JSON.stringify(updated));
      }
      return updated;
    });

    addProgrammeActivity({
      programme_id: newProgramme.id,
      action: 'Programme Created',
      user_name: user?.full_name || 'Admin',
      details: `Programme "${newProgramme.title}" (${newProgramme.unique_code}) was initiated.`,
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { assignee: _a, creator: _c, ...dbPayload } = newProgramme;
        supabase.from('programmes').insert([dbPayload]).then(({ error }) => {
          if (error) console.error('Supabase addProgramme error:', error);
        });
      }
    }

    return newProgramme;
  };

  const updateProgramme = async (id: string, updates: Partial<Programme>): Promise<boolean> => {
    setProgrammes((prev) => {
      const updated = prev.map((p) => (p.id === id ? { ...p, ...updates, updated_at: new Date().toISOString() } : p));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programmes', JSON.stringify(updated));
      }
      return updated;
    });

    if (updates.status) {
      addProgrammeActivity({
        programme_id: id,
        action: 'Status Changed',
        user_name: user?.full_name || 'Admin',
        details: `Status transitioned to "${updates.status}".`,
      });
    }

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { assignee: _a, creator: _c, ...dbPayload } = updates as any;
        supabase.from('programmes').update({ ...dbPayload, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase updateProgramme error:', error);
        });
      }
    }

    return true;
  };

  const deleteProgramme = async (id: string): Promise<boolean> => {
    setProgrammes((prev) => {
      const updated = prev.filter((p) => p.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programmes', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programmes').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteProgramme error:', error);
        });
      }
    }

    return true;
  };

  const toggleProgrammePause = async (id: string): Promise<boolean> => {
    let newPaused = false;
    setProgrammes((prev) => {
      const updated = prev.map((p) => {
        if (p.id === id) {
          newPaused = !p.is_paused;
          return { ...p, is_paused: newPaused, updated_at: new Date().toISOString() };
        }
        return p;
      });
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programmes', JSON.stringify(updated));
      }
      return updated;
    });

    addProgrammeActivity({
      programme_id: id,
      action: newPaused ? 'Programme Paused' : 'Programme Resumed',
      user_name: user?.full_name || 'Admin',
      details: newPaused ? 'Programme was placed on temporary hold.' : 'Programme was resumed.',
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programmes').update({ is_paused: newPaused, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase toggleProgrammePause error:', error);
        });
      }
    }

    return true;
  };

  const addProgrammeTask = async (taskData: Omit<ProgrammeTask, 'id' | 'created_at'>): Promise<ProgrammeTask> => {
    const newTask: ProgrammeTask = {
      ...taskData,
      id: generateUUID(),
      created_at: new Date().toISOString(),
    };
    setProgrammeTasks((prev) => {
      const updated = [...prev, newTask];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_tasks', JSON.stringify(updated));
      }
      return updated;
    });
    addProgrammeActivity({
      programme_id: newTask.programme_id,
      action: 'Task Added',
      user_name: user?.full_name || 'Admin',
      details: `New task "${newTask.title}" added with ${newTask.priority} priority.`,
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { assignee: _a, ...dbPayload } = newTask;
        supabase.from('programme_tasks').insert([dbPayload]).then(({ error }) => {
          if (error) console.error('Supabase addProgrammeTask error:', error);
        });
      }
    }

    return newTask;
  };

  const updateProgrammeTask = async (id: string, updates: Partial<ProgrammeTask>): Promise<boolean> => {
    setProgrammeTasks((prev) => {
      const updated = prev.map((t) => (t.id === id ? { ...t, ...updates, updated_at: new Date().toISOString() } : t));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_tasks', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const { assignee: _a, ...dbPayload } = updates as any;
        supabase.from('programme_tasks').update({ ...dbPayload, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase updateProgrammeTask error:', error);
        });
      }
    }

    return true;
  };

  const deleteProgrammeTask = async (id: string): Promise<boolean> => {
    setProgrammeTasks((prev) => {
      const updated = prev.filter((t) => t.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_tasks', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_tasks').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteProgrammeTask error:', error);
        });
      }
    }

    return true;
  };

  const toggleProgrammeTaskStatus = async (id: string): Promise<boolean> => {
    let pId = '';
    let newStatus: 'Pending' | 'In Progress' | 'Completed' = 'Completed';
    setProgrammeTasks((prev) => {
      const updated = prev.map((t) => {
        if (t.id === id) {
          pId = t.programme_id;
          newStatus = t.status === 'Completed' ? 'Pending' : 'Completed';
          return { ...t, status: newStatus, updated_at: new Date().toISOString() };
        }
        return t;
      });
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_tasks', JSON.stringify(updated));
      }
      return updated;
    });
    if (pId) {
      addProgrammeActivity({
        programme_id: pId,
        action: 'Task Status Updated',
        user_name: user?.full_name || 'Admin',
        details: `Task status changed to ${newStatus}.`,
      });
    }

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_tasks').update({ status: newStatus, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase toggleProgrammeTaskStatus error:', error);
        });
      }
    }

    return true;
  };

  const addProgrammeNote = async (noteData: Omit<ProgrammeNote, 'id' | 'created_at' | 'updated_at'>): Promise<ProgrammeNote> => {
    const newNote: ProgrammeNote = {
      ...noteData,
      id: generateUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setProgrammeNotes((prev) => {
      const updated = [newNote, ...prev];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_notes', JSON.stringify(updated));
      }
      return updated;
    });
    addProgrammeActivity({
      programme_id: newNote.programme_id,
      action: 'Planning Note Added',
      user_name: user?.full_name || 'Admin',
      details: `Created document "${newNote.title}".`,
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_notes').insert([newNote]).then(({ error }) => {
          if (error) console.error('Supabase addProgrammeNote error:', error);
        });
      }
    }

    return newNote;
  };

  const updateProgrammeNote = async (id: string, updates: Partial<ProgrammeNote>): Promise<boolean> => {
    setProgrammeNotes((prev) => {
      const updated = prev.map((n) => (n.id === id ? { ...n, ...updates, updated_at: new Date().toISOString() } : n));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_notes', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_notes').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase updateProgrammeNote error:', error);
        });
      }
    }

    return true;
  };

  const deleteProgrammeNote = async (id: string): Promise<boolean> => {
    setProgrammeNotes((prev) => {
      const updated = prev.filter((n) => n.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_notes', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_notes').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteProgrammeNote error:', error);
        });
      }
    }

    return true;
  };

  const addProgrammeGuest = async (guestData: Omit<ProgrammeGuest, 'id' | 'created_at' | 'updated_at'>): Promise<ProgrammeGuest> => {
    const newGuest: ProgrammeGuest = {
      ...guestData,
      id: generateUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setProgrammeGuests((prev) => {
      const updated = [...prev, newGuest];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_guests', JSON.stringify(updated));
      }
      return updated;
    });
    addProgrammeActivity({
      programme_id: newGuest.programme_id,
      action: 'Guest Added',
      user_name: user?.full_name || 'Admin',
      details: `Added ${newGuest.full_name} (${newGuest.category || 'Guest'}).`,
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_guests').insert([newGuest]).then(({ error }) => {
          if (error) console.error('Supabase addProgrammeGuest error:', error);
        });
      }
    }

    return newGuest;
  };

  const updateProgrammeGuest = async (id: string, updates: Partial<ProgrammeGuest>): Promise<boolean> => {
    setProgrammeGuests((prev) => {
      const updated = prev.map((g) => (g.id === id ? { ...g, ...updates, updated_at: new Date().toISOString() } : g));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_guests', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_guests').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase updateProgrammeGuest error:', error);
        });
      }
    }

    return true;
  };

  const deleteProgrammeGuest = async (id: string): Promise<boolean> => {
    setProgrammeGuests((prev) => {
      const updated = prev.filter((g) => g.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_guests', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_guests').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteProgrammeGuest error:', error);
        });
      }
    }

    return true;
  };

  const addProgrammeCandidate = async (candidateData: Omit<ProgrammeCandidate, 'id' | 'created_at' | 'updated_at'>): Promise<ProgrammeCandidate> => {
    const newCandidate: ProgrammeCandidate = {
      ...candidateData,
      id: generateUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setProgrammeCandidates((prev) => {
      const updated = [...prev, newCandidate];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_candidates', JSON.stringify(updated));
      }
      return updated;
    });
    addProgrammeActivity({
      programme_id: newCandidate.programme_id,
      action: 'Candidate Added',
      user_name: user?.full_name || 'Admin',
      details: `Added candidate "${newCandidate.full_name}".`,
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_candidates').insert([newCandidate]).then(({ error }) => {
          if (error) console.error('Supabase addProgrammeCandidate error:', error);
        });
      }
    }

    return newCandidate;
  };

  const updateProgrammeCandidate = async (id: string, updates: Partial<ProgrammeCandidate>): Promise<boolean> => {
    setProgrammeCandidates((prev) => {
      const updated = prev.map((c) => (c.id === id ? { ...c, ...updates, updated_at: new Date().toISOString() } : c));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_candidates', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_candidates').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase updateProgrammeCandidate error:', error);
        });
      }
    }

    return true;
  };

  const deleteProgrammeCandidate = async (id: string): Promise<boolean> => {
    setProgrammeCandidates((prev) => {
      const updated = prev.filter((c) => c.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_candidates', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_candidates').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteProgrammeCandidate error:', error);
        });
      }
    }

    return true;
  };

  const addProgrammeParticipant = async (participantData: Omit<ProgrammeParticipant, 'id' | 'created_at' | 'updated_at'>): Promise<ProgrammeParticipant> => {
    const newParticipant: ProgrammeParticipant = {
      ...participantData,
      id: generateUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setProgrammeParticipants((prev) => {
      const updated = [...prev, newParticipant];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_participants', JSON.stringify(updated));
      }
      return updated;
    });
    addProgrammeActivity({
      programme_id: newParticipant.programme_id,
      action: 'Participant Registered',
      user_name: user?.full_name || 'Admin',
      details: `Registered participant "${newParticipant.full_name}".`,
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_participants').insert([newParticipant]).then(({ error }) => {
          if (error) console.error('Supabase addProgrammeParticipant error:', error);
        });
      }
    }

    return newParticipant;
  };

  const updateProgrammeParticipant = async (id: string, updates: Partial<ProgrammeParticipant>): Promise<boolean> => {
    setProgrammeParticipants((prev) => {
      const updated = prev.map((p) => (p.id === id ? { ...p, ...updates, updated_at: new Date().toISOString() } : p));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_participants', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_participants').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase updateProgrammeParticipant error:', error);
        });
      }
    }

    return true;
  };

  const deleteProgrammeParticipant = async (id: string): Promise<boolean> => {
    setProgrammeParticipants((prev) => {
      const updated = prev.filter((p) => p.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_participants', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_participants').delete().eq('id', id).then(({ error }) => {
          if (error) console.error('Supabase deleteProgrammeParticipant error:', error);
        });
      }
    }

    return true;
  };

  const addProgrammeActivity = async (activityData: Omit<ProgrammeActivity, 'id' | 'created_at'>): Promise<ProgrammeActivity> => {
    const newActivity: ProgrammeActivity = {
      ...activityData,
      id: generateUUID(),
      created_at: new Date().toISOString(),
    };
    setProgrammeActivities((prev) => {
      const updated = [newActivity, ...prev];
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_programme_activities', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('programme_activities').insert([newActivity]).then(({ error }) => {
          if (error) console.error('Supabase addProgrammeActivity error:', error);
        });
      }
    }

    return newActivity;
  };

  const updateProgrammeControlSettings = async (categories: ProgrammeCategoryConfig[], statuses: ProgrammeStatusConfig[]): Promise<boolean> => {
    setProgrammeCategories(categories);
    setProgrammeStatuses(statuses);
    if (typeof window !== 'undefined') {
      localStorage.setItem('chromadiaries_programme_categories', JSON.stringify(categories));
      localStorage.setItem('chromadiaries_programme_statuses', JSON.stringify(statuses));
    }

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        const catRows = categories.map((c) => ({
          id: c.id,
          name: c.name,
          color: c.color,
          is_active: c.is_active,
          display_order: c.order,
        }));
        supabase.from('programme_categories').upsert(catRows).then(({ error }) => {
          if (error) console.error('Supabase programme_categories error:', error);
        });

        const statRows = statuses.map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          counts_as_progress: s.counts_as_progress,
          counts_as_completed: s.counts_as_completed,
          is_active: s.is_active,
          display_order: s.order,
        }));
        supabase.from('programme_statuses').upsert(statRows).then(({ error }) => {
          if (error) console.error('Supabase programme_statuses error:', error);
        });
      }
    }

    return true;
  };

  // =========================================================================
  // AUTHORS DIRECTORY CRUD (Control Settings -> Autocomplete + Writings Report)
  // =========================================================================

  const addAuthor = async (
    authorData: Omit<AuthorProfile, 'id' | 'created_at' | 'updated_at'>
  ): Promise<AuthorProfile> => {
    const nowIso = new Date().toISOString();
    const cleanName = authorData.full_name.trim();
    const existing = authors.find(
      (a) => a.full_name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (existing) {
      await updateAuthor(existing.id, {
        ...authorData,
        full_name: cleanName,
      });
      return { ...existing, ...authorData, full_name: cleanName, updated_at: nowIso };
    }

    const newAuthor: AuthorProfile = {
      ...authorData,
      id: generateUUID(),
      full_name: cleanName,
      is_active: authorData.is_active !== false,
      created_at: nowIso,
      updated_at: nowIso,
    };

    setAuthors((prev) => {
      const updated = [...prev, newAuthor].sort((a, b) => a.full_name.localeCompare(b.full_name));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_authors', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('authors').insert([newAuthor]).then(async ({ error }) => {
          if (error && error.message?.toLowerCase().includes('dob')) {
            const { dob: _omitDob, ...withoutDob } = newAuthor;
            await supabase.from('authors').insert([withoutDob]);
          } else if (error && error.code !== 'PGRST205') {
            console.warn('Supabase addAuthor notice:', error.message);
          }
        });
      }
    }

    return newAuthor;
  };

  const updateAuthor = async (id: string, updates: Partial<AuthorProfile>): Promise<boolean> => {
    const nowIso = new Date().toISOString();
    setAuthors((prev) => {
      const updated = prev
        .map((a) => (a.id === id ? { ...a, ...updates, updated_at: nowIso } : a))
        .sort((a, b) => a.full_name.localeCompare(b.full_name));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_authors', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase
          .from('authors')
          .update({ ...updates, updated_at: nowIso })
          .eq('id', id)
          .then(async ({ error }) => {
            if (error && error.message?.toLowerCase().includes('dob')) {
              const { dob: _omitDob, ...withoutDob } = updates;
              await supabase.from('authors').update({ ...withoutDob, updated_at: nowIso }).eq('id', id);
            } else if (error && error.code !== 'PGRST205') {
              console.warn('Supabase updateAuthor notice:', error.message);
            }
          });
      }
    }

    return true;
  };

  const deleteAuthor = async (id: string): Promise<boolean> => {
    setAuthors((prev) => {
      const updated = prev.filter((a) => a.id !== id);
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_authors', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('authors').delete().eq('id', id).then(({ error }) => {
          if (error && error.code !== 'PGRST205') {
            console.warn('Supabase deleteAuthor notice:', error.message);
          }
        });
      }
    }

    return true;
  };

  const importAuthorsFromTasks = async (): Promise<number> => {
    const existingNames = new Set(authors.map((a) => a.full_name.trim().toLowerCase()));
    const toCreate: AuthorProfile[] = [];
    const nowIso = new Date().toISOString();

    for (const t of tasks) {
      if (t.is_archived) continue;
      const rawName = (t.author_name || '').trim();
      if (!rawName) continue;
      const key = rawName.toLowerCase();
      if (existingNames.has(key)) continue;
      existingNames.add(key);
      toCreate.push({
        id: generateUUID(),
        full_name: rawName,
        profile_link: t.profile_link || null,
        country: 'India',
        is_active: true,
        created_at: nowIso,
        updated_at: nowIso,
      });
    }

    if (toCreate.length === 0) return 0;

    setAuthors((prev) => {
      const updated = [...prev, ...toCreate].sort((a, b) => a.full_name.localeCompare(b.full_name));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_authors', JSON.stringify(updated));
      }
      return updated;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        supabase.from('authors').insert(toCreate).then(({ error }) => {
          if (error && error.code !== 'PGRST205') {
            console.warn('Supabase importAuthorsFromTasks notice:', error.message);
          }
        });
      }
    }

    return toCreate.length;
  };

  const bulkUpsertAuthors = async (
    items: Array<Omit<AuthorProfile, 'id' | 'created_at' | 'updated_at'>>,
    options?: { updateExisting?: boolean }
  ): Promise<{ added: number; updated: number; skipped: number }> => {
    const updateExisting = options?.updateExisting !== false;
    const nowIso = new Date().toISOString();

    const existingByKey = new Map<string, AuthorProfile>();
    for (const a of authors) {
      existingByKey.set(a.full_name.trim().toLowerCase(), a);
    }

    const toInsert: AuthorProfile[] = [];
    const toUpdateMap = new Map<string, AuthorProfile>();
    const pendingInsertKeys = new Map<string, number>();
    let added = 0;
    let updated = 0;
    let skipped = 0;

    for (const rawItem of items) {
      const cleanName = (rawItem.full_name || '').trim();
      if (!cleanName) {
        skipped++;
        continue;
      }
      const key = cleanName.toLowerCase();
      const existing = existingByKey.get(key);

      if (existing) {
        if (!updateExisting) {
          skipped++;
          continue;
        }
        const prevTarget = toUpdateMap.get(existing.id) || existing;
        const merged: AuthorProfile = {
          ...prevTarget,
          full_name: cleanName,
          pen_name: rawItem.pen_name !== undefined && rawItem.pen_name !== null && rawItem.pen_name !== '' ? rawItem.pen_name : prevTarget.pen_name,
          dob: rawItem.dob !== undefined && rawItem.dob !== null && rawItem.dob !== '' ? rawItem.dob : prevTarget.dob,
          age: rawItem.age !== undefined && rawItem.age !== null ? rawItem.age : prevTarget.age,
          institution: rawItem.institution !== undefined && rawItem.institution !== null && rawItem.institution !== '' ? rawItem.institution : prevTarget.institution,
          district: rawItem.district !== undefined && rawItem.district !== null && rawItem.district !== '' ? rawItem.district : prevTarget.district,
          state: rawItem.state !== undefined && rawItem.state !== null && rawItem.state !== '' ? rawItem.state : prevTarget.state,
          country: rawItem.country !== undefined && rawItem.country !== null && rawItem.country !== '' ? rawItem.country : prevTarget.country,
          email: rawItem.email !== undefined && rawItem.email !== null && rawItem.email !== '' ? rawItem.email : prevTarget.email,
          phone: rawItem.phone !== undefined && rawItem.phone !== null && rawItem.phone !== '' ? rawItem.phone : prevTarget.phone,
          profile_link: rawItem.profile_link !== undefined && rawItem.profile_link !== null && rawItem.profile_link !== '' ? rawItem.profile_link : prevTarget.profile_link,
          is_active: rawItem.is_active !== undefined ? rawItem.is_active : prevTarget.is_active,
          updated_at: nowIso,
        };
        if (!toUpdateMap.has(existing.id)) updated++;
        toUpdateMap.set(existing.id, merged);
      } else if (pendingInsertKeys.has(key)) {
        // Duplicate row inside the same spreadsheet
        if (!updateExisting) {
          skipped++;
          continue;
        }
        const idx = pendingInsertKeys.get(key)!;
        const prevTarget = toInsert[idx];
        toInsert[idx] = {
          ...prevTarget,
          pen_name: rawItem.pen_name || prevTarget.pen_name,
          dob: rawItem.dob || prevTarget.dob,
          age: rawItem.age ?? prevTarget.age,
          institution: rawItem.institution || prevTarget.institution,
          district: rawItem.district || prevTarget.district,
          state: rawItem.state || prevTarget.state,
          country: rawItem.country || prevTarget.country,
          email: rawItem.email || prevTarget.email,
          phone: rawItem.phone || prevTarget.phone,
          profile_link: rawItem.profile_link || prevTarget.profile_link,
        };
      } else {
        const newAuthor: AuthorProfile = {
          ...rawItem,
          id: generateUUID(),
          full_name: cleanName,
          country: rawItem.country || 'India',
          is_active: rawItem.is_active !== false,
          created_at: nowIso,
          updated_at: nowIso,
        };
        pendingInsertKeys.set(key, toInsert.length);
        toInsert.push(newAuthor);
        added++;
      }
    }

    if (toInsert.length === 0 && toUpdateMap.size === 0) {
      return { added: 0, updated: 0, skipped };
    }

    setAuthors((prev) => {
      const next = prev.map((a) => toUpdateMap.get(a.id) || a);
      const updatedList = [...next, ...toInsert].sort((a, b) => a.full_name.localeCompare(b.full_name));
      if (typeof window !== 'undefined') {
        localStorage.setItem('chromadiaries_authors', JSON.stringify(updatedList));
      }
      return updatedList;
    });

    if (isSupabaseConfigured()) {
      const supabase = createClient();
      if (supabase) {
        if (toInsert.length > 0) {
          const { error } = await supabase.from('authors').insert(toInsert);
          if (error && error.message?.toLowerCase().includes('dob')) {
            const stripped = toInsert.map(({ dob: _omitDob, ...rest }) => rest);
            await supabase.from('authors').insert(stripped);
          } else if (error && error.code !== 'PGRST205') {
            console.warn('Supabase bulk insert authors notice:', error.message);
          }
        }
        for (const updatedRow of toUpdateMap.values()) {
          const { id: _id, created_at: _ca, ...patch } = updatedRow;
          const { error } = await supabase.from('authors').update(patch).eq('id', updatedRow.id);
          if (error && error.message?.toLowerCase().includes('dob')) {
            const { dob: _omitDob, ...strippedPatch } = patch;
            await supabase.from('authors').update(strippedPatch).eq('id', updatedRow.id);
          } else if (error && error.code !== 'PGRST205') {
            console.warn('Supabase bulk update author notice:', error.message);
          }
        }
      }
    }

    return { added, updated, skipped };
  };

  return (
    <DataContext.Provider
      value={{
        departments,
        statuses,
        tasks,
        activityLogs,
        announcements,
        meetings,
        resources,
        roleRequests,
        weeklyTargets,
        departmentCategories,
        getCategoriesForDepartment,
        addCategoryToDepartment,
        removeCategoryFromDepartment,
        getDepartmentBySlug,
        getStatusesForDepartment,
        getTasksForDepartment,
        createTask,
        bulkCreateTasks,
        updateTaskStatus,
        updateTask,
        archiveTask,
        deleteTask,
        toggleTaskPause,
        addStatus,
        updateStatus,
        deactivateStatus,
        updateWeeklyTarget,
        createRoleRequest,
        reviewRoleRequest,
        deleteRoleRequest,
        restoreRoleRequest,
        addAnnouncement,
        updateAnnouncement,
        deleteAnnouncement,
        addMeeting,
        updateMeeting,
        deleteMeeting,
        addResource,
        deleteResource,
        ledgerEntries,
        studentDonations,
        moneyHoldings,
        customBookBalance,
        sheetConfig,
        addLedgerEntry,
        updateLedgerEntry,
        deleteLedgerEntry,
        bulkImportLedger,
        addStudentDonation,
        updateStudentDonation,
        deleteStudentDonation,
        updateMoneyHolding,
        addMoneyHolding,
        deleteMoneyHolding,
        setCustomBookBalance,
        updateSheetConfig,
        syncFromGoogleSheet,
        pushToGoogleSheet,
        syncStudentDonationsFromSheet,
        debtEntries,
        addDebtEntry,
        updateDebtEntry,
        deleteDebtEntry,
        syncDebtsFromSheet,
        pushDebtsToSheet,
        billsVouchers,
        addBillVoucher,
        updateBillVoucher,
        deleteBillVoucher,
        todos,
        addTodo,
        updateTodo,
        deleteTodo,
        toggleTodoStatus,
        toggleTaskTodo,
        addTaskTodo,
        programmes,
        programmeCategories,
        programmeStatuses,
        programmeTasks,
        programmeNotes,
        programmeGuests,
        programmeCandidates,
        programmeParticipants,
        programmeActivities,
        addProgramme,
        updateProgramme,
        deleteProgramme,
        toggleProgrammePause,
        addProgrammeTask,
        updateProgrammeTask,
        deleteProgrammeTask,
        toggleProgrammeTaskStatus,
        addProgrammeNote,
        updateProgrammeNote,
        deleteProgrammeNote,
        addProgrammeGuest,
        updateProgrammeGuest,
        deleteProgrammeGuest,
        addProgrammeCandidate,
        updateProgrammeCandidate,
        deleteProgrammeCandidate,
        addProgrammeParticipant,
        updateProgrammeParticipant,
        deleteProgrammeParticipant,
        addProgrammeActivity,
        updateProgrammeControlSettings,
        authors,
        addAuthor,
        updateAuthor,
        deleteAuthor,
        importAuthorsFromTasks,
        bulkUpsertAuthors,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const context = useContext(DataContext);
  if (!context) throw new Error('useData must be used within DataProvider');
  return context;
}
