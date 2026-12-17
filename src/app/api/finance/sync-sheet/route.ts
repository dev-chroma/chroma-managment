import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://jvylhtbypldyttspkdal.supabase.co';
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Q4fHWUSyInCkrEMbqGlQDg_7kVRD-hB';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const DEFAULT_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbyzFqYtzycRHqWs2D5mzcA--yzPKLo4G9nafoxbM_epfQyXmn9kQJUENhWx2V1vE7UY/exec';
const DEFAULT_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1564XeP3YF0o7KzM26-QQjamjNal19tL-hl_nSFv0p9M/edit?pli=1&gid=1406636620#gid=1406636620';

const DEFAULT_LEDGER_TAB = 'Income & Expense';
const DEFAULT_SS1_TAB = 'SS1 (250)';
const DEFAULT_SS2_TAB = 'SS2 (250)';
const DEFAULT_DEBT_TAB = 'Debt';
const TARGET_DRIVE_FOLDER_ID = '1tdLOSg4uDgDdD99Y3cgkdVMVs163ErDS';

function makeDeterministicUuid(seed: string): string {
  const hash = crypto.createHash('md5').update(seed).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function extractSpreadsheetId(sheetUrl?: string): string | null {
  if (!sheetUrl) return null;
  const match = String(sheetUrl).match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match && match[1] ? match[1] : null;
}

function formatSheetDate(val: any, fallbackDate?: string): string {
  if (val === undefined || val === null || String(val).trim() === '') {
    return fallbackDate || new Date().toISOString().split('T')[0];
  }
  const str = String(val).trim();
  if (str.includes('T') && !isNaN(Date.parse(str))) {
    const d = new Date(str);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(d);
    const day = parts.find((p) => p.type === 'day')?.value || '01';
    const month = parts.find((p) => p.type === 'month')?.value || '01';
    const year = parts.find((p) => p.type === 'year')?.value || '2026';
    return `${day}-${month}-${year}`;
  }
  return str;
}

function parseNumericCell(val: any): number | null {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const cleaned = String(val).replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
}

function normalizeHeader(h: any): string {
  return String(h || '').toLowerCase().replace(/[\s_.\-/()]/g, '');
}

function parseLedger2DArray(rawData: any[][]) {
  if (!Array.isArray(rawData) || rawData.length === 0) return [];

  // Auto-detect header row (handles Google Sheets Tables where Row 1 may be a table title or header)
  let headerIdx = -1;
  for (let i = 0; i < Math.min(rawData.length, 6); i++) {
    const norm = (rawData[i] || []).map(normalizeHeader);
    if (
      (norm.includes('item') || norm.includes('particulars') || norm.includes('description')) &&
      (norm.includes('credit') || norm.includes('debit') || norm.includes('income') || norm.includes('expense'))
    ) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) headerIdx = 0;

  const headerRow = (rawData[headerIdx] || []).map(normalizeHeader);
  const dataRows = rawData.slice(headerIdx + 1);

  let lastKnownDate = new Date().toISOString().split('T')[0];
  const parsed: any[] = [];

  dataRows.forEach((rowArr: any[], idx: number) => {
    const rowMap: Record<string, any> = {};
    headerRow.forEach((key, colIdx) => {
      if (key) rowMap[key] = rowArr[colIdx] !== undefined ? rowArr[colIdx] : '';
    });

    const item = String(rowMap['item'] || rowMap['particulars'] || rowMap['description'] || '').trim();
    const credit = parseNumericCell(rowMap['credit'] ?? rowMap['income']);
    const debit = parseNumericCell(rowMap['debit'] ?? rowMap['expense']);
    const remark = String(rowMap['remark'] || rowMap['remarks'] || rowMap['note'] || '').trim();

    // Skip blank rows or summary/total rows
    const itemLower = item.toLowerCase();
    if (!item && credit === null && debit === null) return;
    if (itemLower === 'total' || itemLower === 'grand total' || itemLower === 'balance' || itemLower === 'net balance') return;

    const serialNoRaw = rowMap['no'] ?? rowMap['sno'] ?? rowMap['serial'] ?? rowMap['n'] ?? '';
    const serial_no = String(serialNoRaw).trim() !== '' ? parseInt(String(serialNoRaw), 10) || null : null;

    const billNoRaw =
      rowMap['billno'] ??
      rowMap['bill_no'] ??
      rowMap['billid'] ??
      rowMap['bill'] ??
      rowMap['voucherno'] ??
      '';
    const bill_no = String(billNoRaw).trim() || null;

    const rawDate = rowMap['date'] ?? rowMap['dated'] ?? '';
    const date = formatSheetDate(rawDate, lastKnownDate);
    if (String(rawDate).trim() !== '') {
      lastKnownDate = date;
    }

    let category = 'General';
    if (itemLower.includes('fund') || itemLower.includes('donation')) category = 'Student Donations';
    else if (itemLower.includes('print') || itemLower.includes('ledger') || itemLower.includes('seal')) category = 'Stationery & Print';
    else if (itemLower.includes('ads') || itemLower.includes('meta')) category = 'Marketing & Ads';
    else if (itemLower.includes('godaddy') || itemLower.includes('goddady') || itemLower.includes('domain') || itemLower.includes('subscription')) category = 'Subscriptions';
    else if (itemLower.includes('author') || itemLower.includes('payment')) category = 'Author Honorarium';
    else if (itemLower.includes('travel')) category = 'Travel & Conveyance';
    else if (itemLower.includes('drink') || itemLower.includes('meeting')) category = 'Hospitality';

    let payment_mode: 'Cash' | 'Fampay' | 'Bank' | 'UPI' | 'Other' = 'Cash';
    const remarkLower = remark.toLowerCase();
    if (remarkLower.includes('fampay')) payment_mode = 'Fampay';
    else if (remarkLower.includes('upi') || remarkLower.includes('gpay')) payment_mode = 'UPI';
    else if (remarkLower.includes('bank') || remarkLower.includes('transfer')) payment_mode = 'Bank';
    else if (remarkLower.includes('cash')) payment_mode = 'Cash';

    parsed.push({
      id: makeDeterministicUuid(`ledger-${idx + 1}-${serial_no || 'sub'}-${date}-${item}`),
      serial_no,
      bill_no,
      date,
      item: item || `Entry #${idx + 1}`,
      credit,
      debit,
      remark: remark || null,
      category,
      payment_mode,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  });

  return parsed;
}

function parseStudents2DArray(rawData: any[][], sheetKey: 'SS1' | 'SS2') {
  if (!Array.isArray(rawData) || rawData.length === 0) return [];

  let headerIdx = -1;
  for (let i = 0; i < Math.min(rawData.length, 6); i++) {
    const norm = (rawData[i] || []).map(normalizeHeader);
    if (norm.includes('name') || norm.includes('adno') || norm.includes('admissionno') || norm.includes('studentname')) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) return [];

  const headerRow = (rawData[headerIdx] || []).map(normalizeHeader);
  const dataRows = rawData.slice(headerIdx + 1);
  const parsed: any[] = [];

  dataRows.forEach((rowArr: any[], idx: number) => {
    const rowMap: Record<string, any> = {};
    headerRow.forEach((key, colIdx) => {
      if (key) rowMap[key] = rowArr[colIdx] !== undefined ? rowArr[colIdx] : '';
    });

    const student_name = String(rowMap['name'] || rowMap['studentname'] || '').trim();
    const adRaw = rowMap['adno'] ?? rowMap['admissionno'] ?? rowMap['ad'] ?? '';
    const admission_no = String(adRaw).trim();

    // Skip empty rows or bottom Total/Summary rows
    const noStrLower = String(rowMap['no'] ?? rowMap['sno'] ?? '').trim().toLowerCase();
    const nameLower = student_name.toLowerCase();
    if (!student_name && !admission_no) return;
    if (
      noStrLower.includes('total') ||
      nameLower === 'total' ||
      nameLower === 'grand total' ||
      nameLower === 'summary' ||
      admission_no.toLowerCase() === 'total'
    ) return;

    const noRaw = rowMap['no'] ?? rowMap['sno'] ?? rowMap['serial'] ?? idx + 1;
    const serial_no = parseInt(String(noRaw), 10) || parsed.length + 1;

    const amtParsed = parseNumericCell(rowMap['amount'] ?? rowMap['pledged']);
    const pledged_amount = amtParsed !== null && amtParsed > 0 ? amtParsed : 250;

    const paidParsed = parseNumericCell(rowMap['paid'] ?? rowMap['collected']);
    const collected_amount = paidParsed !== null && paidParsed >= 0 ? paidParsed : 0;

    // Respect exact calculation: Balance = max(0, Amount - Paid)
    const balance = Math.max(0, pledged_amount - collected_amount);

    const statusColRaw = String(rowMap['status'] || rowMap['additionstatus'] || '').trim().toLowerCase();
    const addition_status: 'Added' | 'Not Added' =
      statusColRaw.includes('not') || statusColRaw === 'not added' ? 'Not Added' : 'Added';

    const status: 'paid' | 'partial' | 'pending' =
      collected_amount >= pledged_amount
        ? 'paid'
        : collected_amount > 0
        ? 'partial'
        : 'pending';

    parsed.push({
      id: makeDeterministicUuid(`donation-${sheetKey}-${admission_no || serial_no}-${student_name.toLowerCase()}`),
      serial_no,
      admission_no,
      student_name,
      student_id: admission_no ? `AD-${admission_no}` : null,
      sheet_name: sheetKey,
      batch_or_class: `${sheetKey} Batch`,
      pledged_amount,
      collected_amount,
      balance,
      addition_status,
      status,
      payment_mode: collected_amount > 0 ? 'Cash' : null,
      receipt_no: collected_amount > 0 ? `REC-${sheetKey}-${admission_no || serial_no}` : null,
      date: new Date().toISOString().split('T')[0],
      remarks: addition_status === 'Not Added' ? 'Pending addition to ledger' : 'Synced from Google Sheet',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  });

  return parsed;
}

function parseDebt2DArray(rawData: any[][]) {
  if (!Array.isArray(rawData) || rawData.length === 0) return [];

  let headerIdx = -1;
  for (let i = 0; i < Math.min(rawData.length, 6); i++) {
    const norm = (rawData[i] || []).map(normalizeHeader);
    if (norm.includes('name') && (norm.includes('amount') || norm.includes('status') || norm.includes('type'))) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) headerIdx = 0;

  const headerRow = (rawData[headerIdx] || []).map(normalizeHeader);
  const dataRows = rawData.slice(headerIdx + 1);
  const parsed: any[] = [];

  dataRows.forEach((rowArr: any[], idx: number) => {
    const rowMap: Record<string, any> = {};
    headerRow.forEach((key, colIdx) => {
      if (key) rowMap[key] = rowArr[colIdx] !== undefined ? rowArr[colIdx] : '';
    });

    const name = String(rowMap['name'] || rowMap['person'] || '').trim();
    const noStrLower = String(rowMap['no'] ?? rowMap['sno'] ?? '').trim().toLowerCase();
    const nameLower = name.toLowerCase();

    if (!name) return;
    if (noStrLower.includes('total') || nameLower === 'total' || nameLower === 'grand total' || nameLower === 'summary') return;

    const noRaw = rowMap['no'] ?? rowMap['sno'] ?? rowMap['serial'] ?? idx + 1;
    const serial_no = parseInt(String(noRaw), 10) || parsed.length + 1;

    const rawType = String(rowMap['type'] || rowMap['category'] || '').trim();
    const type = rawType || 'Uncategorized';

    const amountParsed = parseNumericCell(rowMap['amount']);
    const amount = amountParsed !== null && amountParsed >= 0 ? amountParsed : 0;

    const paidParsed = parseNumericCell(rowMap['paid']);
    const paid = paidParsed !== null && paidParsed >= 0 ? paidParsed : 0;

    const balance = Math.max(0, amount - paid);

    const statusRaw = String(rowMap['status'] || '').trim().toLowerCase();
    const status: 'Debt' | 'Credit' = statusRaw.includes('credit') ? 'Credit' : 'Debt';

    parsed.push({
      id: makeDeterministicUuid(`debt-${serial_no}-${nameLower}-${type.toLowerCase()}-${status}`),
      serial_no,
      name,
      type,
      amount,
      paid,
      balance,
      status,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  });

  return parsed;
}

async function fetchGvizCsvAs2DArray(spreadsheetId: string, tabCandidates: string[]): Promise<{ rows: any[][]; matchedTab: string } | null> {
  for (const tabName of tabCandidates) {
    if (!tabName) continue;
    try {
      const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabName)}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'text/csv,text/plain,*/*',
        },
        redirect: 'follow',
      });
      if (!res.ok) continue;
      const text = await res.text();
      // Google returns HTML login page if sheet is private
      if (!text || text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) continue;

      const wb = XLSX.read(text, { type: 'string' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) continue;
      const ws = wb.Sheets[firstSheet];
      const matrix = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' });
      if (Array.isArray(matrix) && matrix.length > 1) {
        return { rows: matrix, matchedTab: tabName };
      }
    } catch {
      continue;
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const {
      action = 'pull',
      sheetUrl = DEFAULT_SHEET_URL,
      webhookUrl,
      ledgerSheetName = DEFAULT_LEDGER_TAB,
      ss1SheetName = DEFAULT_SS1_TAB,
      ss2SheetName = DEFAULT_SS2_TAB,
      debtSheetName = DEFAULT_DEBT_TAB,
      rows = [],
    } = body;

    const targetWebhook =
      webhookUrl !== undefined && String(webhookUrl).trim() !== ''
        ? String(webhookUrl).trim()
        : DEFAULT_WEBHOOK_URL;
    const targetSheetUrl = sheetUrl || DEFAULT_SHEET_URL;

    // 0. GOOGLE DRIVE BILLS INTEGRATION (via Apps Script DriveApp)
    if (action === 'save_bill_to_drive') {
      if (!targetWebhook) {
        return NextResponse.json({ success: false, error: 'No Google Apps Script Webhook URL configured.' }, { status: 400 });
      }
      try {
        const res = await fetch(targetWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'save_bill_to_drive',
            billNo: body.billNo || '',
            fileName: body.fileName || `Bill-${body.billNo || '01'}.png`,
            mimeType: body.mimeType || 'image/png',
            base64Data: body.base64Data || '',
            account: body.account || '',
            date: body.date || '',
            folderId: body.folderId || TARGET_DRIVE_FOLDER_ID,
            folderName: body.folderName || 'ChromaDiaries Bills',
          }),
          redirect: 'follow',
        });
        const resText = await res.text();
        let parsedJson: any = null;
        try {
          parsedJson = JSON.parse(resText);
        } catch {}

        if (parsedJson && parsedJson.fileUrl) {
          return NextResponse.json({
            success: true,
            fileId: parsedJson.fileId || null,
            fileUrl: parsedJson.fileUrl,
            fileName: parsedJson.fileName || body.fileName,
            folderName: parsedJson.folderName || 'ChromaDiaries Bills',
            savedAt: parsedJson.savedAt || new Date().toISOString(),
          });
        }
        return NextResponse.json(
          {
            success: false,
            needsScriptUpdate: true,
            error:
              parsedJson?.error ||
              'Apps Script did not return a Google Drive file URL. Click "Link Sheet / Script" to copy & re-deploy the updated Apps Script with Drive support.',
          },
          { status: 400 }
        );
      } catch (err: any) {
        return NextResponse.json({ success: false, error: 'Failed to save bill to Google Drive: ' + err.message }, { status: 500 });
      }
    }

    if (action === 'list_drive_bills') {
      if (!targetWebhook) {
        return NextResponse.json({ success: false, error: 'No Google Apps Script Webhook URL configured.' }, { status: 400 });
      }
      try {
        const res = await fetch(
          `${targetWebhook}?action=list_drive_bills&folderId=${encodeURIComponent(TARGET_DRIVE_FOLDER_ID)}`,
          {
            method: 'GET',
            headers: { Accept: 'application/json,text/plain,*/*' },
            redirect: 'follow',
          }
        );
        const resText = await res.text();
        let parsedJson: any = null;
        try {
          parsedJson = JSON.parse(resText);
        } catch {}

        if (parsedJson && Array.isArray(parsedJson.files)) {
          return NextResponse.json({
            success: true,
            files: parsedJson.files,
            folderName: parsedJson.folderName || 'ChromaDiaries Bills',
          });
        }
        return NextResponse.json(
          {
            success: false,
            needsScriptUpdate: true,
            error:
              parsedJson?.error ||
              'Apps Script could not list Google Drive bills yet. Re-deploy the updated Apps Script from "Link Sheet / Script".',
          },
          { status: 400 }
        );
      } catch (err: any) {
        return NextResponse.json({ success: false, error: 'Failed to fetch Drive bills: ' + err.message }, { status: 500 });
      }
    }

    if (action === 'retrieve_bill_from_drive') {
      if (!targetWebhook) {
        return NextResponse.json({ success: false, error: 'No Google Apps Script Webhook URL configured.' }, { status: 400 });
      }
      const fileId = String(body.fileId || '').trim();
      if (!fileId) {
        return NextResponse.json({ success: false, error: 'Missing Google Drive fileId.' }, { status: 400 });
      }
      try {
        const res = await fetch(
          `${targetWebhook}?action=retrieve_bill_from_drive&fileId=${encodeURIComponent(fileId)}`,
          {
            method: 'GET',
            headers: { Accept: 'application/json,text/plain,*/*' },
            redirect: 'follow',
          }
        );
        const resText = await res.text();
        let parsedJson: any = null;
        try {
          parsedJson = JSON.parse(resText);
        } catch {}

        if (parsedJson && parsedJson.success && parsedJson.dataUrl) {
          return NextResponse.json(parsedJson);
        }
        return NextResponse.json(
          {
            success: false,
            needsScriptUpdate: true,
            error: parsedJson?.error || 'Could not retrieve file content from Google Drive.',
          },
          { status: 400 }
        );
      } catch (err: any) {
        return NextResponse.json({ success: false, error: 'Failed to retrieve file from Drive: ' + err.message }, { status: 500 });
      }
    }

    // 1. PUSH LEDGER TO GOOGLE APPS SCRIPT WEBHOOK
    if (action === 'push') {
      if (!targetWebhook) {
        return NextResponse.json({ success: false, error: 'No Google Apps Script Webhook URL configured.' }, { status: 400 });
      }
      try {
        const res = await fetch(targetWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync_all',
            sheet: ledgerSheetName || DEFAULT_LEDGER_TAB,
            rows,
          }),
          redirect: 'follow',
        });
        const resText = await res.text();
        return NextResponse.json({ success: true, message: 'Ledger pushed to Google Sheets successfully.', details: resText });
      } catch (err: any) {
        return NextResponse.json({ success: false, error: 'Failed to push to Webhook: ' + err.message }, { status: 500 });
      }
    }

    if (action === 'update_ledger') {
      if (!targetWebhook) {
        return NextResponse.json({ success: false, error: 'No Google Apps Script Webhook URL configured.' }, { status: 400 });
      }
      try {
        const res = await fetch(targetWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_ledger',
            sheet: ledgerSheetName || DEFAULT_LEDGER_TAB,
            prevEntry: body.prevEntry || null,
            entry: body.entry || {},
          }),
          redirect: 'follow',
        });
        const resText = await res.text();
        return NextResponse.json({ success: true, message: 'Ledger entry updated in Google Sheet.', details: resText });
      } catch (err: any) {
        return NextResponse.json({ success: false, error: 'Failed to update ledger in sheet: ' + err.message }, { status: 500 });
      }
    }

    if (action === 'delete_ledger') {
      if (!targetWebhook) {
        return NextResponse.json({ success: false, error: 'No Google Apps Script Webhook URL configured.' }, { status: 400 });
      }
      try {
        const res = await fetch(targetWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'delete_ledger',
            sheet: ledgerSheetName || DEFAULT_LEDGER_TAB,
            entry: body.entry || {},
          }),
          redirect: 'follow',
        });
        const resText = await res.text();
        return NextResponse.json({ success: true, message: 'Ledger entry deleted from Google Sheet.', details: resText });
      } catch (err: any) {
        return NextResponse.json({ success: false, error: 'Failed to delete ledger from sheet: ' + err.message }, { status: 500 });
      }
    }

    if (action === 'push_student') {
      if (!targetWebhook) {
        return NextResponse.json({ success: false, error: 'No Google Apps Script Webhook URL configured.' }, { status: 400 });
      }
      try {
        const student = body.student || {};
        const sheetKey = body.sheet || student.sheet_name || 'SS1';
        const targetTabName = sheetKey === 'SS2' ? (ss2SheetName || DEFAULT_SS2_TAB) : (ss1SheetName || DEFAULT_SS1_TAB);
        const pledged = Number(student.pledged_amount) || 250;
        const paid = Number(student.collected_amount) || 0;
        const balance = Math.max(0, pledged - paid);

        const row = [
          student.serial_no || '',
          student.admission_no || '',
          student.student_name || '',
          pledged,
          paid > 0 ? paid : '',
          balance,
        ];

        const res = await fetch(targetWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'push_student',
            sheet: targetTabName,
            sheetKey,
            student,
            row,
            adNo: student.admission_no,
            name: student.student_name,
            amount: pledged,
            paid,
            balance,
            status: student.addition_status || 'Added',
          }),
          redirect: 'follow',
        });
        const resText = await res.text();
        return NextResponse.json({ success: true, message: `Student pushed to Google Sheet tab ${targetTabName}.`, details: resText });
      } catch (err: any) {
        return NextResponse.json({ success: false, error: 'Failed to push student: ' + err.message }, { status: 500 });
      }
    }

    if (action === 'push_debt') {
      if (!targetWebhook) {
        return NextResponse.json({ success: false, error: 'No Google Apps Script Webhook URL configured.' }, { status: 400 });
      }
      try {
        const debt = body.debt || {};
        const amount = Math.max(0, Number(debt.amount) || 0);
        const paid = Math.max(0, Number(debt.paid) || 0);
        const balance = Math.max(0, amount - paid);
        const targetTab = body.sheet || debtSheetName || DEFAULT_DEBT_TAB;

        const res = await fetch(targetWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'push_debt',
            sheet: targetTab,
            debt: {
              ...debt,
              type: debt.type === 'Uncategorized' ? '' : (debt.type || ''),
              amount,
              paid,
              balance,
              status: debt.status === 'Credit' ? 'Credit' : 'Debt',
            },
          }),
          redirect: 'follow',
        });
        const resText = await res.text();
        return NextResponse.json({ success: true, message: `Saved to Google Sheet tab ${targetTab}.`, details: resText });
      } catch (err: any) {
        return NextResponse.json({ success: false, error: 'Failed to save debt to sheet: ' + err.message }, { status: 500 });
      }
    }

    if (action === 'delete_debt') {
      if (!targetWebhook) {
        return NextResponse.json({ success: false, error: 'No Google Apps Script Webhook URL configured.' }, { status: 400 });
      }
      try {
        const targetTab = body.sheet || debtSheetName || DEFAULT_DEBT_TAB;
        const res = await fetch(targetWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'delete_debt',
            sheet: targetTab,
            debt: body.debt || {},
          }),
          redirect: 'follow',
        });
        const resText = await res.text();
        return NextResponse.json({ success: true, message: `Removed from Google Sheet tab ${targetTab}.`, details: resText });
      } catch (err: any) {
        return NextResponse.json({ success: false, error: 'Failed to delete debt from sheet: ' + err.message }, { status: 500 });
      }
    }

    if (action === 'sync_debts') {
      if (!targetWebhook) {
        return NextResponse.json({ success: false, error: 'No Google Apps Script Webhook URL configured.' }, { status: 400 });
      }
      try {
        const targetTab = body.sheet || debtSheetName || DEFAULT_DEBT_TAB;
        const debts = Array.isArray(body.debts)
          ? body.debts.map((d: any) => ({
              ...d,
              type: d.type === 'Uncategorized' ? '' : (d.type || ''),
              amount: Math.max(0, Number(d.amount) || 0),
              paid: Math.max(0, Number(d.paid) || 0),
              balance: Math.max(0, (Number(d.amount) || 0) - (Number(d.paid) || 0)),
              status: d.status === 'Credit' ? 'Credit' : 'Debt',
            }))
          : [];
        const res = await fetch(targetWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync_debts',
            sheet: targetTab,
            debts,
          }),
          redirect: 'follow',
        });
        const resText = await res.text();
        return NextResponse.json({ success: true, message: `Pushed ${debts.length} debt/credit rows to Google Sheet tab ${targetTab}.`, details: resText });
      } catch (err: any) {
        return NextResponse.json({ success: false, error: 'Failed to push debts to sheet: ' + err.message }, { status: 500 });
      }
    }

    if (action === 'sync_student_donations' || action === 'sync_all_students') {
      if (!targetWebhook) {
        return NextResponse.json({ success: false, error: 'No Google Apps Script Webhook URL configured. Deploy the Apps Script in your Google Sheet to enable pushing data.' }, { status: 400 });
      }
      try {
        const sheetKey = body.sheet || 'SS1';
        const targetTabName = sheetKey === 'SS2' ? (ss2SheetName || DEFAULT_SS2_TAB) : (ss1SheetName || DEFAULT_SS1_TAB);
        const res = await fetch(targetWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync_student_donations',
            sheet: targetTabName,
            sheetKey,
            students: body.students || [],
          }),
          redirect: 'follow',
        });
        const resText = await res.text();
        return NextResponse.json({ success: true, message: `Student donations pushed to Google Sheet tab ${targetTabName}.`, details: resText });
      } catch (err: any) {
        return NextResponse.json({ success: false, error: 'Failed to push student donations: ' + err.message }, { status: 500 });
      }
    }

    // 2. PULL LEDGER: Try Apps Script Webhook first if provided
    if (targetWebhook) {
      try {
        const tabParam = encodeURIComponent(ledgerSheetName || DEFAULT_LEDGER_TAB);
        const webhookRes = await fetch(`${targetWebhook}?sheet=${tabParam}`, {
          method: 'GET',
          headers: { Accept: 'application/json,text/plain,*/*' },
          redirect: 'follow',
        });

        if (webhookRes.ok) {
          const text = await webhookRes.text();
          if (text.trim().startsWith('[')) {
            const rawData = JSON.parse(text);
            const parsed = parseLedger2DArray(rawData);
            if (parsed.length > 0) {
              return NextResponse.json({
                success: true,
                count: parsed.length,
                rows: parsed,
                syncedAt: new Date().toISOString(),
                source: 'apps_script_webhook',
              });
            }
          }
        }
      } catch (webhookErr) {
        console.warn('Webhook GET failed for ledger, trying Google Sheet CSV export:', webhookErr);
      }
    }

    // 3. FALLBACK: Pull directly from Google Sheet by tab name via gviz CSV (supports "Income & Expense", "Income and Expense", "Main")
    const spreadsheetId = extractSpreadsheetId(targetSheetUrl);
    if (spreadsheetId) {
      const gvizResult = await fetchGvizCsvAs2DArray(spreadsheetId, [
        ledgerSheetName,
        'Income & Expense',
        'Income and Expense',
        'Main',
      ]);
      if (gvizResult) {
        const parsed = parseLedger2DArray(gvizResult.rows);
        if (parsed.length > 0) {
          return NextResponse.json({
            success: true,
            count: parsed.length,
            rows: parsed,
            matchedTab: gvizResult.matchedTab,
            syncedAt: new Date().toISOString(),
            source: 'google_sheet_gviz',
          });
        }
      }
    }

    return NextResponse.json(
      {
        success: false,
        error: `Could not read tab "${ledgerSheetName}" from Google Sheet. Make sure either: (1) Sheet sharing is set to "Anyone with the link can view", or (2) You deployed the Apps Script Web App URL in Link Google Sheet settings.`,
      },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: 'Server error syncing sheet: ' + err.message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const sheetParam = searchParams.get('sheet') || 'Main';
    const customTabName = searchParams.get('tabName') || '';
    const sheetUrl = searchParams.get('sheetUrl') || DEFAULT_SHEET_URL;
    const webhookParam = searchParams.get('webhookUrl');
    const targetWebhook = webhookParam !== null ? webhookParam.trim() : DEFAULT_WEBHOOK_URL;

    if (sheetParam.toLowerCase() === 'debt') {
      const tabCandidates = Array.from(new Set([customTabName, DEFAULT_DEBT_TAB, 'Debts', 'Debt & Credit'].filter(Boolean)));

      if (targetWebhook) {
        for (const tabName of tabCandidates) {
          try {
            const webhookRes = await fetch(`${targetWebhook}?sheet=${encodeURIComponent(tabName)}`, {
              method: 'GET',
              headers: { Accept: 'application/json,text/plain,*/*' },
              redirect: 'follow',
            });
            if (webhookRes.ok) {
              const text = await webhookRes.text();
              if (text.trim().startsWith('[')) {
                const rawData = JSON.parse(text);
                const parsedDebts = parseDebt2DArray(rawData);
                if (parsedDebts.length > 0 || (Array.isArray(rawData) && rawData.length >= 1)) {
                  return NextResponse.json({
                    success: true,
                    sheet: 'Debt',
                    matchedTab: tabName,
                    count: parsedDebts.length,
                    debts: parsedDebts,
                    syncedAt: new Date().toISOString(),
                    source: 'webhook_live',
                  });
                }
              }
            }
          } catch (err) {
            console.warn(`Webhook pull for ${tabName} failed:`, err);
          }
        }
      }

      const spreadsheetId = extractSpreadsheetId(sheetUrl);
      if (spreadsheetId) {
        const gvizResult = await fetchGvizCsvAs2DArray(spreadsheetId, tabCandidates);
        if (gvizResult) {
          const parsedDebts = parseDebt2DArray(gvizResult.rows);
          return NextResponse.json({
            success: true,
            sheet: 'Debt',
            matchedTab: gvizResult.matchedTab,
            count: parsedDebts.length,
            debts: parsedDebts,
            syncedAt: new Date().toISOString(),
            source: 'google_sheet_gviz',
          });
        }
      }

      return NextResponse.json(
        {
          success: false,
          sheet: 'Debt',
          error: `Could not read "${customTabName || DEFAULT_DEBT_TAB}" tab from Google Sheet.`,
        },
        { status: 400 }
      );
    }

    if (sheetParam === 'SS1' || sheetParam === 'SS2') {
      const sheetKey: 'SS1' | 'SS2' = sheetParam;
      const defaultTab = sheetKey === 'SS1' ? DEFAULT_SS1_TAB : DEFAULT_SS2_TAB;
      const tabCandidates = Array.from(new Set([customTabName, defaultTab, sheetKey].filter(Boolean)));

      // 1. Try Apps Script Webhook first if configured
      if (targetWebhook) {
        for (const tabName of tabCandidates) {
          try {
            const webhookRes = await fetch(`${targetWebhook}?sheet=${encodeURIComponent(tabName)}`, {
              method: 'GET',
              headers: { Accept: 'application/json,text/plain,*/*' },
              redirect: 'follow',
            });
            if (webhookRes.ok) {
              const text = await webhookRes.text();
              if (text.trim().startsWith('[')) {
                const rawData = JSON.parse(text);
                const parsedStudents = parseStudents2DArray(rawData, sheetKey);
                if (parsedStudents.length > 0) {
                  // Mirror to Supabase in background without blocking the API response
                  void supabase
                    .from('student_donations')
                    .upsert(parsedStudents, { onConflict: 'id' })
                    .then(({ error: insErr }) => {
                      if (insErr) console.error('Supabase student_donations upsert error:', insErr);
                    });
                  return NextResponse.json({
                    success: true,
                    sheet: sheetKey,
                    matchedTab: tabName,
                    count: parsedStudents.length,
                    students: parsedStudents,
                    syncedAt: new Date().toISOString(),
                    source: 'webhook_live',
                  });
                }
              }
            }
          } catch (webhookErr) {
            console.warn(`Webhook pull for ${tabName} failed:`, webhookErr);
          }
        }
      }

      // 2. Try Google Sheet direct gviz CSV by tab name ("SS1 (250)" / "SS2 (250)")
      const spreadsheetId = extractSpreadsheetId(sheetUrl);
      if (spreadsheetId) {
        const gvizResult = await fetchGvizCsvAs2DArray(spreadsheetId, tabCandidates);
        if (gvizResult) {
          const parsedStudents = parseStudents2DArray(gvizResult.rows, sheetKey);
          if (parsedStudents.length > 0) {
            void supabase
              .from('student_donations')
              .upsert(parsedStudents, { onConflict: 'id' })
              .then(({ error: insErr }) => {
                if (insErr) console.error('Supabase student_donations upsert error:', insErr);
              });
            return NextResponse.json({
              success: true,
              sheet: sheetKey,
              matchedTab: gvizResult.matchedTab,
              count: parsedStudents.length,
              students: parsedStudents,
              syncedAt: new Date().toISOString(),
              source: 'google_sheet_gviz',
            });
          }
        }
      }

      // 3. Fallback to Supabase database records
      try {
        const { data: supaStudents, error: supaErr } = await supabase
          .from('student_donations')
          .select('*')
          .eq('sheet_name', sheetKey)
          .order('serial_no', { ascending: true });

        if (!supaErr && supaStudents && supaStudents.length > 0) {
          return NextResponse.json({
            success: true,
            sheet: sheetKey,
            count: supaStudents.length,
            students: supaStudents,
            syncedAt: new Date().toISOString(),
            source: 'supabase_database',
          });
        }
      } catch (dbErr) {
        console.warn('Supabase read error in route:', dbErr);
      }

      return NextResponse.json(
        {
          success: false,
          sheet: sheetKey,
          error: `Could not read "${defaultTab}" from Google Sheet. Check that the Sheet URL is shared ("Anyone with the link can view") or deploy the Apps Script Web App URL.`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      sheet: sheetParam,
      students: [],
      message: `Sheet ${sheetParam} query ready.`,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: 'Server error: ' + err.message }, { status: 500 });
  }
}
