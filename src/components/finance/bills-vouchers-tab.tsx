'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useData } from '@/lib/context/data-context';
import { useAuth } from '@/lib/context/auth-context';
import {
  BillVoucherItem,
  BillVoucherRecord,
  BillVoucherSignatures,
  LedgerEntry,
} from '@/types/database';
import {
  exportBillA4Pdf,
  exportBulkVouchersPdf,
  exportVoucherA4Pdf,
} from '@/lib/services/export-service';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import {
  Receipt,
  FileCheck2,
  Plus,
  Search,
  Printer,
  Edit2,
  Trash2,
  Eye,
  Upload,
  Camera,
  X,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  FileText,
  PenTool,
  Image as ImageIcon,
  ShieldCheck,
  Download,
} from 'lucide-react';
import { TwoStepDeleteModal } from '@/components/common/two-step-delete-modal';

export interface BillsVouchersLaunchRequest {
  mode: 'bill' | 'voucher';
  billNo?: string;
  ledgerEntry?: LedgerEntry;
  viewRecordId?: string;
}

interface BillsVouchersTabProps {
  isFinancialController: boolean;
  launchRequest?: BillsVouchersLaunchRequest | null;
  onClearLaunchRequest?: () => void;
}

function normalizeBillNoKey(val?: string | null): string {
  const s = String(val || '').trim();
  if (!s) return '';
  const numMatch = s.match(/(\d+)$/);
  if (/^(bill\.?\s*no[\s\-:]*)?\d+$/i.test(s) && numMatch) {
    return String(parseInt(numMatch[1], 10));
  }
  return s.toLowerCase();
}

export function formatBillNoLabel(val?: string | null): string {
  const s = String(val || '').trim();
  if (!s) return '';
  if (/^\d+$/.test(s)) {
    return `Bill.No - ${s.padStart(2, '0')}`;
  }
  const m = s.match(/^bill\.?\s*no[\s\-:]*(\d+)$/i);
  if (m) {
    return `Bill.No - ${m[1].padStart(2, '0')}`;
  }
  if (/^bill/i.test(s)) return s;
  return `Bill.No - ${s}`;
}

function computeNextBillNo(
  ledgerEntries: LedgerEntry[],
  billsVouchers: BillVoucherRecord[]
): string {
  let maxNum = 0;
  for (const l of ledgerEntries) {
    const m = String(l.bill_no || '').match(/(\d+)/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  for (const b of billsVouchers) {
    const m = String(b.bill_no || '').match(/(\d+)/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `Bill.No - ${String(maxNum + 1).padStart(2, '0')}`;
}

// Downscale large camera photos cleanly so browser localStorage/Supabase/Apps Script stay fast
async function readFileAsDataUrl(file: File): Promise<{ dataUrl: string; mime: string }> {
  if (file.type.startsWith('image/') && file.size > 700 * 1024) {
    try {
      const bitmapUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = bitmapUrl;
      });
      const maxDim = 1600;
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(bitmapUrl);
        return { dataUrl: canvas.toDataURL('image/jpeg', 0.82), mime: 'image/jpeg' };
      }
      URL.revokeObjectURL(bitmapUrl);
    } catch {}
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({
        dataUrl: String(reader.result || ''),
        mime: file.type || 'application/octet-stream',
      });
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function BillsVouchersTab({
  isFinancialController,
  launchRequest,
  onClearLaunchRequest,
}: BillsVouchersTabProps) {
  const {
    ledgerEntries,
    billsVouchers,
    addBillVoucher,
    updateBillVoucher,
    deleteBillVoucher,
    addLedgerEntry,
  } = useData();
  const { user } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'bill' | 'voucher'>('all');
  const [bannerMsg, setBannerMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Add / Edit Modal State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<BillVoucherRecord | null>(null);
  const [formType, setFormType] = useState<'bill' | 'voucher'>('bill');
  const [formBillNo, setFormBillNo] = useState('');
  const [formDate, setFormDate] = useState(format(new Date(), 'dd-MM-yyyy'));
  const [formAccount, setFormAccount] = useState('');
  const [formRemarks, setFormRemarks] = useState('');
  const [formItems, setFormItems] = useState<BillVoucherItem[]>([]);
  const [formAttachmentDataUrl, setFormAttachmentDataUrl] = useState<string>('');
  const [formAttachmentName, setFormAttachmentName] = useState<string>('');
  const [formAttachmentMime, setFormAttachmentMime] = useState<string>('');
  const [alsoAddToLedger, setAlsoAddToLedger] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Bulk Voucher Print Modal (2 or 3 vouchers per page)
  const [isBulkPrintOpen, setIsBulkPrintOpen] = useState(false);
  const [bulkPerPage, setBulkPerPage] = useState<2 | 3>(2);
  const [selectedBulkVoucherIds, setSelectedBulkVoucherIds] = useState<string[]>([]);

  // Voucher 3 optional signatures + General Manager
  const [sigFinMgr, setSigFinMgr] = useState({ enabled: true, name: '' });
  const [sigDealer, setSigDealer] = useState({ enabled: true, name: '' });
  const [sigSubDealer, setSigSubDealer] = useState({ enabled: false, name: '' });

  // View Bill Modal
  const [viewingBill, setViewingBill] = useState<BillVoucherRecord | null>(null);

  // Desktop Live Camera Modal State
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Delete confirmation
  const [deletingRecord, setDeletingRecord] = useState<BillVoucherRecord | null>(null);

  const fileUploadInputRef = useRef<HTMLInputElement>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement>(null);

  // Next sequential Bill ID (e.g. 'Bill.No - 01', 'Bill.No - 02', ...)
  const nextBillNo = useMemo(
    () => computeNextBillNo(ledgerEntries, billsVouchers),
    [ledgerEntries, billsVouchers]
  );

  // Map Bill.No key -> existing Bill/Voucher record
  const completedBillKeys = useMemo(() => {
    const set = new Set<string>();
    for (const r of billsVouchers) {
      const k = normalizeBillNoKey(r.bill_no);
      if (k) set.add(k);
    }
    return set;
  }, [billsVouchers]);

  // Map Bill.No key -> LedgerEntry
  const ledgerByBillKey = useMemo(() => {
    const map = new Map<string, LedgerEntry>();
    for (const l of ledgerEntries) {
      const k = normalizeBillNoKey(l.bill_no);
      if (k && !map.has(k)) map.set(k, l);
    }
    return map;
  }, [ledgerEntries]);

  // Pending Ledger entries that have a Bill.No AND do not yet have a Bill or Voucher created
  const pendingLedgerBillOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ billNo: string; entry: LedgerEntry }> = [];
    for (const l of ledgerEntries) {
      const raw = String(l.bill_no || '').trim();
      const k = normalizeBillNoKey(raw);
      if (!k || seen.has(k)) continue;
      if (completedBillKeys.has(k)) continue;
      seen.add(k);
      options.push({ billNo: formatBillNoLabel(raw), entry: l });
    }
    return options;
  }, [ledgerEntries, completedBillKeys]);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setBannerMsg({ type, text });
    setTimeout(() => setBannerMsg(null), 7000);
  };

  const openCreateModal = (mode: 'bill' | 'voucher', presetLedger?: LedgerEntry, presetBillNo?: string) => {
    setEditingRecord(null);
    setFormType(mode);

    const rawPreset = presetBillNo || (presetLedger?.bill_no ? String(presetLedger.bill_no).trim() : '');
    const chosenBillNo = rawPreset ? formatBillNoLabel(rawPreset) : nextBillNo;

    setFormBillNo(chosenBillNo);

    if (presetLedger) {
      setFormDate(presetLedger.date || format(new Date(), 'dd-MM-yyyy'));
      setFormAccount(presetLedger.item || '');
      setFormRemarks(presetLedger.remark || '');
      setFormItems([
        {
          id: `item-${Date.now()}`,
          sl_no: 1,
          description: presetLedger.item || '',
          debit: Number(presetLedger.debit) || 0,
          credit: Number(presetLedger.credit) || 0,
        },
      ]);
      setAlsoAddToLedger(false);
    } else {
      setFormDate(format(new Date(), 'dd-MM-yyyy'));
      setFormAccount('');
      setFormRemarks('');
      setFormItems([
        {
          id: `item-${Date.now()}`,
          sl_no: 1,
          description: '',
          debit: 0,
          credit: 0,
        },
      ]);
      setAlsoAddToLedger(false);
    }

    setFormAttachmentDataUrl('');
    setFormAttachmentName('');
    setFormAttachmentMime('');
    setSigFinMgr({ enabled: true, name: '' });
    setSigDealer({ enabled: true, name: '' });
    setSigSubDealer({ enabled: false, name: '' });
    setIsFormOpen(true);
  };

  const openEditModal = (rec: BillVoucherRecord) => {
    setEditingRecord(rec);
    setFormType(rec.record_type);
    setFormBillNo(formatBillNoLabel(rec.bill_no));
    setFormDate(rec.date || format(new Date(), 'dd-MM-yyyy'));
    setFormAccount(rec.account || '');
    setFormRemarks(rec.remarks || '');
    setFormItems(
      rec.items && rec.items.length > 0
        ? rec.items.map((it, idx) => ({ ...it, sl_no: idx + 1 }))
        : [{ id: `item-${Date.now()}`, sl_no: 1, description: rec.account, debit: rec.total_debit, credit: rec.total_credit }]
    );
    setFormAttachmentDataUrl(rec.attachment_data_url || '');
    setFormAttachmentName(rec.attachment_name || '');
    setFormAttachmentMime(rec.attachment_mime || '');
    setAlsoAddToLedger(false);
    setSigFinMgr({
      enabled: rec.signatures?.financial_manager?.enabled ?? true,
      name: rec.signatures?.financial_manager?.name || '',
    });
    setSigDealer({
      enabled: rec.signatures?.dealer?.enabled ?? true,
      name: rec.signatures?.dealer?.name || '',
    });
    setSigSubDealer({
      enabled: rec.signatures?.sub_dealer?.enabled ?? false,
      name: rec.signatures?.sub_dealer?.name || '',
    });
    setIsFormOpen(true);
  };

  // Handle launch requests from Ledger table
  useEffect(() => {
    if (!launchRequest) return;
    if (launchRequest.viewRecordId) {
      const target = billsVouchers.find((b) => b.id === launchRequest.viewRecordId);
      if (target) {
        if (target.record_type === 'bill') setViewingBill(target);
        else openEditModal(target);
      }
    } else {
      openCreateModal(launchRequest.mode, launchRequest.ledgerEntry, launchRequest.billNo);
    }
    onClearLaunchRequest?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launchRequest]);

  // Select a Bill No from dropdown -> match Ledger entry if present
  const handleSelectBillNoFromDropdown = (val: string) => {
    setFormBillNo(val);
    const key = normalizeBillNoKey(val);
    const matchedLedger = ledgerByBillKey.get(key);
    if (matchedLedger) {
      setFormDate(matchedLedger.date || formDate);
      setFormAccount(matchedLedger.item || '');
      if (matchedLedger.remark && !formRemarks) setFormRemarks(matchedLedger.remark);
      setFormItems([
        {
          id: `item-${Date.now()}`,
          sl_no: 1,
          description: matchedLedger.item || '',
          debit: Number(matchedLedger.debit) || 0,
          credit: Number(matchedLedger.credit) || 0,
        },
      ]);
    }
  };

  // Line Items Helpers
  const handleAddItemRow = () => {
    setFormItems((prev) => [
      ...prev,
      {
        id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sl_no: prev.length + 1,
        description: '',
        debit: 0,
        credit: 0,
      },
    ]);
  };

  const handleUpdateItemRow = (
    idx: number,
    patch: Partial<BillVoucherItem>
  ) => {
    setFormItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, ...patch } : it))
    );
  };

  const handleRemoveItemRow = (idx: number) => {
    setFormItems((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((it, i) => ({ ...it, sl_no: i + 1 }))
    );
  };

  // Totals calculation
  const { totalDebit, totalCredit, netTotal } = useMemo(() => {
    const d = formItems.reduce((sum, it) => sum + (Number(it.debit) || 0), 0);
    const c = formItems.reduce((sum, it) => sum + (Number(it.credit) || 0), 0);
    const net =
      d > 0 && c === 0
        ? d
        : c > 0 && d === 0
        ? c
        : Math.abs(c - d);
    return { totalDebit: d, totalCredit: c, netTotal: net };
  }, [formItems]);

  // Upload or Mobile Camera attachment handler
  const handleAttachmentPick = async (file?: File) => {
    if (!file) return;
    try {
      const { dataUrl, mime } = await readFileAsDataUrl(file);
      setFormAttachmentDataUrl(dataUrl);
      setFormAttachmentName(file.name);
      setFormAttachmentMime(mime);
    } catch {
      showBanner('error', 'Could not read selected file. Please try another image or PDF.');
    }
  };

  // Direct download of the uploaded Bill file
  const handleDownloadUploadedBill = (bill: BillVoucherRecord) => {
    exportBillA4Pdf(bill);
  };

  // Desktop Live Camera Controls
  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setIsCameraOpen(false);
  };

  const startLiveCamera = async () => {
    setCameraError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      mobileCameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setIsCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError('Camera access denied or unavailable. Opening file camera picker instead.');
      mobileCameraInputRef.current?.click();
    }
  };

  const captureCameraSnapshot = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      setFormAttachmentDataUrl(dataUrl);
      setFormAttachmentName(`${(formBillNo || 'Bill').replace(/\s+/g, '_')}-${format(new Date(), 'yyyyMMdd-HHmm')}.jpg`);
      setFormAttachmentMime('image/jpeg');
    }
    stopCameraStream();
  };

  // Submit Create / Update Bill or Voucher
  const handleFormSubmit = async (e: React.FormEvent, andPrint = false) => {
    e.preventDefault();
    const cleanBillNo = formatBillNoLabel(formBillNo.trim() || nextBillNo);
    const cleanAccount = formAccount.trim();
    if (!cleanAccount) return;

    setIsSubmitting(true);
    try {
      const cleanedItems = formItems
        .filter((it) => it.description.trim() !== '' || Number(it.debit) > 0 || Number(it.credit) > 0)
        .map((it, idx) => ({
          ...it,
          sl_no: idx + 1,
          description: it.description.trim() || cleanAccount,
          debit: Math.max(0, Number(it.debit) || 0),
          credit: Math.max(0, Number(it.credit) || 0),
        }));

      const signaturesPayload: BillVoucherSignatures | undefined =
        formType === 'voucher'
          ? {
              financial_manager: sigFinMgr,
              dealer: sigDealer,
              sub_dealer: sigSubDealer,
              general_manager_auto: true,
            }
          : undefined;

      let savedRecord: BillVoucherRecord;
      if (editingRecord) {
        await updateBillVoucher(editingRecord.id, {
          record_type: formType,
          bill_no: cleanBillNo,
          date: formDate.trim() || format(new Date(), 'dd-MM-yyyy'),
          account: cleanAccount,
          items: cleanedItems,
          total_debit: totalDebit,
          total_credit: totalCredit,
          net_total: netTotal,
          remarks: formRemarks.trim() || null,
          attachment_data_url: formAttachmentDataUrl || null,
          attachment_name: formAttachmentName || null,
          attachment_mime: formAttachmentMime || null,
          signatures: signaturesPayload,
        });
        savedRecord = {
          ...editingRecord,
          record_type: formType,
          bill_no: cleanBillNo,
          date: formDate.trim(),
          account: cleanAccount,
          items: cleanedItems,
          total_debit: totalDebit,
          total_credit: totalCredit,
          net_total: netTotal,
          remarks: formRemarks.trim() || null,
          attachment_data_url: formAttachmentDataUrl || null,
          attachment_name: formAttachmentName || null,
          attachment_mime: formAttachmentMime || null,
          signatures: signaturesPayload,
        };
        showBanner('success', `Updated ${formType === 'voucher' ? 'Voucher' : 'Bill'} (${cleanBillNo}).`);
      } else {
        savedRecord = await addBillVoucher({
          record_type: formType,
          bill_no: cleanBillNo,
          date: formDate.trim() || format(new Date(), 'dd-MM-yyyy'),
          account: cleanAccount,
          items: cleanedItems,
          total_debit: totalDebit,
          total_credit: totalCredit,
          net_total: netTotal,
          remarks: formRemarks.trim() || null,
          attachment_data_url: formAttachmentDataUrl || null,
          attachment_name: formAttachmentName || null,
          attachment_mime: formAttachmentMime || null,
          signatures: signaturesPayload,
          created_by: user?.id || null,
        });

        // Optionally append matching transaction to Ledger & Google Sheet
        if (alsoAddToLedger && !ledgerByBillKey.has(normalizeBillNoKey(cleanBillNo))) {
          const existingSerials = ledgerEntries
            .map((entry) => entry.serial_no)
            .filter((n): n is number => typeof n === 'number' && !isNaN(n));
          const nextSerial = existingSerials.length > 0 ? Math.max(...existingSerials) + 1 : 1;
          await addLedgerEntry({
            serial_no: nextSerial,
            bill_no: cleanBillNo,
            date: formDate.trim() || format(new Date(), 'dd-MM-yyyy'),
            item: cleanAccount,
            credit: totalCredit > 0 ? totalCredit : null,
            debit: totalDebit > 0 ? totalDebit : null,
            remark: formRemarks.trim() || `${formType === 'voucher' ? 'Voucher' : 'Bill'} ${cleanBillNo}`,
            category: 'General',
            payment_mode: 'Cash',
          });
        }

        showBanner(
          'success',
          `${formType === 'voucher' ? 'Voucher' : 'Bill'} (${cleanBillNo}) saved${alsoAddToLedger ? ' & added to Ledger' : ''}.`
        );
      }

      setIsFormOpen(false);
      if (andPrint && formType === 'voucher') {
        exportVoucherA4Pdf(savedRecord);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filtered Cards
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return billsVouchers.filter((r) => {
      if (typeFilter !== 'all' && r.record_type !== typeFilter) return false;
      if (!q) return true;
      return (
        r.bill_no.toLowerCase().includes(q) ||
        formatBillNoLabel(r.bill_no).toLowerCase().includes(q) ||
        r.account.toLowerCase().includes(q) ||
        r.date.toLowerCase().includes(q) ||
        (r.remarks && r.remarks.toLowerCase().includes(q)) ||
        r.items.some((it) => it.description.toLowerCase().includes(q))
      );
    });
  }, [billsVouchers, searchQuery, typeFilter]);

  // KPI Metrics
  const kpiStats = useMemo(() => {
    let billsCount = 0;
    let vouchersCount = 0;
    for (const r of billsVouchers) {
      if (r.record_type === 'voucher') vouchersCount++;
      else billsCount++;
    }
    return {
      billsCount,
      vouchersCount,
      pendingCount: pendingLedgerBillOptions.length,
    };
  }, [billsVouchers, pendingLedgerBillOptions.length]);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div className="p-4 rounded-3xl bg-card border border-border space-y-1 shadow-2xs">
          <span className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
            <span>Uploaded Bills</span>
            <Receipt className="h-3.5 w-3.5 text-emerald-500" />
          </span>
          <div className="text-2xl font-black text-foreground">{kpiStats.billsCount}</div>
          <span className="text-[10px] text-muted-foreground">With camera or file upload</span>
        </div>

        <div className="p-4 rounded-3xl bg-card border border-border space-y-1 shadow-2xs">
          <span className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
            <span>Accounting Vouchers</span>
            <FileCheck2 className="h-3.5 w-3.5 text-indigo-500" />
          </span>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400">{kpiStats.vouchersCount}</div>
          <span className="text-[10px] text-muted-foreground">Printable ChromaDiaries Vouchers</span>
        </div>

        <div className="p-4 rounded-3xl bg-card border border-amber-500/25 space-y-1 shadow-2xs">
          <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 flex items-center justify-between">
            <span>Pending Ledger Bill IDs</span>
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
          </span>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400">{kpiStats.pendingCount}</div>
          <span className="text-[10px] text-muted-foreground">Ledger entries awaiting Bill/Voucher</span>
        </div>
      </div>

      {/* Feedback Banner */}
      {bannerMsg && (
        <div
          className={cn(
            'p-3.5 rounded-2xl border text-xs flex flex-wrap items-center justify-between gap-3 animate-in fade-in',
            bannerMsg.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'
          )}
        >
          <div className="flex items-center gap-2 font-semibold">
            {bannerMsg.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-500 shrink-0" />
            )}
            <span>{bannerMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Pending Ledger Bill.No Quick Queue */}
      {isFinancialController && pendingLedgerBillOptions.length > 0 && (
        <div className="p-4 rounded-3xl bg-amber-500/10 border border-amber-500/30 space-y-2.5 text-xs">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 font-extrabold text-amber-900 dark:text-amber-200">
              <Sparkles className="h-4 w-4 text-amber-500" />
              <span>Pending Ledger Transactions ({pendingLedgerBillOptions.length})</span>
            </div>
            <span className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
              IDs disappear from this queue once a Bill or Voucher is created.
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {pendingLedgerBillOptions.slice(0, 8).map(({ billNo, entry }) => (
              <div
                key={entry.id}
                className="flex items-center gap-2 bg-card border border-amber-500/30 rounded-xl px-3 py-1.5 shadow-2xs"
              >
                <span className="font-mono font-black text-amber-700 dark:text-amber-300">{billNo}</span>
                <span className="font-semibold text-foreground max-w-[160px] truncate">{entry.item}</span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {entry.debit ? `Dr ₹${entry.debit}` : entry.credit ? `Cr ₹${entry.credit}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => openCreateModal('bill', entry, billNo)}
                  className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] cursor-pointer"
                >
                  + Bill
                </button>
                <button
                  type="button"
                  onClick={() => openCreateModal('voucher', entry, billNo)}
                  className="px-2 py-0.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[10px] cursor-pointer"
                >
                  + Voucher
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search, Filter & Primary Action Bar */}
      <div className="bg-card border border-border rounded-2xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs shadow-2xs">
        <div className="flex items-center gap-2 flex-wrap flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search Bill.No, account, items, date..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-background border border-border rounded-xl pl-9 pr-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="flex items-center gap-1 bg-muted/50 p-1 rounded-xl border border-border">
            {(['all', 'bill', 'voucher'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={cn(
                  'px-3 py-1 rounded-lg font-bold capitalize transition-all cursor-pointer',
                  typeFilter === t
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t === 'all' ? 'All Cards' : t === 'bill' ? 'Bills' : 'Vouchers'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {billsVouchers.some((r) => r.record_type === 'voucher') && (
            <button
              type="button"
              onClick={() => {
                const allVouchers = billsVouchers.filter((r) => r.record_type === 'voucher');
                setSelectedBulkVoucherIds(allVouchers.map((v) => v.id));
                setIsBulkPrintOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              title="Print 2 Accounting Vouchers per page"
            >
              <Printer className="h-4 w-4" />
              <span>Bulk Print Vouchers</span>
            </button>
          )}

          {isFinancialController && (
            <>
              <button
                type="button"
                onClick={() => openCreateModal('bill')}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
              >
                <Plus className="h-4 w-4" />
                <span>Add Bill</span>
              </button>

              <button
                type="button"
                onClick={() => openCreateModal('voucher')}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
              >
                <Plus className="h-4 w-4" />
                <span>Add Voucher</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* SIMPLE CARDS INTERFACE GRID (Bill ID + Bill Image + Total) */}
      {filteredRecords.length === 0 ? (
        <div className="bg-card border border-border rounded-3xl p-12 text-center space-y-3">
          <div className="h-12 w-12 rounded-2xl bg-muted/60 text-muted-foreground flex items-center justify-center mx-auto">
            <Receipt className="h-6 w-6" />
          </div>
          <div className="font-extrabold text-sm text-foreground">No Bills or Vouchers Found</div>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Add a Bill (with upload or camera photo) or create an Accounting Voucher linked to your Ledger.
          </p>
          {isFinancialController && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => openCreateModal('bill')}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add Bill</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal('voucher')}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add Voucher</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRecords.map((rec) => {
            const isVoucher = rec.record_type === 'voucher';
            const billLabel = formatBillNoLabel(rec.bill_no);
            const isImage =
              rec.attachment_data_url &&
              (rec.attachment_data_url.startsWith('data:image/') ||
                (rec.attachment_mime && rec.attachment_mime.startsWith('image/')));

            return (
              <div
                key={rec.id}
                className={cn(
                  'bg-card border rounded-3xl p-4 flex flex-col justify-between space-y-3 shadow-2xs transition-all hover:shadow-md',
                  isVoucher ? 'border-indigo-500/25 hover:border-indigo-500/50' : 'border-emerald-500/25 hover:border-emerald-500/50'
                )}
              >
                <div className="space-y-3">
                  {/* Top Row: Type + Bill ID + Date */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={cn(
                          'px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border shrink-0',
                          isVoucher
                            ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25'
                            : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                        )}
                      >
                        {isVoucher ? 'Voucher' : 'Bill'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-foreground text-background font-mono font-black text-[11px] truncate">
                        {billLabel}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-muted-foreground shrink-0">
                      {rec.date}
                    </span>
                  </div>

                  {/* Bill Image Preview (Bills only) */}
                  {!isVoucher && (
                    <div
                      onClick={() => setViewingBill(rec)}
                      className="rounded-2xl border border-border bg-muted/20 overflow-hidden cursor-pointer group relative"
                    >
                      {isImage ? (
                        <img
                          src={rec.attachment_data_url!}
                          alt={billLabel}
                          className="w-full h-40 object-cover group-hover:scale-[1.02] transition-transform"
                        />
                      ) : rec.attachment_data_url ? (
                        <div className="h-28 flex flex-col items-center justify-center gap-1.5 text-muted-foreground">
                          <FileText className="h-7 w-7 text-primary" />
                          <span className="text-[11px] font-semibold px-3 truncate max-w-full">
                            {rec.attachment_name || 'Uploaded Bill File'}
                          </span>
                        </div>
                      ) : (
                        <div className="h-24 flex flex-col items-center justify-center gap-1 text-muted-foreground/70">
                          <ImageIcon className="h-6 w-6" />
                          <span className="text-[11px]">No bill image uploaded</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Account + Total Strip */}
                  <div className="flex items-center justify-between gap-3 bg-muted/25 px-3.5 py-2.5 rounded-2xl border border-border">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-bold text-muted-foreground">Account</div>
                      <div className="text-xs font-extrabold text-foreground truncate">{rec.account}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] uppercase font-bold text-muted-foreground">Total</div>
                      <div className="text-base font-black font-mono text-foreground">
                        ₹{Number(rec.net_total || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Simple Footer Actions */}
                <div className="pt-2.5 border-t border-border/70 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isVoucher ? (
                      <button
                        type="button"
                        onClick={() => exportVoucherA4Pdf(rec)}
                        className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer shadow-2xs"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>Print Voucher</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setViewingBill(rec)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer shadow-2xs"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>View</span>
                        </button>
                        {rec.attachment_data_url && (
                          <button
                            type="button"
                            onClick={() => handleDownloadUploadedBill(rec)}
                            className="px-2.5 py-1.5 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                            title="Download uploaded bill"
                          >
                            <Download className="h-3.5 w-3.5 text-primary" />
                            <span>Download</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {isFinancialController && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(rec)}
                        className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                        title="Edit"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingRecord(rec)}
                        className="p-1.5 rounded-lg hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 cursor-pointer"
                        title="Delete (2-Step Verification)"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: ADD / EDIT BILL OR VOUCHER                                      */}
      {/* ===================================================================== */}
      {isFormOpen && (
        <div
          className="fixed inset-0 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 z-50"
          onClick={() => setIsFormOpen(false)}
        >
          <div
            className="bg-card border border-border rounded-3xl max-w-3xl w-full p-6 shadow-2xl max-h-[92vh] flex flex-col space-y-4 animate-in fade-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between pb-3 border-b border-border shrink-0">
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    'p-2.5 rounded-2xl',
                    formType === 'voucher'
                      ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                      : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  )}
                >
                  {formType === 'voucher' ? <FileCheck2 className="h-5 w-5" /> : <Receipt className="h-5 w-5" />}
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-foreground">
                    {editingRecord
                      ? `Edit ${formType === 'voucher' ? 'Accounting Voucher' : 'Bill'} (${formatBillNoLabel(editingRecord.bill_no)})`
                      : formType === 'voucher'
                      ? 'Create Accounting Voucher'
                      : 'Add Bill & Upload / Camera Proof'}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {formType === 'voucher'
                      ? 'Accounting Voucher with S.No, Particulars, Debit, Credit, Total & Signatures'
                      : 'Connects with Ledger Bill.No and stores uploaded bill proof'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={(e) => handleFormSubmit(e, false)} className="space-y-4 overflow-y-auto flex-1 pr-1 text-xs">
              {!editingRecord && (
                <div className="grid grid-cols-2 gap-2 bg-muted/40 p-1 rounded-2xl border border-border">
                  <button
                    type="button"
                    onClick={() => setFormType('bill')}
                    className={cn(
                      'py-2 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all',
                      formType === 'bill'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    <span>Bill (Upload / Camera)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormType('voucher')}
                    className={cn(
                      'py-2 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all',
                      formType === 'voucher'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    <span>Accounting Voucher</span>
                  </button>
                </div>
              )}

              {/* Bill No Dropdown (Pending Ledger IDs) & Date */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1 md:col-span-2">
                  <label className="font-bold text-foreground block">
                    {formType === 'voucher' ? 'Bill ID / Voucher No. *' : 'Bill No *'}
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={
                        pendingLedgerBillOptions.some((o) => o.billNo === formBillNo) || formBillNo === nextBillNo
                          ? formBillNo
                          : '__custom__'
                      }
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v !== '__custom__') handleSelectBillNoFromDropdown(v);
                      }}
                      className="flex-1 bg-background border border-border rounded-xl px-3 py-2 text-foreground font-semibold focus:ring-1 focus:ring-primary"
                    >
                      <option value={nextBillNo}>{nextBillNo} (Next)</option>
                      {pendingLedgerBillOptions.map((opt) => (
                        <option key={opt.entry.id} value={opt.billNo}>
                          {opt.billNo} — {opt.entry.item} (
                          {opt.entry.debit ? `Dr ₹${opt.entry.debit}` : `Cr ₹${opt.entry.credit || 0}`})
                        </option>
                      ))}
                      <option value="__custom__">Custom Bill No...</option>
                    </select>

                    <input
                      type="text"
                      required
                      value={formBillNo}
                      onChange={(e) => handleSelectBillNoFromDropdown(e.target.value)}
                      placeholder="Bill.No - 01"
                      className="w-32 bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono font-bold text-center focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-foreground block">Date *</label>
                  <input
                    type="text"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    placeholder="dd-mm-yyyy"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              {/* Account */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-foreground block">Account *</label>
                  <input
                    type="text"
                    required
                    value={formAccount}
                    onChange={(e) => setFormAccount(e.target.value)}
                    placeholder="e.g. Printing Press, Seal Purchase, Stationery Store..."
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-foreground block">Remarks / Mode</label>
                  <input
                    type="text"
                    value={formRemarks}
                    onChange={(e) => setFormRemarks(e.target.value)}
                    placeholder="e.g. Cash Paid, By Fampay..."
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              {/* Items Table with S.No., Items, Debit, Credit, Total */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-foreground">
                    Items (S.No, Particulars, Debit, Credit)
                  </label>
                  <button
                    type="button"
                    onClick={handleAddItemRow}
                    className="px-2.5 py-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Item</span>
                  </button>
                </div>

                {formItems.length > 0 && (
                  <div className="border border-border rounded-2xl overflow-hidden bg-muted/20">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-muted/60 border-b border-border text-[10px] uppercase font-bold text-muted-foreground">
                          <th className="py-2 px-3 w-14 text-center">S.No</th>
                          <th className="py-2 px-3">Items / Particulars</th>
                          <th className="py-2 px-3 w-28 text-right">Debit (₹)</th>
                          <th className="py-2 px-3 w-28 text-right">Credit (₹)</th>
                          <th className="py-2 px-2 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {formItems.map((it, idx) => (
                          <tr key={it.id} className="bg-card">
                            <td className="py-2 px-3 text-center font-mono font-bold text-muted-foreground">
                              {idx + 1}
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={it.description}
                                onChange={(e) => handleUpdateItemRow(idx, { description: e.target.value })}
                                placeholder={`Item #${idx + 1} particulars...`}
                                className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={it.debit || ''}
                                onChange={(e) =>
                                  handleUpdateItemRow(idx, { debit: parseFloat(e.target.value) || 0 })
                                }
                                placeholder="0"
                                className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5 text-right font-mono text-rose-600 dark:text-rose-400 font-bold focus:outline-none focus:ring-1 focus:ring-primary"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={it.credit || ''}
                                onChange={(e) =>
                                  handleUpdateItemRow(idx, { credit: parseFloat(e.target.value) || 0 })
                                }
                                placeholder="0"
                                className="w-full bg-background border border-border rounded-lg px-2.5 py-1.5 text-right font-mono text-emerald-600 dark:text-emerald-400 font-bold focus:outline-none focus:ring-1 focus:ring-primary"
                              />
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveItemRow(idx)}
                                className="p-1 rounded hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 cursor-pointer"
                                title="Remove row"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-muted/50 border-t border-border font-bold">
                          <td colSpan={2} className="py-2.5 px-3 text-right uppercase text-[10px] text-muted-foreground">
                            Total
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-rose-600 dark:text-rose-400">
                            ₹{totalDebit.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                            ₹{totalCredit.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-2"></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}

                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between">
                  <span className="font-bold text-emerald-800 dark:text-emerald-300">Total</span>
                  <span className="font-mono text-base font-black text-emerald-700 dark:text-emerald-300">
                    ₹{netTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* BILL ATTACHMENT: Upload + Camera Option */}
              {formType === 'bill' && (
                <div className="p-4 rounded-2xl bg-muted/30 border border-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-foreground">Upload Bill / Capture Photo (Camera)</div>
                      <div className="text-[11px] text-muted-foreground">
                        Upload an image or PDF, or capture directly with camera.
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        ref={fileUploadInputRef}
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={(e) => handleAttachmentPick(e.target.files?.[0])}
                      />
                      <input
                        ref={mobileCameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => handleAttachmentPick(e.target.files?.[0])}
                      />

                      <button
                        type="button"
                        onClick={() => fileUploadInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-background border border-border hover:bg-muted font-bold text-foreground flex items-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5 text-primary" />
                        <span>Upload File</span>
                      </button>

                      <button
                        type="button"
                        onClick={startLiveCamera}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>Camera</span>
                      </button>
                    </div>
                  </div>

                  {cameraError && (
                    <div className="text-[11px] text-amber-600 dark:text-amber-400">{cameraError}</div>
                  )}

                  {formAttachmentDataUrl && (
                    <div className="p-3 rounded-xl bg-card border border-border flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3 min-w-0">
                        {formAttachmentDataUrl.startsWith('data:image/') ? (
                          <img
                            src={formAttachmentDataUrl}
                            alt="Uploaded Bill Preview"
                            className="h-14 w-14 rounded-lg object-cover border border-border shrink-0"
                          />
                        ) : (
                          <div className="h-14 w-14 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <FileText className="h-6 w-6" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-bold text-foreground truncate">{formAttachmentName || 'Bill File'}</div>
                          <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                            Ready to download
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFormAttachmentDataUrl('');
                          setFormAttachmentName('');
                          setFormAttachmentMime('');
                        }}
                        className="p-1.5 rounded-lg hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 cursor-pointer"
                        title="Remove attachment"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* VOUCHER SIGNATURES (3 options + General Manager) */}
              {formType === 'voucher' && (
                <div className="p-4 rounded-2xl bg-indigo-500/5 border border-indigo-500/20 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="font-bold text-foreground flex items-center gap-1.5">
                      <PenTool className="h-4 w-4 text-indigo-500" />
                      <span>Voucher Signatures (3 Options + General Manager)</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold flex items-center gap-1">
                      <ShieldCheck className="h-3 w-3" />
                      <span>General Manager Included</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                      { label: 'Financial Manager', state: sigFinMgr, setter: setSigFinMgr },
                      { label: 'Dealer', state: sigDealer, setter: setSigDealer },
                      { label: 'Sub Dealer', state: sigSubDealer, setter: setSigSubDealer },
                    ].map((s) => (
                      <div
                        key={s.label}
                        className={cn(
                          'p-2.5 rounded-xl border transition-all space-y-2',
                          s.state.enabled
                            ? 'bg-card border-indigo-500/40'
                            : 'bg-muted/30 border-border opacity-65'
                        )}
                      >
                        <label className="flex items-center justify-between gap-2 font-bold text-foreground cursor-pointer">
                          <span>{s.label}</span>
                          <input
                            type="checkbox"
                            checked={s.state.enabled}
                            onChange={(e) => s.setter((prev) => ({ ...prev, enabled: e.target.checked }))}
                            className="h-4 w-4 accent-indigo-600"
                          />
                        </label>
                        {s.state.enabled && (
                          <input
                            type="text"
                            value={s.state.name}
                            onChange={(e) => s.setter((prev) => ({ ...prev, name: e.target.value }))}
                            placeholder="Optional signer name..."
                            className="w-full bg-background border border-border rounded-lg px-2.5 py-1 text-[11px] text-foreground"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Also add to Ledger if creating a standalone Bill/Voucher */}
              {!editingRecord && !ledgerByBillKey.has(normalizeBillNoKey(formBillNo)) && (
                <label className="flex items-center gap-2 p-3 rounded-xl bg-muted/30 border border-border text-xs font-semibold text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alsoAddToLedger}
                    onChange={(e) => setAlsoAddToLedger(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>
                    Also append this entry to <strong>Income &amp; Expense Ledger</strong> ({formatBillNoLabel(formBillNo)})
                  </span>
                </label>
              )}

              {/* Footer */}
              <div className="pt-3 border-t border-border flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {isSubmitting
                    ? 'Saving...'
                    : editingRecord
                    ? 'Save Changes'
                    : `Save ${formType === 'voucher' ? 'Voucher' : 'Bill'}`}
                </button>
                {formType === 'voucher' && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={(e) => handleFormSubmit(e as unknown as React.FormEvent, true)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Save &amp; Print Voucher</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: DESKTOP LIVE CAMERA CAPTURE                                    */}
      {/* ===================================================================== */}
      {isCameraOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 z-[60]">
          <div className="bg-card border border-border rounded-3xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-sm text-foreground flex items-center gap-2">
                <Camera className="h-4 w-4 text-emerald-500" />
                <span>Capture Bill Photo</span>
              </h3>
              <button
                type="button"
                onClick={stopCameraStream}
                className="p-1 rounded-lg hover:bg-muted text-muted-foreground cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="rounded-2xl overflow-hidden bg-black aspect-[4/3] flex items-center justify-center">
              <video ref={videoRef} autoPlay playsInline className="w-full h-full object-contain" />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={stopCameraStream}
                className="px-4 py-2 rounded-xl border border-border text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={captureCameraSnapshot}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                <span>Snap Photo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: VIEW BILL & DOWNLOAD UPLOADED FILE                             */}
      {/* ===================================================================== */}
      {viewingBill && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-50"
          onClick={() => setViewingBill(null)}
        >
          <div
            className="bg-card border border-border rounded-3xl max-w-2xl w-full p-6 shadow-2xl max-h-[92vh] flex flex-col space-y-4 animate-in fade-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-border shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Receipt className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-foreground">
                    {formatBillNoLabel(viewingBill.bill_no)} — {viewingBill.account}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Date: {viewingBill.date} · Total: ₹{Number(viewingBill.net_total || 0).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingBill(null)}
                className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 pr-1 space-y-4 text-xs">
              {/* Attached Bill Image / File */}
              <div className="rounded-2xl border border-border bg-muted/20 p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold text-foreground">Uploaded Bill</span>
                </div>

                {viewingBill.attachment_data_url ? (
                  viewingBill.attachment_data_url.startsWith('data:image/') ? (
                    <img
                      src={viewingBill.attachment_data_url}
                      alt={formatBillNoLabel(viewingBill.bill_no)}
                      className="w-full max-h-[480px] object-contain rounded-xl border border-border bg-white"
                    />
                  ) : (
                    <div className="p-4 rounded-xl bg-card border border-border flex items-center justify-between">
                      <span className="font-semibold text-foreground">
                        {viewingBill.attachment_name || 'Uploaded Bill File'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDownloadUploadedBill(viewingBill)}
                        className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  )
                ) : (
                  <div className="py-8 text-center text-muted-foreground">
                    No bill image uploaded yet. Use Edit to upload or snap a photo.
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-border flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setViewingBill(null)}
                className="px-4 py-2 rounded-xl border border-border font-semibold text-xs cursor-pointer"
              >
                Close
              </button>
              {viewingBill.attachment_data_url && (
                <button
                  type="button"
                  onClick={() => handleDownloadUploadedBill(viewingBill)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Bill</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: BULK VOUCHER PRINT (2 OR 3 VOUCHERS PER PAGE)                  */}
      {/* ===================================================================== */}
      {isBulkPrintOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-50"
          onClick={() => setIsBulkPrintOpen(false)}
        >
          <div
            className="bg-card border border-border rounded-3xl max-w-2xl w-full p-6 shadow-2xl max-h-[90vh] flex flex-col space-y-4 animate-in fade-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-border shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                  <Printer className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-foreground">
                    Bulk Voucher Print
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Select vouchers and choose 2 or 3 vouchers per A4 page
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkPrintOpen(false)}
                className="p-1.5 rounded-xl hover:bg-muted text-muted-foreground cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Per-Page Layout Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/30 border border-border rounded-2xl p-3.5 text-xs shrink-0">
              <span className="font-bold text-foreground">Vouchers per Page:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBulkPerPage(2)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-xl font-bold border transition-all cursor-pointer',
                    bulkPerPage === 2
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-background text-foreground border-border hover:bg-muted'
                  )}
                >
                  2 Vouchers / Page
                </button>
                <button
                  type="button"
                  onClick={() => setBulkPerPage(3)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-xl font-bold border transition-all cursor-pointer',
                    bulkPerPage === 3
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-background text-foreground border-border hover:bg-muted'
                  )}
                >
                  3 Vouchers / Page
                </button>
              </div>
            </div>

            {/* Select All / Counter */}
            {(() => {
              const allVouchers = billsVouchers.filter((r) => r.record_type === 'voucher');
              const allSelected = allVouchers.length > 0 && selectedBulkVoucherIds.length === allVouchers.length;
              return (
                <>
                  <div className="flex items-center justify-between text-xs px-1 shrink-0">
                    <span className="font-semibold text-muted-foreground">
                      {selectedBulkVoucherIds.length} of {allVouchers.length} vouchers selected
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedBulkVoucherIds(allSelected ? [] : allVouchers.map((v) => v.id))}
                        className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline cursor-pointer"
                      >
                        {allSelected ? 'Clear All' : 'Select All'}
                      </button>
                    </div>
                  </div>

                  <div className="overflow-y-auto flex-1 pr-1 space-y-2">
                    {allVouchers.map((v) => {
                      const checked = selectedBulkVoucherIds.includes(v.id);
                      return (
                        <label
                          key={v.id}
                          className={cn(
                            'flex items-center justify-between gap-3 p-3 rounded-2xl border cursor-pointer transition-all text-xs',
                            checked
                              ? 'bg-indigo-500/10 border-indigo-500/40'
                              : 'bg-card border-border hover:bg-muted/40'
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedBulkVoucherIds((prev) => [...prev, v.id]);
                                } else {
                                  setSelectedBulkVoucherIds((prev) => prev.filter((id) => id !== v.id));
                                }
                              }}
                              className="h-4 w-4 accent-indigo-600 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-extrabold text-foreground truncate">
                                {formatBillNoLabel(v.bill_no)} — {v.account}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                Date: {v.date} · {v.items?.length || 0} item(s)
                              </div>
                            </div>
                          </div>
                          <span className="font-mono font-extrabold text-foreground shrink-0">
                            ₹{Number(v.net_total || 0).toLocaleString('en-IN')}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t border-border flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsBulkPrintOpen(false)}
                      className="px-4 py-2 rounded-xl border border-border text-xs font-bold hover:bg-muted cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={selectedBulkVoucherIds.length === 0}
                      onClick={() => {
                        const selected = allVouchers.filter((v) =>
                          selectedBulkVoucherIds.includes(v.id)
                        );
                        exportBulkVouchersPdf(selected, bulkPerPage);
                        setIsBulkPrintOpen(false);
                      }}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Printer className="h-4 w-4" />
                      <span>
                        Print {selectedBulkVoucherIds.length} Voucher{selectedBulkVoucherIds.length === 1 ? '' : 's'} ({bulkPerPage}/Page)
                      </span>
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* 2-Step Delete Modal */}
      {deletingRecord && (
        <TwoStepDeleteModal
          isOpen={Boolean(deletingRecord)}
          title={`Delete ${deletingRecord.record_type === 'voucher' ? 'Voucher' : 'Bill'}`}
          itemTitle={`${formatBillNoLabel(deletingRecord.bill_no)} — ${deletingRecord.account}`}
          itemDetails={`Date: ${deletingRecord.date} · Total: ₹${Number(deletingRecord.net_total || 0).toLocaleString('en-IN')}`}
          onClose={() => setDeletingRecord(null)}
          onConfirmDelete={async () => {
            await deleteBillVoucher(deletingRecord.id);
            showBanner('success', `Deleted ${deletingRecord.record_type === 'voucher' ? 'Voucher' : 'Bill'} (${formatBillNoLabel(deletingRecord.bill_no)}).`);
            setDeletingRecord(null);
          }}
        />
      )}
    </div>
  );
}
