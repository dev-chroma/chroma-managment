'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useData } from '@/lib/context/data-context';
import { useAuth } from '@/lib/context/auth-context';
import { useFinancialClearance } from '@/lib/services/financial-clearance-service';
import { LedgerEntry, StudentDonation, MoneyHolding, DebtEntry } from '@/types/database';
import {
  exportLedgerToExcel,
  exportLedgerToPdf,
  exportStudentDonationsToExcel,
  exportStudentDonationsToPdf,
  exportSingleStudentReceiptPdf,
  exportAllStudentReceiptsPdf,
  exportDebtsToExcel,
  exportDebtsGroupedByTypePdf,
  exportDebtGroupInvoicePdf,
  exportSingleDebtInvoicePdf,
  exportAllDebtInvoicesPdf,
  exportBillsVouchersToExcel,
} from '@/lib/services/export-service';
import {
  Wallet,
  Landmark,
  FileSpreadsheet,
  Plus,
  Search,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  TrendingUp,
  Download,
  Printer,
  Edit2,
  Trash2,
  RefreshCw,
  ExternalLink,
  Users,
  X,
  CreditCard,
  Banknote,
  ShieldCheck,
  Eye,
  FileText,
  Layers,
  Filter,
  Code,
  Copy,
  Check,
  Scale,
  Receipt,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { TwoStepDeleteModal } from '@/components/common/two-step-delete-modal';
import { BillsVouchersTab, BillsVouchersLaunchRequest, formatBillNoLabel } from '@/components/finance/bills-vouchers-tab';

const FALLBACK_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1564XeP3YF0o7KzM26-QQjamjNal19tL-hl_nSFv0p9M/edit?pli=1&gid=1406636620#gid=1406636620';

const APPS_SCRIPT_CODE = `// ChromaDiaries Financial Multi-Tab Sync Script
// Supports: "Income & Expense" (Ledger Book), "SS1 (250)", "SS2 (250)", and "Debt"
// Automatically ignores other workbook tabs (e.g. Party Fund, Sheet5).

function resolveSheet(ss, requested) {
  var name = String(requested || '').trim();
  if (name) {
    var exact = ss.getSheetByName(name);
    if (exact) return exact;
  }
  var lower = name.toLowerCase();
  if (lower === 'ss1' || lower === 'ss1 (250)') {
    return ss.getSheetByName('SS1 (250)') || ss.getSheetByName('SS1');
  }
  if (lower === 'ss2' || lower === 'ss2 (250)') {
    return ss.getSheetByName('SS2 (250)') || ss.getSheetByName('SS2');
  }
  if (lower === 'debt' || lower === 'debts' || lower === 'debt & credit') {
    return ss.getSheetByName('Debt') || ss.getSheetByName('Debts');
  }
  return (
    ss.getSheetByName('Income & Expense') ||
    ss.getSheetByName('Income and Expense') ||
    ss.getSheetByName('Main') ||
    ss.getActiveSheet()
  );
}

var DEFAULT_BILLS_FOLDER_ID = '1tdLOSg4uDgDdD99Y3cgkdVMVs163ErDS';

function getBillsFolder(folderId) {
  var targetId = String(folderId || DEFAULT_BILLS_FOLDER_ID).trim();
  if (targetId) {
    try {
      return DriveApp.getFolderById(targetId);
    } catch (e) {}
  }
  var folders = DriveApp.getFoldersByName('ChromaDiaries Bills');
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder('ChromaDiaries Bills');
}

function normalizeHeaderName(h) {
  return String(h || '').toLowerCase().replace(/[\\s_.\\-\\/()]/g, '');
}

function hasColumnArrayFormula(sheet, colIdx) {
  if (colIdx === undefined || colIdx < 0) return false;
  var lastR = Math.min(3, Math.max(1, sheet.getLastRow()));
  for (var r = 1; r <= lastR; r++) {
    var f = String(sheet.getRange(r, colIdx + 1).getFormula() || '').toLowerCase();
    if (f.indexOf('arrayformula') >= 0) return true;
  }
  return false;
}

function buildLedgerRowValues(sheet, row, targetRowIndex) {
  var lastCol = Math.max(6, sheet.getLastColumn());
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(normalizeHeaderName);
  var arr = [];
  for (var c = 0; c < headers.length; c++) arr.push('');

  var colMap = {};
  for (var i = 0; i < headers.length; i++) {
    if (headers[i]) colMap[headers[i]] = i;
  }

  var noIdx = colMap['no'] !== undefined ? colMap['no'] : (colMap['sno'] !== undefined ? colMap['sno'] : 0);
  var dateIdx = colMap['date'] !== undefined ? colMap['date'] : 1;
  var itemIdx = colMap['item'] !== undefined ? colMap['item'] : (colMap['particulars'] !== undefined ? colMap['particulars'] : 2);
  var creditIdx = colMap['credit'] !== undefined ? colMap['credit'] : (colMap['income'] !== undefined ? colMap['income'] : 3);
  var debitIdx = colMap['debit'] !== undefined ? colMap['debit'] : (colMap['expense'] !== undefined ? colMap['expense'] : 4);
  var remarkIdx = colMap['remark'] !== undefined ? colMap['remark'] : (colMap['remarks'] !== undefined ? colMap['remarks'] : 5);
  var billIdx = colMap['billno'] !== undefined ? colMap['billno'] : (colMap['billid'] !== undefined ? colMap['billid'] : colMap['bill']);

  arr[noIdx] = row.serial_no || '';
  arr[dateIdx] = row.date || '';
  arr[itemIdx] = row.item || '';
  arr[creditIdx] = row.credit || '';
  arr[debitIdx] = row.debit || '';
  arr[remarkIdx] = row.remark || '';

  if (billIdx !== undefined) {
    var hasArray = hasColumnArrayFormula(sheet, billIdx);
    var existingFormula = targetRowIndex ? String(sheet.getRange(targetRowIndex, billIdx + 1).getFormula() || '') : '';
    if (hasArray || existingFormula) {
      // Preserve sheet formula in Bill.No column
      if (billIdx === arr.length - 1 && !targetRowIndex) {
        arr.pop();
      } else {
        arr[billIdx] = existingFormula || '';
      }
    } else {
      arr[billIdx] = row.bill_no || '';
    }
  }
  return arr;
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';
  if (action === 'list_drive_bills') {
    var folderId = (e && e.parameter && e.parameter.folderId) ? e.parameter.folderId : DEFAULT_BILLS_FOLDER_ID;
    var folder = getBillsFolder(folderId);
    var filesIter = folder.getFiles();
    var files = [];
    while (filesIter.hasNext()) {
      var f = filesIter.next();
      files.push({
        id: f.getId(),
        name: f.getName(),
        url: f.getUrl(),
        mimeType: f.getMimeType(),
        size: f.getSize(),
        updatedAt: f.getLastUpdated().toISOString()
      });
    }
    return ContentService.createTextOutput(JSON.stringify({ success: true, folderName: folder.getName(), files: files }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (action === 'retrieve_bill_from_drive') {
    var fileId = (e && e.parameter && e.parameter.fileId) ? e.parameter.fileId : '';
    var file = DriveApp.getFileById(fileId);
    var blob = file.getBlob();
    var base64 = Utilities.base64Encode(blob.getBytes());
    var mime = blob.getContentType();
    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      fileId: file.getId(),
      fileName: file.getName(),
      mimeType: mime,
      fileUrl: file.getUrl(),
      dataUrl: 'data:' + mime + ';base64,' + base64
    })).setMimeType(ContentService.MimeType.JSON);
  }

  var reqSheet = (e && e.parameter && e.parameter.sheet) ? e.parameter.sheet : 'Income & Expense';
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = resolveSheet(ss, reqSheet);
  if (!sheet) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: 'Sheet not found: ' + reqSheet }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  var data = sheet.getDataRange().getValues();
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function upsertStudentRow(sheet, student) {
  var data = sheet.getDataRange().getValues();
  var adNo = String(student.admission_no || student.adNo || '').trim();
  var name = String(student.student_name || student.name || '').trim();
  var amount = Number(student.pledged_amount !== undefined ? student.pledged_amount : student.amount || 250);
  var paid = Number(student.collected_amount !== undefined ? student.collected_amount : student.paid || 0);
  var balance = Math.max(0, amount - paid);

  var foundRow = -1;
  for (var i = 1; i < data.length; i++) {
    if (adNo && String(data[i][1]).trim() === adNo) {
      foundRow = i + 1;
      break;
    }
  }

  if (foundRow > 0) {
    sheet.getRange(foundRow, 3).setValue(name);
    sheet.getRange(foundRow, 4).setValue(amount);
    sheet.getRange(foundRow, 5).setValue(paid > 0 ? paid : '');
    sheet.getRange(foundRow, 6).setValue(balance);
    return foundRow;
  } else {
    var nextNo = Math.max(1, data.length);
    sheet.appendRow([student.serial_no || nextNo, adNo, name, amount, paid > 0 ? paid : '', balance]);
    return data.length + 1;
  }
}

function upsertDebtRow(sheet, debt) {
  var data = sheet.getDataRange().getValues();
  var serialNo = debt.serial_no !== undefined && debt.serial_no !== null && debt.serial_no !== '' ? Number(debt.serial_no) : null;
  var name = String(debt.name || '').trim();
  var type = String(debt.type || '').trim();
  var amount = Math.max(0, Number(debt.amount || 0));
  var paid = Math.max(0, Number(debt.paid || 0));
  var balance = Math.max(0, amount - paid);
  var status = String(debt.status || 'Debt').toLowerCase() === 'credit' ? 'Credit' : 'Debt';

  var foundRow = -1;
  for (var i = 1; i < data.length; i++) {
    var rowNo = Number(data[i][0]);
    var rowName = String(data[i][1] || '').trim().toLowerCase();
    var rowType = String(data[i][2] || '').trim().toLowerCase();
    if (serialNo && rowNo === serialNo) {
      foundRow = i + 1;
      break;
    }
    if (name && rowName === name.toLowerCase() && rowType === type.toLowerCase()) {
      foundRow = i + 1;
      break;
    }
  }

  if (foundRow > 0) {
    sheet.getRange(foundRow, 2).setValue(name);
    sheet.getRange(foundRow, 3).setValue(type);
    sheet.getRange(foundRow, 4).setValue(amount);
    sheet.getRange(foundRow, 5).setValue(paid > 0 ? paid : '');
    sheet.getRange(foundRow, 6).setValue(balance);
    sheet.getRange(foundRow, 7).setValue(status);
    return foundRow;
  } else {
    var maxNo = 0;
    for (var j = 1; j < data.length; j++) {
      var n = Number(data[j][0]);
      if (!isNaN(n) && n > maxNo) maxNo = n;
    }
    var nextNo = serialNo || (maxNo + 1);
    sheet.appendRow([nextNo, name, type, amount, paid > 0 ? paid : '', balance, status]);
    return data.length + 1;
  }
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (body.action === 'push_student') {
      var targetSheet = resolveSheet(ss, body.sheet || body.sheetKey || (body.student && body.student.sheet_name) || 'SS1 (250)');
      if (!targetSheet) {
        return ContentService.createTextOutput(JSON.stringify({ success: false, error: 'Donation tab not found' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var rowNum = upsertStudentRow(targetSheet, body.student || body);
      return ContentService.createTextOutput(JSON.stringify({ success: true, updatedRow: rowNum, sheet: targetSheet.getName() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (body.action === 'sync_student_donations' || body.action === 'sync_all_students') {
      var targetSheet = resolveSheet(ss, body.sheet || body.sheetKey || 'SS1 (250)');
      if (!targetSheet) {
        return ContentService.createTextOutput(JSON.stringify({ success: false, error: 'Donation tab not found' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var students = Array.isArray(body.students) ? body.students : [];
      students.forEach(function(st) {
        upsertStudentRow(targetSheet, st);
      });
      return ContentService.createTextOutput(JSON.stringify({ success: true, count: students.length, sheet: targetSheet.getName() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (body.action === 'push_debt') {
      var debtSheet = resolveSheet(ss, body.sheet || 'Debt');
      if (!debtSheet) {
        return ContentService.createTextOutput(JSON.stringify({ success: false, error: 'Debt tab not found' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var debtRowNum = upsertDebtRow(debtSheet, body.debt || body);
      return ContentService.createTextOutput(JSON.stringify({ success: true, updatedRow: debtRowNum, sheet: debtSheet.getName() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (body.action === 'delete_debt') {
      var delSheet = resolveSheet(ss, body.sheet || 'Debt');
      if (!delSheet) {
        return ContentService.createTextOutput(JSON.stringify({ success: false, error: 'Debt tab not found' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var d = body.debt || {};
      var dData = delSheet.getDataRange().getValues();
      var delSerial = d.serial_no ? Number(d.serial_no) : null;
      var delName = String(d.name || '').trim().toLowerCase();
      var deleted = false;
      for (var r = dData.length - 1; r >= 1; r--) {
        if ((delSerial && Number(dData[r][0]) === delSerial) || (delName && String(dData[r][1] || '').trim().toLowerCase() === delName)) {
          delSheet.deleteRow(r + 1);
          deleted = true;
          break;
        }
      }
      return ContentService.createTextOutput(JSON.stringify({ success: true, deleted: deleted, sheet: delSheet.getName() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (body.action === 'sync_debts') {
      var syncDebtSheet = resolveSheet(ss, body.sheet || 'Debt');
      if (!syncDebtSheet) {
        return ContentService.createTextOutput(JSON.stringify({ success: false, error: 'Debt tab not found' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var debts = Array.isArray(body.debts) ? body.debts : [];
      var lastRow = syncDebtSheet.getLastRow();
      if (lastRow > 1) {
        syncDebtSheet.getRange(2, 1, lastRow - 1, 7).clearContent();
      }
      if (debts.length > 0) {
        var rowsToWrite = debts.map(function(item, idx) {
          var amt = Math.max(0, Number(item.amount || 0));
          var pd = Math.max(0, Number(item.paid || 0));
          var bal = Math.max(0, amt - pd);
          var st = String(item.status || 'Debt').toLowerCase() === 'credit' ? 'Credit' : 'Debt';
          return [item.serial_no || (idx + 1), item.name || '', item.type || '', amt, pd > 0 ? pd : '', bal, st];
        });
        syncDebtSheet.getRange(2, 1, rowsToWrite.length, 7).setValues(rowsToWrite);
      }
      return ContentService.createTextOutput(JSON.stringify({ success: true, count: debts.length, sheet: syncDebtSheet.getName() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (body.action === 'save_bill_to_drive') {
      var billsFolder = getBillsFolder(body.folderId || DEFAULT_BILLS_FOLDER_ID);
      var cleanBase64 = String(body.base64Data || '').replace(/^data:[^;]+;base64,/, '');
      var rawBytes = Utilities.base64Decode(cleanBase64);
      var billBlob = Utilities.newBlob(rawBytes, body.mimeType || 'image/jpeg', body.fileName || 'ChromaDiaries_Bill.jpg');
      var savedFile = billsFolder.createFile(billBlob);
      try {
        savedFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (shareErr) {}
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        fileId: savedFile.getId(),
        fileUrl: savedFile.getUrl(),
        fileName: savedFile.getName(),
        folderName: billsFolder.getName(),
        savedAt: new Date().toISOString()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (body.action === 'push' || body.action === 'sync_all') {
      var ledgerSheet = resolveSheet(ss, body.sheet || 'Income & Expense');
      if (body.rows && Array.isArray(body.rows)) {
        body.rows.forEach(function(row) {
          ledgerSheet.appendRow(buildLedgerRowValues(ledgerSheet, row));
        });
        SpreadsheetApp.flush();
      }
      return ContentService.createTextOutput(JSON.stringify({ success: true, sheet: ledgerSheet.getName() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (body.action === 'update_ledger') {
      var updSheet = resolveSheet(ss, body.sheet || 'Income & Expense');
      var prev = body.prevEntry || {};
      var entry = body.entry || {};
      var lData = updSheet.getDataRange().getValues();
      var uHeaders = (lData[0] || []).map(normalizeHeaderName);
      var uNoIdx = uHeaders.indexOf('no') >= 0 ? uHeaders.indexOf('no') : (uHeaders.indexOf('sno') >= 0 ? uHeaders.indexOf('sno') : 0);
      var uItemIdx = uHeaders.indexOf('item') >= 0 ? uHeaders.indexOf('item') : (uHeaders.indexOf('particulars') >= 0 ? uHeaders.indexOf('particulars') : 2);
      var uCreditIdx = uHeaders.indexOf('credit') >= 0 ? uHeaders.indexOf('credit') : (uHeaders.indexOf('income') >= 0 ? uHeaders.indexOf('income') : 3);
      var uDebitIdx = uHeaders.indexOf('debit') >= 0 ? uHeaders.indexOf('debit') : (uHeaders.indexOf('expense') >= 0 ? uHeaders.indexOf('expense') : 4);
      var prevSerial = prev.serial_no !== undefined && prev.serial_no !== null && prev.serial_no !== '' ? Number(prev.serial_no) : null;
      var prevItem = String(prev.item || '').trim().toLowerCase();
      var prevDebit = prev.debit !== undefined && prev.debit !== null ? Number(prev.debit) : null;
      var prevCredit = prev.credit !== undefined && prev.credit !== null ? Number(prev.credit) : null;
      var updatedRow = -1;
      for (var u = 1; u < lData.length; u++) {
        var rSerial = String(lData[u][uNoIdx] || '').trim() !== '' ? Number(lData[u][uNoIdx]) : null;
        var rItem = String(lData[u][uItemIdx] || '').trim().toLowerCase();
        var rCredit = String(lData[u][uCreditIdx] || '').trim() !== '' ? Number(lData[u][uCreditIdx]) : null;
        var rDebit = String(lData[u][uDebitIdx] || '').trim() !== '' ? Number(lData[u][uDebitIdx]) : null;
        var serialMatch = prevSerial !== null && rSerial === prevSerial;
        var itemMatch = prevItem && rItem === prevItem && (prevDebit === null || rDebit === prevDebit) && (prevCredit === null || rCredit === prevCredit);
        if (serialMatch || (prevSerial === null && itemMatch)) {
          var newVals = buildLedgerRowValues(updSheet, entry, u + 1);
          updSheet.getRange(u + 1, 1, 1, newVals.length).setValues([newVals]);
          updatedRow = u + 1;
          break;
        }
      }
      return ContentService.createTextOutput(JSON.stringify({ success: true, updatedRow: updatedRow, sheet: updSheet.getName() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (body.action === 'delete_ledger') {
      var delLedgerSheet = resolveSheet(ss, body.sheet || 'Income & Expense');
      var target = body.entry || {};
      var dlData = delLedgerSheet.getDataRange().getValues();
      var dHeaders = (dlData[0] || []).map(normalizeHeaderName);
      var dNoIdx = dHeaders.indexOf('no') >= 0 ? dHeaders.indexOf('no') : (dHeaders.indexOf('sno') >= 0 ? dHeaders.indexOf('sno') : 0);
      var dItemIdx = dHeaders.indexOf('item') >= 0 ? dHeaders.indexOf('item') : (dHeaders.indexOf('particulars') >= 0 ? dHeaders.indexOf('particulars') : 2);
      var dCreditIdx = dHeaders.indexOf('credit') >= 0 ? dHeaders.indexOf('credit') : (dHeaders.indexOf('income') >= 0 ? dHeaders.indexOf('income') : 3);
      var dDebitIdx = dHeaders.indexOf('debit') >= 0 ? dHeaders.indexOf('debit') : (dHeaders.indexOf('expense') >= 0 ? dHeaders.indexOf('expense') : 4);
      var tSerial = target.serial_no !== undefined && target.serial_no !== null && target.serial_no !== '' ? Number(target.serial_no) : null;
      var tItem = String(target.item || '').trim().toLowerCase();
      var tDebit = target.debit !== undefined && target.debit !== null ? Number(target.debit) : null;
      var tCredit = target.credit !== undefined && target.credit !== null ? Number(target.credit) : null;
      var deletedLedger = false;
      for (var dl = dlData.length - 1; dl >= 1; dl--) {
        var dlSerial = String(dlData[dl][dNoIdx] || '').trim() !== '' ? Number(dlData[dl][dNoIdx]) : null;
        var dlItem = String(dlData[dl][dItemIdx] || '').trim().toLowerCase();
        var dlCredit = String(dlData[dl][dCreditIdx] || '').trim() !== '' ? Number(dlData[dl][dCreditIdx]) : null;
        var dlDebit = String(dlData[dl][dDebitIdx] || '').trim() !== '' ? Number(dlData[dl][dDebitIdx]) : null;
        var sMatch = tSerial !== null && dlSerial === tSerial;
        var iMatch = tItem && dlItem === tItem && (tDebit === null || dlDebit === tDebit) && (tCredit === null || dlCredit === tCredit);
        if (sMatch || (tSerial === null && iMatch)) {
          delLedgerSheet.deleteRow(dl + 1);
          deletedLedger = true;
          break;
        }
      }
      return ContentService.createTextOutput(JSON.stringify({ success: true, deleted: deletedLedger, sheet: delLedgerSheet.getName() }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ success: true, message: 'Received' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;

export default function FinancialWorkspacePage() {
  const {
    ledgerEntries,
    studentDonations,
    moneyHoldings,
    debtEntries,
    sheetConfig,
    updateSheetConfig,
    addLedgerEntry,
    updateLedgerEntry,
    deleteLedgerEntry,
    addStudentDonation,
    updateStudentDonation,
    deleteStudentDonation,
    updateMoneyHolding,
    addMoneyHolding,
    deleteMoneyHolding,
    syncFromGoogleSheet,
    syncStudentDonationsFromSheet,
    addDebtEntry,
    updateDebtEntry,
    deleteDebtEntry,
    syncDebtsFromSheet,
    pushDebtsToSheet,
    billsVouchers,
  } = useData();

  const connectedSheetUrl = sheetConfig.google_sheet_url || FALLBACK_SHEET_URL;
  const ledgerTabName = sheetConfig.ledger_sheet_name || 'Income & Expense';
  const ss1TabName = sheetConfig.ss1_sheet_name || 'SS1 (250)';
  const ss2TabName = sheetConfig.ss2_sheet_name || 'SS2 (250)';
  const debtTabName = sheetConfig.debt_sheet_name || 'Debt';

  const [cfgSheetUrl, setCfgSheetUrl] = useState(sheetConfig.google_sheet_url || '');
  const [cfgWebhookUrl, setCfgWebhookUrl] = useState(sheetConfig.apps_script_url || '');
  const [cfgLedgerTab, setCfgLedgerTab] = useState(ledgerTabName);
  const [cfgSs1Tab, setCfgSs1Tab] = useState(ss1TabName);
  const [cfgSs2Tab, setCfgSs2Tab] = useState(ss2TabName);
  const [cfgDebtTab, setCfgDebtTab] = useState(debtTabName);
  const [cfgSavedMsg, setCfgSavedMsg] = useState<string | null>(null);

  const { role, user } = useAuth();

  // Financial Controller Check: Owner OR Financial Department Admin
  const isFinancialController = Boolean(
    role === 'owner' ||
      user?.email === 'admin@chromadiaries.in' ||
      user?.email === 'finance@chromadiaries.in' ||
      (role === 'admin' && user?.department_id?.startsWith('d6666666'))
  );

  // Active Main Tab
  const [activeTab, setActiveTab] = useState<'ledger' | 'holdings' | 'donations' | 'debt' | 'bills'>('ledger');
  const [billsLaunchRequest, setBillsLaunchRequest] = useState<BillsVouchersLaunchRequest | null>(null);

  // Search & Filter State
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerCategoryFilter, setLedgerCategoryFilter] = useState('all');
  const [ledgerModeFilter, setLedgerModeFilter] = useState('all');

  // Student Donations Sub-tab & Filters
  const [donationSheetTab, setDonationSheetTab] = useState<'all' | 'SS1' | 'SS2'>('all');
  const [donationSearch, setDonationSearch] = useState('');
  const [donationStatusFilter, setDonationStatusFilter] = useState<'all' | 'paid' | 'partial' | 'pending'>('all');
  const [donationAdditionFilter, setDonationAdditionFilter] = useState<'all' | 'Added' | 'Not Added'>('all');

  // Debt & Credit Filters & Modal State
  const [debtSearch, setDebtSearch] = useState('');
  const [debtStatusFilter, setDebtStatusFilter] = useState<'all' | 'Debt' | 'Credit'>('all');
  const [debtPaymentFilter, setDebtPaymentFilter] = useState<'all' | 'pending' | 'cleared'>('all');
  const [debtTypeFilter, setDebtTypeFilter] = useState<string>('all');
  const [isAddDebtOpen, setIsAddDebtOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtEntry | null>(null);
  const [debtFormName, setDebtFormName] = useState('');
  const [debtFormType, setDebtFormType] = useState('Book Due');
  const [debtFormCustomType, setDebtFormCustomType] = useState('');
  const [debtFormStatus, setDebtFormStatus] = useState<'Debt' | 'Credit'>('Debt');
  const [debtFormAmount, setDebtFormAmount] = useState<string>('150');
  const [debtFormPaid, setDebtFormPaid] = useState<string>('0');
  const [isSyncingDebt, setIsSyncingDebt] = useState<'pull' | 'push' | null>(null);
  const [debtSyncFeedback, setDebtSyncFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [hasAutoSyncedDebt, setHasAutoSyncedDebt] = useState(false);

  // Modals state
  const [deleteTarget, setDeleteTarget] = useState<{
    isOpen: boolean;
    title: string;
    itemTitle: string;
    itemDetails?: string;
    onConfirm: () => Promise<any> | any;
  } | null>(null);

  const [isSyncingDonations, setIsSyncingDonations] = useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  const handleSyncDonationSheet = async (sheet: 'SS1' | 'SS2' | 'ALL') => {
    setIsSyncingDonations(sheet);
    setSyncFeedback(null);
    try {
      const res = await syncStudentDonationsFromSheet(sheet);
      if (res.success) {
        const label = sheet === 'ALL' ? `${ss1TabName} & ${ss2TabName}` : sheet === 'SS2' ? ss2TabName : ss1TabName;
        setSyncFeedback(`Successfully synced ${res.count} student records from ${label}!`);
      } else {
        setSyncFeedback(res.error || `Failed to sync ${sheet}.`);
      }
    } catch (err: any) {
      setSyncFeedback(err?.message || `Error syncing ${sheet}.`);
    } finally {
      setIsSyncingDonations(null);
      setTimeout(() => setSyncFeedback(null), 6000);
    }
  };

  const handlePushDonationsToSheet = async (sheet: 'SS1' | 'SS2' | 'ALL') => {
    setIsSyncingDonations(`push_${sheet}`);
    setSyncFeedback(null);
    const sheetsToPush: Array<'SS1' | 'SS2'> = sheet === 'ALL' ? ['SS1', 'SS2'] : [sheet];
    let pushedCount = 0;
    const errs: string[] = [];

    try {
      for (const s of sheetsToPush) {
        const targetStudents = studentDonations.filter((d) => d.sheet_name === s);
        const res = await fetch('/api/finance/sync-sheet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync_student_donations',
            sheet: s,
            webhookUrl: sheetConfig.apps_script_url || '',
            ss1SheetName: ss1TabName,
            ss2SheetName: ss2TabName,
            students: targetStudents,
          }),
        });
        const data = await res.json();
        if (data.success) {
          pushedCount += targetStudents.length;
        } else {
          errs.push(data.error || `Failed to push ${s}.`);
        }
      }
      if (pushedCount > 0 && errs.length === 0) {
        setSyncFeedback(`Successfully pushed ${pushedCount} records to Google Sheet!`);
      } else {
        setSyncFeedback(errs.join(' | ') || 'Failed to push to Google Sheet.');
      }
    } catch (err: any) {
      setSyncFeedback(err?.message || 'Error pushing to sheet.');
    } finally {
      setIsSyncingDonations(null);
      setTimeout(() => setSyncFeedback(null), 6000);
    }
  };

  const [isAddTransactionOpen, setIsAddTransactionOpen] = useState(false);
  const [isSubEntryMode, setIsSubEntryMode] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<LedgerEntry | null>(null);

  const [isAddDonationOpen, setIsAddDonationOpen] = useState(false);
  const [editingDonation, setEditingDonation] = useState<StudentDonation | null>(null);
  const [receiptViewingStudent, setReceiptViewingStudent] = useState<StudentDonation | null>(null);
  const [invoiceViewingDebt, setInvoiceViewingDebt] = useState<DebtEntry | null>(null);
  const [invoiceViewingGroup, setInvoiceViewingGroup] = useState<{ typeName: string; items: DebtEntry[] } | null>(null);

  const [editingHolding, setEditingHolding] = useState<MoneyHolding | null>(null);
  const [isAddHoldingOpen, setIsAddHoldingOpen] = useState(false);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isScriptModalOpen, setIsScriptModalOpen] = useState(false);
  const [isScriptCopied, setIsScriptCopied] = useState(false);

  // Financial clearance milestone engine (Saturday, Month-End, Dec 31)
  const {
    shouldShowAnnouncement: isClearanceDue,
    milestoneLabel,
    milestoneDateFormatted,
    isToday: isTodayMilestone,
    clearanceReason,
    announcementTitle,
    announcementDescription,
    clearMilestone: handleClearLedgerBanner,
    dismissNotice,
    isDismissedTemporarily: dismissClearanceBanner,
  } = useFinancialClearance(user?.full_name, role);

  const incompleteDonationsCount = useMemo(() => {
    return (studentDonations || []).filter(
      (d) => d.addition_status === 'Not Added' || (Number(d.collected_amount || 0) > 0 && !d.receipt_no?.trim())
    ).length;
  }, [studentDonations]);

  const incompleteLedgerCount = useMemo(() => {
    return (ledgerEntries || []).filter(
      (e) => !e.item?.trim() || !e.date || ((!e.credit || e.credit === 0) && (!e.debit || e.debit === 0))
    ).length;
  }, [ledgerEntries]);

  // Database is fetched live from Supabase via DataContext on mount.
  // Manual sync can be triggered anytime using the 'Sync Sheet' button.

  // --- LEDGER CALCULATIONS ---
  const { totalCredit, totalDebit, netLedgerBalance } = useMemo(() => {
    let credit = 0;
    let debit = 0;
    ledgerEntries.forEach((e) => {
      if (e.credit) credit += e.credit;
      if (e.debit) debit += e.debit;
    });
    return {
      totalCredit: credit,
      totalDebit: debit,
      netLedgerBalance: credit - debit,
    };
  }, [ledgerEntries]);

  // Next sequential serial number for new main transactions
  const nextSerialNo = useMemo(() => {
    const existing = ledgerEntries.map((e) => e.serial_no).filter((n): n is number => typeof n === 'number' && !isNaN(n));
    return existing.length > 0 ? Math.max(...existing) + 1 : 1;
  }, [ledgerEntries]);

  const normalizeBillLookupKey = (val?: string | null): string => {
    const s = String(val || '').trim();
    if (!s) return '';
    const numMatch = s.match(/(\d+)$/);
    if (/^(bill\.?\s*no[\s\-:]*)?\d+$/i.test(s) && numMatch) {
      return String(parseInt(numMatch[1], 10));
    }
    return s.toLowerCase();
  };

  // Next sequential Bill.No across both Ledger & Bills/Vouchers (e.g. 'Bill.No - 01', 'Bill.No - 02', ...)
  const nextAutoBillNo = useMemo(() => {
    let maxNum = 0;
    ledgerEntries.forEach((e) => {
      const m = String(e.bill_no || '').match(/(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    });
    billsVouchers.forEach((b) => {
      const m = String(b.bill_no || '').match(/(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    });
    return `Bill.No - ${String(maxNum + 1).padStart(2, '0')}`;
  }, [ledgerEntries, billsVouchers]);

  // Lookup Bill / Voucher card by Bill.No
  const billRecordByNo = useMemo(() => {
    const map = new Map<string, (typeof billsVouchers)[number]>();
    billsVouchers.forEach((b) => {
      const key = normalizeBillLookupKey(b.bill_no);
      if (!key) return;
      if (!map.has(key)) map.set(key, b);
    });
    return map;
  }, [billsVouchers]);

  // Filtered ledger rows
  const filteredLedger = useMemo(() => {
    return ledgerEntries.filter((e) => {
      if (ledgerCategoryFilter !== 'all' && e.category !== ledgerCategoryFilter) return false;
      if (ledgerModeFilter !== 'all' && e.payment_mode !== ledgerModeFilter) return false;
      if (!ledgerSearch.trim()) return true;
      const q = ledgerSearch.toLowerCase();
      return (
        e.item?.toLowerCase().includes(q) ||
        e.remark?.toLowerCase().includes(q) ||
        e.date?.includes(q) ||
        (e.bill_no && String(e.bill_no).toLowerCase().includes(q)) ||
        (e.serial_no && e.serial_no.toString().includes(q))
      );
    });
  }, [ledgerEntries, ledgerSearch, ledgerCategoryFilter, ledgerModeFilter]);

  // --- "WHERE MONEY IS" CUSTODY & RECONCILIATION ---
  // STRICT REQUIREMENT: "Remove where is money Custom Balance Option only want Auto From ledger"
  const ourRecordedBalance = netLedgerBalance;

  const totalHoldingsCalculated = useMemo(() => {
    return moneyHoldings.reduce((sum, h) => sum + (h.balance || 0), 0);
  }, [moneyHoldings]);

  const varianceDifference = totalHoldingsCalculated - ourRecordedBalance;
  const isReconciled = Math.abs(varianceDifference) < 0.01;
  const isMissingAmount = varianceDifference < -0.01;
  const isExtraAmount = varianceDifference > 0.01;

  // --- STUDENT DONATIONS CALCULATIONS & METRICS ---
  const activeDonationsList = useMemo(() => {
    if (donationSheetTab === 'all') return studentDonations;
    return studentDonations.filter((d) => d.sheet_name === donationSheetTab);
  }, [studentDonations, donationSheetTab]);

  const {
    totalPledged,
    totalCollected,
    totalRemainingDue,
    collectionRate,
    fullyPaidCount,
    partialCount,
    unpaidCount,
    addedCount,
    addedAmount,
    notAddedCount,
    notAddedAmount,
  } = useMemo(() => {
    let pledged = 0;
    let collected = 0;
    let paidC = 0;
    let partialC = 0;
    let unpaidC = 0;
    let addedC = 0;
    let addedA = 0;
    let notAddedC = 0;
    let notAddedA = 0;

    activeDonationsList.forEach((d) => {
      const amt = Number(d.pledged_amount) || 250;
      const paid = Math.max(0, Number(d.collected_amount) || 0);
      pledged += amt;
      collected += paid;
      if (paid >= amt) paidC++;
      else if (paid > 0) partialC++;
      else unpaidC++;

      if (paid > 0) {
        if (d.addition_status === 'Not Added') {
          notAddedC++;
          notAddedA += paid;
        } else {
          addedC++;
          addedA += paid;
        }
      }
    });

    const due = Math.max(0, pledged - collected);
    const rate = pledged > 0 ? Math.round((collected / pledged) * 100) : 0;

    return {
      totalPledged: pledged,
      totalCollected: collected,
      totalRemainingDue: due,
      collectionRate: rate,
      fullyPaidCount: paidC,
      partialCount: partialC,
      unpaidCount: unpaidC,
      addedCount: addedC,
      addedAmount: addedA,
      notAddedCount: notAddedC,
      notAddedAmount: notAddedA,
    };
  }, [activeDonationsList]);

  // Filtered student donations list
  const filteredDonations = useMemo(() => {
    return activeDonationsList.filter((d) => {
      if (donationStatusFilter !== 'all' && d.status !== donationStatusFilter) return false;
      if (donationAdditionFilter !== 'all' && d.addition_status !== donationAdditionFilter) return false;
      if (!donationSearch.trim()) return true;
      const q = donationSearch.toLowerCase();
      return (
        d.student_name?.toLowerCase().includes(q) ||
        (d.admission_no && String(d.admission_no).toLowerCase().includes(q)) ||
        d.receipt_no?.toLowerCase().includes(q) ||
        d.student_id?.toLowerCase().includes(q)
      );
    });
  }, [activeDonationsList, donationSearch, donationStatusFilter, donationAdditionFilter]);

  // Auto-pull Ledger strictly from Google Sheet on Finance page load/refresh
  useEffect(() => {
    let active = true;
    setIsSyncing(true);
    syncFromGoogleSheet()
      .catch(() => {})
      .finally(() => {
        if (active) setIsSyncing(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- DEBT & CREDIT CALCULATIONS, GROUPING BY TYPE & SHEET SYNC ---
  useEffect(() => {
    if (!hasAutoSyncedDebt && activeTab === 'debt') {
      setHasAutoSyncedDebt(true);
      syncDebtsFromSheet().catch(() => {});
    }
  }, [activeTab, hasAutoSyncedDebt, syncDebtsFromSheet]);

  const allDebtTypes = useMemo(() => {
    const typeSet = new Set<string>();
    debtEntries.forEach((d) => {
      typeSet.add((d.type || '').trim() || 'Uncategorized');
    });
    return Array.from(typeSet).sort((a, b) => {
      if (a === 'Uncategorized') return 1;
      if (b === 'Uncategorized') return -1;
      return a.localeCompare(b);
    });
  }, [debtEntries]);

  const debtTotals = useMemo(() => {
    let debtAmount = 0;
    let debtPaid = 0;
    let debtBalance = 0;
    let debtCount = 0;

    let creditAmount = 0;
    let creditPaid = 0;
    let creditBalance = 0;
    let creditCount = 0;

    let clearedCount = 0;
    let pendingCount = 0;

    debtEntries.forEach((d) => {
      const amt = Math.max(0, Number(d.amount) || 0);
      const pd = Math.max(0, Number(d.paid) || 0);
      const bal = Math.max(0, d.balance !== undefined ? Number(d.balance) : amt - pd);

      if (d.status === 'Credit') {
        creditAmount += amt;
        creditPaid += pd;
        creditBalance += bal;
        creditCount += 1;
      } else {
        debtAmount += amt;
        debtPaid += pd;
        debtBalance += bal;
        debtCount += 1;
      }

      if (bal <= 0) clearedCount += 1;
      else pendingCount += 1;
    });

    return {
      debtAmount,
      debtPaid,
      debtBalance,
      debtCount,
      creditAmount,
      creditPaid,
      creditBalance,
      creditCount,
      totalAmount: debtAmount + creditAmount,
      totalPaid: debtPaid + creditPaid,
      totalBalance: debtBalance + creditBalance,
      netBalance: creditBalance - debtBalance,
      clearedCount,
      pendingCount,
    };
  }, [debtEntries]);

  const filteredDebts = useMemo(() => {
    return debtEntries.filter((d) => {
      const normalizedType = (d.type || '').trim() || 'Uncategorized';
      const bal = Math.max(0, d.balance !== undefined ? Number(d.balance) : (Number(d.amount) || 0) - (Number(d.paid) || 0));

      if (debtStatusFilter !== 'all' && d.status !== debtStatusFilter) return false;
      if (debtPaymentFilter === 'pending' && bal <= 0) return false;
      if (debtPaymentFilter === 'cleared' && bal > 0) return false;
      if (debtTypeFilter !== 'all' && normalizedType !== debtTypeFilter) return false;

      if (!debtSearch.trim()) return true;
      const q = debtSearch.toLowerCase();
      return (
        d.name?.toLowerCase().includes(q) ||
        normalizedType.toLowerCase().includes(q) ||
        d.status?.toLowerCase().includes(q) ||
        (d.serial_no !== null && d.serial_no !== undefined && String(d.serial_no).includes(q))
      );
    });
  }, [debtEntries, debtSearch, debtStatusFilter, debtPaymentFilter, debtTypeFilter]);

  const groupedDebtsByType = useMemo(() => {
    const map = new Map<string, DebtEntry[]>();
    filteredDebts.forEach((d) => {
      const key = (d.type || '').trim() || 'Uncategorized';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(d);
    });

    return Array.from(map.entries())
      .sort(([a], [b]) => {
        if (a === 'Uncategorized') return 1;
        if (b === 'Uncategorized') return -1;
        return a.localeCompare(b);
      })
      .map(([typeName, items]) => {
        let debtAmt = 0;
        let debtBal = 0;
        let debtCnt = 0;
        let creditAmt = 0;
        let creditBal = 0;
        let creditCnt = 0;
        let totalAmt = 0;
        let totalPaid = 0;
        let totalBal = 0;

        items.forEach((item) => {
          const amt = Math.max(0, Number(item.amount) || 0);
          const pd = Math.max(0, Number(item.paid) || 0);
          const bal = Math.max(0, item.balance !== undefined ? Number(item.balance) : amt - pd);
          totalAmt += amt;
          totalPaid += pd;
          totalBal += bal;
          if (item.status === 'Credit') {
            creditAmt += amt;
            creditBal += bal;
            creditCnt += 1;
          } else {
            debtAmt += amt;
            debtBal += bal;
            debtCnt += 1;
          }
        });

        return {
          typeName,
          items,
          debtAmt,
          debtBal,
          debtCnt,
          creditAmt,
          creditBal,
          creditCnt,
          totalAmt,
          totalPaid,
          totalBal,
        };
      });
  }, [filteredDebts]);

  const handleSyncDebtFromSheet = async () => {
    setIsSyncingDebt('pull');
    setDebtSyncFeedback(null);
    try {
      const res = await syncDebtsFromSheet();
      if (res.success) {
        setDebtSyncFeedback({
          type: 'success',
          text: `Synced ${res.count} records live from "${debtTabName}" tab!`,
        });
      } else {
        setDebtSyncFeedback({
          type: 'error',
          text: res.error || `Failed to sync "${debtTabName}" tab.`,
        });
      }
    } catch (err: any) {
      setDebtSyncFeedback({
        type: 'error',
        text: err?.message || 'Error syncing debt sheet.',
      });
    } finally {
      setIsSyncingDebt(null);
      setTimeout(() => setDebtSyncFeedback(null), 6000);
    }
  };

  const handlePushDebtToSheet = async () => {
    setIsSyncingDebt('push');
    setDebtSyncFeedback(null);
    try {
      const res = await pushDebtsToSheet();
      if (res.success) {
        setDebtSyncFeedback({
          type: 'success',
          text: `Saved all ${debtEntries.length} records to Google Sheet "${debtTabName}" tab!`,
        });
      } else {
        setDebtSyncFeedback({
          type: 'error',
          text: res.error || `Failed to save to "${debtTabName}" tab.`,
        });
      }
    } catch (err: any) {
      setDebtSyncFeedback({
        type: 'error',
        text: err?.message || 'Error pushing debt records.',
      });
    } finally {
      setIsSyncingDebt(null);
      setTimeout(() => setDebtSyncFeedback(null), 6000);
    }
  };

  const openAddDebtModal = (presetType?: string) => {
    setEditingDebt(null);
    setDebtFormName('');
    const defaultType = presetType && presetType !== 'Uncategorized'
      ? presetType
      : allDebtTypes.find((t) => t !== 'Uncategorized') || 'Book Due';
    setDebtFormType(defaultType);
    setDebtFormCustomType('');
    setDebtFormStatus('Debt');
    setDebtFormAmount('150');
    setDebtFormPaid('0');
    setIsAddDebtOpen(true);
  };

  const openEditDebtModal = (entry: DebtEntry) => {
    setEditingDebt(entry);
    setDebtFormName(entry.name || '');
    const normalized = (entry.type || '').trim() || 'Uncategorized';
    setDebtFormType(normalized);
    setDebtFormCustomType('');
    setDebtFormStatus(entry.status === 'Credit' ? 'Credit' : 'Debt');
    setDebtFormAmount(String(entry.amount ?? 0));
    setDebtFormPaid(String(entry.paid ?? 0));
    setIsAddDebtOpen(true);
  };

  // --- ACTIONS ---
  const handleTriggerSync = async () => {
    setIsSyncing(true);
    setSyncStatusMsg(null);
    try {
      const res = await syncFromGoogleSheet();
      if (res.success) {
        setSyncStatusMsg({
          type: 'success',
          text: `Successfully synced ${res.count} transactions live from your Google Sheet!`,
        });
      } else {
        setSyncStatusMsg({
          type: 'error',
          text: res.error || 'Failed to sync from Google Sheet.',
        });
      }
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="p-5 md:p-8 space-y-7 max-w-7xl mx-auto">
      {/* 1. Header & Live Connection Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Workspaces</span>
            <span>/</span>
            <span className="font-semibold text-foreground">Treasury & Accounts</span>
            {!isFinancialController && (
              <span className="ml-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                <Eye className="h-3 w-3" />
                Financial Transparency Mode (Read Only)
              </span>
            )}
            {isFinancialController && (
              <span className="ml-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <ShieldCheck className="h-3 w-3" />
                Financial Controller Access
              </span>
            )}
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-foreground mt-1 flex items-center gap-2.5">
            <span className="p-2 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Landmark className="h-6 w-6" />
            </span>
            <span>Financial Workspace</span>
          </h1>
        </div>

        {/* Global Finance Actions & Live Sheet Status */}
        <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
          {/* Live Google Sheet Pill (Opens user's sheet directly in new tab) */}
          <a
            href={connectedSheetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-500/20 transition-all cursor-pointer shadow-xs"
            title="Open Connected Google Sheet in New Tab"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Google Sheet Live</span>
            <ExternalLink className="h-3 w-3 opacity-60" />
          </a>

          {isFinancialController && (
            <button
              onClick={handleTriggerSync}
              disabled={isSyncing}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
              title={`Pull latest rows from ${ledgerTabName}`}
            >
              <RefreshCw className={cn('h-3.5 w-3.5 text-primary', isSyncing && 'animate-spin')} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Sheet'}</span>
            </button>
          )}

          {isFinancialController && (
            <button
              onClick={() => {
                setCfgSheetUrl(sheetConfig.google_sheet_url || '');
                setCfgWebhookUrl(sheetConfig.apps_script_url || '');
                setCfgLedgerTab(ledgerTabName);
                setCfgSs1Tab(ss1TabName);
                setCfgSs2Tab(ss2TabName);
                setCfgDebtTab(debtTabName);
                setCfgSavedMsg(null);
                setIsScriptModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 text-xs font-semibold transition-all cursor-pointer"
              title="Change linked Google Sheet URL, Tab Names, and Apps Script Code"
            >
              <Code className="h-3.5 w-3.5" />
              <span>Link Sheet / Script</span>
            </button>
          )}

          <button
            onClick={() => {
              if (activeTab === 'donations') {
                exportAllStudentReceiptsPdf(filteredDonations, `ChromaDiaries_Donation_Receipts_${donationSheetTab.toUpperCase()}`);
              } else if (activeTab === 'debt') {
                const label = debtTypeFilter === 'all' ? 'All Debt & Credit Types' : debtTypeFilter;
                exportDebtsGroupedByTypePdf(filteredDebts, `Debt & Credit Statement — ${label}`);
              } else {
                exportLedgerToPdf(ledgerEntries, totalCredit, totalDebit, netLedgerBalance);
              }
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold transition-colors cursor-pointer"
            title={
              activeTab === 'donations'
                ? 'Export All Student Receipts as PDF'
                : activeTab === 'debt'
                ? 'Print Debt & Credit Statement by Type'
                : 'Export PDF Report'
            }
          >
            <Printer className="h-3.5 w-3.5 text-primary" />
            <span>
              {activeTab === 'donations'
                ? 'Export Receipts (PDF)'
                : activeTab === 'debt'
                ? 'Print Debt (PDF)'
                : 'Export PDF'}
            </span>
          </button>

          <button
            onClick={() => {
              if (activeTab === 'donations') {
                exportStudentDonationsToExcel(filteredDonations);
              } else if (activeTab === 'debt') {
                exportDebtsToExcel(filteredDebts, debtTypeFilter === 'all' ? 'All_Types' : debtTypeFilter);
              } else if (activeTab === 'bills') {
                exportBillsVouchersToExcel(billsVouchers);
              } else {
                exportLedgerToExcel(ledgerEntries);
              }
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-foreground text-background hover:opacity-90 text-xs font-bold transition-all cursor-pointer shadow-xs"
            title="Export Excel / CSV Report"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {/* Sync Status Banner if any */}
      {syncStatusMsg && (
        <div
          className={cn(
            'p-3 rounded-2xl border text-xs flex items-center justify-between gap-3 animate-in fade-in',
            syncStatusMsg.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
          )}
        >
          <div className="flex items-center gap-2">
            {syncStatusMsg.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            )}
            <span>{syncStatusMsg.text}</span>
          </div>
          <button
            onClick={() => setSyncStatusMsg(null)}
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Financial Clearance Day Banner */}
      {isClearanceDue && !dismissClearanceBanner && (
        <div className="p-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-950 dark:text-emerald-200 text-xs flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shrink-0">
              <Landmark className="h-4 w-4" />
            </span>
            <div>
              <div className="font-bold flex items-center gap-2 flex-wrap">
                <span>{announcementTitle}</span>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                  {clearanceReason}
                </span>
                {!isTodayMilestone && (
                  <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 font-mono">
                    (Pending from {milestoneDateFormatted})
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {announcementDescription}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleClearLedgerBanner}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer shrink-0"
              title="Mark financial clearance as completed and remove notice"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Cleared</span>
            </button>
            <button
              onClick={dismissNotice}
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer text-muted-foreground hover:text-foreground shrink-0"
              title="Dismiss notice"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* 2. Top Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-border/80 pb-2 overflow-x-auto text-xs">
        <button
          onClick={() => setActiveTab('ledger')}
          className={cn(
            'flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold transition-all cursor-pointer shrink-0',
            activeTab === 'ledger'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <FileSpreadsheet className="h-4 w-4" />
          <span>Income & Expense Ledger</span>
          <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-mono', activeTab === 'ledger' ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground')}>
            {ledgerEntries.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('holdings')}
          className={cn(
            'flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold transition-all cursor-pointer shrink-0',
            activeTab === 'holdings'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <Wallet className="h-4 w-4" />
          <span>Where Money Is (Auto Ledger)</span>
          {isMissingAmount && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-500 text-white font-bold animate-pulse">
              Missing ₹{Math.abs(varianceDifference)}
            </span>
          )}
          {isExtraAmount && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500 text-white font-bold">
              Extra +₹{varianceDifference}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('donations')}
          className={cn(
            'flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold transition-all cursor-pointer shrink-0',
            activeTab === 'donations'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <Users className="h-4 w-4" />
          <span>Student Donations (SS1 & SS2)</span>
          <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-mono', activeTab === 'donations' ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground')}>
            {studentDonations.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('debt')}
          className={cn(
            'flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold transition-all cursor-pointer shrink-0',
            activeTab === 'debt'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <Scale className="h-4 w-4" />
          <span>Debt &amp; Credit</span>
          <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-mono', activeTab === 'debt' ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground')}>
            {debtEntries.length}
          </span>
          {debtTotals.totalBalance > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-500 text-white font-bold">
              ₹{debtTotals.totalBalance.toLocaleString('en-IN')}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('bills')}
          className={cn(
            'flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold transition-all cursor-pointer shrink-0',
            activeTab === 'bills'
              ? 'bg-primary text-primary-foreground shadow-xs'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <Receipt className="h-4 w-4" />
          <span>Bills &amp; Vouchers</span>
          <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-mono', activeTab === 'bills' ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground')}>
            {billsVouchers.length}
          </span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: INCOME & EXPENSE LEDGER                                         */}
      {/* ===================================================================== */}
      {activeTab === 'ledger' && (
        <div className="space-y-6">
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-3xl bg-card border border-border space-y-1 shadow-2xs">
              <span className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
                <span>Total Income (Credit)</span>
                <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
              </span>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                ₹{totalCredit.toLocaleString('en-IN')}
              </div>
              <span className="text-[10px] text-muted-foreground">Cash & digital collections</span>
            </div>

            <div className="p-4 rounded-3xl bg-card border border-border space-y-1 shadow-2xs">
              <span className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
                <span>Total Expenses (Debit)</span>
                <TrendingUp className="h-3.5 w-3.5 text-rose-500 rotate-180" />
              </span>
              <div className="text-2xl font-black text-rose-600 dark:text-rose-400">
                ₹{totalDebit.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
              <span className="text-[10px] text-muted-foreground">Printing, seals, ads, travel & honorariums</span>
            </div>

            <div className="p-4 rounded-3xl bg-card border border-border space-y-1 shadow-2xs">
              <span className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
                <span>Auto Ledger Balance</span>
                <Wallet className="h-3.5 w-3.5 text-primary" />
              </span>
              <div className="text-2xl font-black text-foreground">
                ₹{netLedgerBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </div>
              <span className="text-[10px] text-muted-foreground">Computed automatically from Credit - Debit</span>
            </div>
          </div>

          {/* Ledger Search & Actions Bar */}
          <div className="bg-card border border-border rounded-2xl p-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs shadow-2xs">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1 max-w-sm">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search item, date, remark, N.o..."
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl pl-9 pr-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <select
                value={ledgerModeFilter}
                onChange={(e) => setLedgerModeFilter(e.target.value)}
                className="bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:outline-none"
              >
                <option value="all">All Payment Modes</option>
                <option value="Cash">Cash</option>
                <option value="Fampay">Fampay</option>
                <option value="UPI">UPI</option>
                <option value="Bank">Bank Transfer</option>
              </select>
            </div>

            {isFinancialController ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setIsSubEntryMode(true);
                    setEditingTransaction(null);
                    setIsAddTransactionOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-border bg-card hover:bg-muted text-foreground font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                  title="Add a sub-entry without serial number (appended to bottom)"
                >
                  <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>+ Sub Add</span>
                </button>

                <button
                  onClick={() => {
                    setIsSubEntryMode(false);
                    setEditingTransaction(null);
                    setIsAddTransactionOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground font-bold flex items-center gap-1.5 hover:bg-primary/90 transition-colors shadow-xs cursor-pointer"
                  title="Add new numbered transaction (appended to bottom)"
                >
                  <Plus className="h-4 w-4" />
                  <span>+ Add Transaction</span>
                </button>
              </div>
            ) : (
              <div className="text-[11px] text-muted-foreground font-medium italic px-2">
                Transparency Mode: View and export enabled.
              </div>
            )}
          </div>

          {/* Ledger Table (Designed exactly like Google Sheet "Income and Expense") */}
          <div className="rounded-3xl border border-emerald-900/20 dark:border-emerald-500/20 overflow-hidden bg-card shadow-sm">
            {/* Sheet-style Table Header Banner */}
            <div className="bg-[#137333] text-white px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-5 w-5 text-emerald-200" />
                <h3 className="font-extrabold text-sm tracking-wide">Income and Expense</h3>
              </div>
              <span className="text-[11px] font-medium text-emerald-100">
                Live Google Sheet Telemetry ({filteredLedger.length} rows)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-emerald-950/80 text-emerald-100 font-bold border-b border-emerald-900/30 text-[11px]">
                    <th className="py-2.5 px-3 w-16 text-center">N.o</th>
                    <th className="py-2.5 px-3 w-28 text-center">Bill.No</th>
                    <th className="py-2.5 px-4 w-28">Date</th>
                    <th className="py-2.5 px-4 min-w-[200px]">Item</th>
                    <th className="py-2.5 px-4 text-right w-28">Credit (₹)</th>
                    <th className="py-2.5 px-4 text-right w-28">Debit (₹)</th>
                    <th className="py-2.5 px-4 min-w-[160px]">Remark</th>
                    {isFinancialController && <th className="py-2.5 px-3 text-right w-24">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredLedger.length === 0 ? (
                    <tr>
                      <td colSpan={isFinancialController ? 8 : 7} className="py-12 text-center text-muted-foreground text-xs">
                        {isSyncing ? (
                          <span className="inline-flex items-center gap-2 font-semibold text-foreground">
                            <RefreshCw className="h-4 w-4 animate-spin text-primary" />
                            <span>Loading live ledger from Google Sheet...</span>
                          </span>
                        ) : (
                          'No transactions found matching your filters.'
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredLedger.map((row, idx) => {
                      const billRaw = String(row.bill_no || '').trim();
                      const billDisplay = billRaw ? formatBillNoLabel(billRaw) : '';
                      const billKey = normalizeBillLookupKey(billRaw);
                      const matchedBillRec = billKey ? billRecordByNo.get(billKey) : undefined;
                      return (
                      <tr
                        key={row.id}
                        className={cn(
                          'hover:bg-muted/40 transition-colors',
                          idx % 2 === 0 ? 'bg-card' : 'bg-muted/15'
                        )}
                      >
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-muted-foreground text-[11px]">
                          {row.serial_no !== null && row.serial_no !== undefined ? row.serial_no : ''}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {billDisplay ? (
                            matchedBillRec ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('bills');
                                  setBillsLaunchRequest({
                                    mode: matchedBillRec.record_type,
                                    billNo: billDisplay,
                                    viewRecordId: matchedBillRec.id,
                                  });
                                }}
                                className="px-2.5 py-0.5 rounded-md font-mono font-bold text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 cursor-pointer transition-all"
                                title={`Open ${matchedBillRec.record_type === 'voucher' ? 'Voucher' : 'Bill'} (${billDisplay})`}
                              >
                                {billDisplay}
                              </button>
                            ) : isFinancialController ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveTab('bills');
                                  setBillsLaunchRequest({
                                    mode: 'bill',
                                    billNo: billDisplay,
                                    ledgerEntry: row,
                                  });
                                }}
                                className="px-2.5 py-0.5 rounded-md font-mono font-bold text-[10px] bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 cursor-pointer transition-all"
                                title={`Create Bill or Voucher for ${billDisplay}`}
                              >
                                {billDisplay}
                              </button>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-md font-mono font-bold text-[10px] bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                {billDisplay}
                              </span>
                            )
                          ) : (
                            <span className="text-muted-foreground/50">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-foreground">
                          {row.date}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-foreground">
                          {row.item}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                          {row.credit !== null && row.credit !== undefined ? row.credit.toLocaleString('en-IN') : ''}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-rose-600 dark:text-rose-400 font-mono">
                          {row.debit !== null && row.debit !== undefined ? row.debit.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : ''}
                        </td>
                        <td className="py-2.5 px-4 text-muted-foreground text-[11px]">
                          <span className={cn(
                            'inline-block px-2 py-0.5 rounded-md font-medium',
                            row.remark?.toLowerCase().includes('fampay') ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' :
                            row.remark?.toLowerCase().includes('received') ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' :
                            row.remark?.toLowerCase().includes('paid') ? 'bg-slate-500/10 text-slate-700 dark:text-slate-300' :
                            'bg-muted text-muted-foreground'
                          )}>
                            {row.remark || '—'}
                          </span>
                        </td>
                        {isFinancialController && (
                          <td className="py-2.5 px-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => {
                                  setIsSubEntryMode(row.serial_no === null || row.serial_no === undefined);
                                  setEditingTransaction(row);
                                  setIsAddTransactionOpen(true);
                                }}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                                title="Edit Transaction"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => {
                                  setDeleteTarget({
                                    isOpen: true,
                                    title: 'Delete Ledger Entry',
                                    itemTitle: row.item,
                                    itemDetails: `${row.serial_no ? `Entry #${row.serial_no}` : 'Sub-entry'} · ${row.credit ? `Credit: ₹${row.credit}` : `Debit: ₹${row.debit}`} · ${row.date}`,
                                    onConfirm: () => deleteLedgerEntry(row.id),
                                  });
                                }}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                title="Delete Transaction (2-Step Verification)"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                    })
                  )}
                </tbody>
                {/* Table Footer Totals */}
                <tfoot>
                  <tr className="bg-muted/40 font-bold border-t-2 border-border text-xs text-foreground">
                    <td colSpan={4} className="py-3 px-4 text-right text-muted-foreground uppercase text-[10px] tracking-wider">
                      Ledger Totals:
                    </td>
                    <td className="py-3 px-4 text-right text-emerald-600 dark:text-emerald-400 font-mono text-sm">
                      ₹{totalCredit.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4 text-right text-rose-600 dark:text-rose-400 font-mono text-sm">
                      ₹{totalDebit.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </td>
                    <td colSpan={isFinancialController ? 2 : 1} className="py-3 px-4 font-mono text-foreground text-xs">
                      Net: ₹{netLedgerBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: WHERE MONEY IS (AUTO FROM LEDGER ONLY)                          */}
      {/* ===================================================================== */}
      {activeTab === 'holdings' && (
        <div className="space-y-6">
          {/* CRITICAL VARIANCE ALERT BANNER */}
          {isReconciled && (
            <div className="p-5 rounded-3xl bg-emerald-500/10 border-2 border-emerald-500/30 flex items-start gap-4">
              <div className="p-2.5 rounded-2xl bg-emerald-500 text-white shrink-0 mt-0.5">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h3 className="font-extrabold text-base text-emerald-900 dark:text-emerald-200">
                  Perfect Reconciliation: All Funds Balanced (₹0 Discrepancy)
                </h3>
                <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                  Every rupee is accounted for. Total physical assets across bank, manager cash, and debts exactly match the Auto Ledger Balance of{' '}
                  <strong className="font-bold font-mono">₹{ourRecordedBalance.toLocaleString('en-IN')}</strong>.
                </p>
              </div>
            </div>
          )}

          {isMissingAmount && (
            <div className="p-5 rounded-3xl bg-rose-500/15 border-2 border-rose-500/50 flex items-start gap-4 animate-in fade-in">
              <div className="p-2.5 rounded-2xl bg-rose-600 text-white shrink-0 mt-0.5 animate-pulse">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-extrabold text-base text-rose-900 dark:text-rose-200">
                    MISSING AMOUNT ALERT: Missing ₹{Math.abs(varianceDifference).toLocaleString('en-IN')}
                  </h3>
                </div>
                <p className="text-xs text-rose-800 dark:text-rose-300 leading-relaxed">
                  Total accounted holdings (<strong>₹{totalHoldingsCalculated.toLocaleString('en-IN')}</strong>) are LESS than the Auto Ledger Net Balance (<strong>₹{ourRecordedBalance.toLocaleString('en-IN')}</strong>).
                  There is a shortage of <strong className="font-bold underline">₹{Math.abs(varianceDifference).toLocaleString('en-IN')}</strong>. Verify cash held by manager, recent unrecorded bank charges, or outstanding debtor collections.
                </p>
              </div>
            </div>
          )}

          {isExtraAmount && (
            <div className="p-5 rounded-3xl bg-amber-500/15 border-2 border-amber-500/50 flex items-start gap-4 animate-in fade-in">
              <div className="p-2.5 rounded-2xl bg-amber-600 text-white shrink-0 mt-0.5">
                <AlertCircle className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-extrabold text-base text-amber-900 dark:text-amber-200">
                    EXTRA AMOUNT ALERT: Surplus +₹{varianceDifference.toLocaleString('en-IN')}
                  </h3>
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                  Total accounted holdings (<strong>₹{totalHoldingsCalculated.toLocaleString('en-IN')}</strong>) exceed the Auto Ledger Net Balance (<strong>₹{ourRecordedBalance.toLocaleString('en-IN')}</strong>) by{' '}
                  <strong className="font-bold underline">+₹{varianceDifference.toLocaleString('en-IN')}</strong>.
                  Check if an unrecorded donation, payment, or debt settlement took place.
                </p>
              </div>
            </div>
          )}

          {/* Ledger-Driven Balance Indicator Card */}
          <div className="p-5 rounded-3xl bg-card border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div>
              <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">Auto Derived Balance</span>
              <h3 className="text-xl font-extrabold text-foreground mt-0.5">
                ₹{ourRecordedBalance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Calculated automatically from your live Income & Expense Ledger (Credit: ₹{totalCredit.toLocaleString('en-IN')} − Debit: ₹{totalDebit.toLocaleString('en-IN')})
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-xl bg-primary/10 text-primary font-mono font-bold text-xs">
                Holdings Total: ₹{totalHoldingsCalculated.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Holdings Cards Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {moneyHoldings.map((holding) => {
              const Icon =
                holding.account_type === 'bank'
                  ? Landmark
                  : holding.account_type === 'cash_in_hand'
                  ? Banknote
                  : holding.account_type === 'debt'
                  ? CreditCard
                  : Wallet;

              const percentOfTotal =
                ourRecordedBalance > 0
                  ? Math.min(100, Math.round((holding.balance / ourRecordedBalance) * 100))
                  : 0;

              return (
                <div
                  key={holding.id}
                  className="bg-card border border-border rounded-3xl p-5 flex flex-col justify-between space-y-4 shadow-xs hover:border-primary/40 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="p-2.5 rounded-2xl bg-primary/10 text-primary">
                        <Icon className="h-5 w-5" />
                      </span>
                      <div>
                        <h4 className="font-extrabold text-foreground text-sm">{holding.account_name}</h4>
                        <span className="text-[11px] text-muted-foreground capitalize">{holding.custodian_name || holding.account_type}</span>
                      </div>
                    </div>
                    {isFinancialController && (
                      <button
                        onClick={() => setEditingHolding(holding)}
                        className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                        title="Edit Holding Balance"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div>
                    <div className="text-2xl font-black text-foreground font-mono">
                      ₹{holding.balance.toLocaleString('en-IN')}
                    </div>
                    {holding.notes && (
                      <p className="text-[11px] text-muted-foreground mt-1 truncate">{holding.notes}</p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-border/80">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground mb-1">
                      <span>Share of Total</span>
                      <span className="font-bold">{percentOfTotal}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full transition-all duration-500"
                        style={{ width: `${percentOfTotal}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Holdings Reconciliation Summary Table */}
          <div className="rounded-3xl border border-border bg-card p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-foreground">Holdings Ledger Summary</h3>
                <p className="text-xs text-muted-foreground">Direct verification of all cash, bank, and debtor balances</p>
              </div>
              {isFinancialController && (
                <button
                  onClick={() => setIsAddHoldingOpen(true)}
                  className="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>+ Add Holding Location</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                    <th className="py-2.5 px-3">Account Name</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Custodian</th>
                    <th className="py-2.5 px-3 text-right">Balance</th>
                    <th className="py-2.5 px-3">Notes</th>
                    {isFinancialController && <th className="py-2.5 px-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {moneyHoldings.map((h) => (
                    <tr key={h.id} className="hover:bg-muted/40 transition-colors">
                      <td className="py-2.5 px-3 font-bold text-foreground">{h.account_name}</td>
                      <td className="py-2.5 px-3 capitalize text-muted-foreground text-[11px]">{h.account_type.replace('_', ' ')}</td>
                      <td className="py-2.5 px-3 text-muted-foreground">{h.custodian_name || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-black font-mono text-foreground text-sm">
                        ₹{h.balance.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-muted-foreground text-[11px]">{h.notes || '—'}</td>
                      {isFinancialController && (
                        <td className="py-2.5 px-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => setEditingHolding(h)}
                              className="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            {moneyHoldings.length > 3 && (
                              <button
                                onClick={() => {
                                  setDeleteTarget({
                                    isOpen: true,
                                    title: 'Delete Money Holding Position',
                                    itemTitle: h.account_name,
                                    itemDetails: `Type: ${h.account_type.replace('_', ' ')} · Balance: ₹${h.balance.toLocaleString('en-IN')}${h.custodian_name ? ` · Custodian: ${h.custodian_name}` : ''}`,
                                    onConfirm: () => deleteMoneyHolding(h.id),
                                  });
                                }}
                                className="p-1 rounded text-muted-foreground hover:text-rose-500 cursor-pointer"
                                title="Delete Holding (2-Step Verification)"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/30 font-bold border-t-2 border-border text-xs">
                    <td colSpan={3} className="py-3 px-3 text-right uppercase text-[10px] text-muted-foreground">
                      Total Calculated in Hands:
                    </td>
                    <td className="py-3 px-3 text-right font-black font-mono text-base text-foreground">
                      ₹{totalHoldingsCalculated.toLocaleString('en-IN')}
                    </td>
                    <td colSpan={isFinancialController ? 2 : 1} className="py-3 px-3 text-[11px]">
                      {isReconciled ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓ Matches Auto Ledger Balance</span>
                      ) : isMissingAmount ? (
                        <span className="text-rose-600 dark:text-rose-400 font-bold">
                          Missing ₹{Math.abs(varianceDifference).toLocaleString('en-IN')}
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 font-bold">
                          Extra +₹{varianceDifference.toLocaleString('en-IN')}
                        </span>
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: STUDENTS DONATION CONTROL (SS1 & SS2 SHEETS)                    */}
      {/* ===================================================================== */}
      {activeTab === 'donations' && (
        <div className="space-y-6">
          {/* Workspace Sheet Selector Sub-tabs (SS1 & SS2) */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/40 p-2 rounded-2xl border border-border">
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setDonationSheetTab('all')}
                className={cn(
                  'px-3.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer',
                  donationSheetTab === 'all'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-card hover:text-foreground'
                )}
              >
                All Sheets ({studentDonations.length})
              </button>
              <button
                type="button"
                onClick={() => setDonationSheetTab('SS1')}
                className={cn(
                  'px-3.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer',
                  donationSheetTab === 'SS1'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-card hover:text-foreground'
                )}
              >
                SS1 Sheet ({studentDonations.filter((d) => d.sheet_name === 'SS1').length})
              </button>
              <button
                type="button"
                onClick={() => setDonationSheetTab('SS2')}
                className={cn(
                  'px-3.5 py-1.5 rounded-xl font-bold transition-all cursor-pointer',
                  donationSheetTab === 'SS2'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-card hover:text-foreground'
                )}
              >
                SS2 Sheet ({studentDonations.filter((d) => d.sheet_name === 'SS2').length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>{ss1TabName} &amp; {ss2TabName}</span>
                <a
                  href={connectedSheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline text-[11px] flex items-center gap-0.5 ml-1 text-emerald-600 dark:text-emerald-400"
                  title="Open connected Google Sheet in new tab"
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              {isFinancialController && (
                <>
                  <button
                    type="button"
                    onClick={() => handleSyncDonationSheet(donationSheetTab === 'all' ? 'ALL' : donationSheetTab)}
                    disabled={Boolean(isSyncingDonations)}
                    className="px-3 py-1.5 rounded-xl border border-primary/30 bg-primary/10 hover:bg-primary/20 text-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs transition-all disabled:opacity-50"
                    title="Pull latest live donation records from Google Sheet"
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', isSyncingDonations && 'animate-spin')} />
                    <span>
                      {donationSheetTab === 'all'
                        ? 'Sync SS1 & SS2'
                        : `Sync ${donationSheetTab === 'SS2' ? ss2TabName : ss1TabName}`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePushDonationsToSheet(donationSheetTab === 'all' ? 'ALL' : donationSheetTab)}
                    disabled={Boolean(isSyncingDonations)}
                    className="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-2xs transition-all disabled:opacity-50"
                    title="Push local donation records to Google Sheet"
                  >
                    <Download className="h-3.5 w-3.5 rotate-180" />
                    <span>Push to Sheet</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => exportAllStudentReceiptsPdf(filteredDonations, `ChromaDiaries_${donationSheetTab}_Receipts`)}
                className="px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Printer className="h-3.5 w-3.5 text-primary" />
                <span>Export All Receipts</span>
              </button>
            </div>
          </div>

          {/* Sync Feedback Toast Banner */}
          {syncFeedback && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center justify-between animate-in fade-in">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{syncFeedback}</span>
              </div>
              <button
                type="button"
                onClick={() => setSyncFeedback(null)}
                className="p-1 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Donation KPI Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-3xl bg-card border border-border space-y-1 shadow-2xs">
              <span className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
                <span>Total Target Amount</span>
                <Users className="h-3.5 w-3.5 text-primary" />
              </span>
              <div className="text-2xl font-black text-foreground">₹{totalPledged.toLocaleString('en-IN')}</div>
              <span className="text-[10px] text-muted-foreground">{activeDonationsList.length} students enrolled</span>
            </div>

            <div className="p-4 rounded-3xl bg-card border border-border space-y-1 shadow-2xs">
              <span className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
                <span>Total Paid Amount</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              </span>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                ₹{totalCollected.toLocaleString('en-IN')}
              </div>
              <span className="text-[10px] text-muted-foreground">
                {fullyPaidCount} Full · {partialCount} Partial · {unpaidCount} Unpaid
              </span>
            </div>

            <div className="p-4 rounded-3xl bg-card border border-border space-y-1 shadow-2xs">
              <span className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
                <span>Total Remaining Due</span>
                <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
              </span>
              <div className={cn('text-2xl font-black', totalRemainingDue > 0 ? 'text-rose-500' : 'text-emerald-500')}>
                ₹{totalRemainingDue.toLocaleString('en-IN')}
              </div>
              <span className="text-[10px] text-muted-foreground">Pending balance to collect</span>
            </div>

            <div className="p-4 rounded-3xl bg-card border border-border space-y-1 shadow-2xs">
              <span className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between">
                <span>Collection Progress</span>
                <TrendingUp className="h-3.5 w-3.5 text-sky-500" />
              </span>
              <div className="text-2xl font-black text-sky-500">{collectionRate}%</div>
              <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden mt-1">
                <div className="h-full bg-sky-500 rounded-full" style={{ width: `${collectionRate}%` }} />
              </div>
            </div>
          </div>

          {/* ADDED vs NOT ADDED Calculations (Matching user requirement) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-3xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Added Status Records
                </span>
                <div className="text-xl font-extrabold text-emerald-900 dark:text-emerald-200 mt-0.5">
                  {addedCount} Students Added (₹{addedAmount.toLocaleString('en-IN')})
                </div>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5">
                  Total Paid Amount Collected: ₹{addedAmount.toLocaleString('en-IN')} (Added to Ledger)
                </p>
              </div>
              <span className="p-3 rounded-2xl bg-emerald-500 text-white font-black text-sm">
                ✓
              </span>
            </div>

            <div className="p-4 rounded-3xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  Not Added Status Records
                </span>
                <div className="text-xl font-extrabold text-amber-900 dark:text-amber-200 mt-0.5">
                  {notAddedCount} Students Pending (₹{notAddedAmount.toLocaleString('en-IN')})
                </div>
                <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
                  Total Paid Amount Collected: ₹{notAddedAmount.toLocaleString('en-IN')} (Awaiting addition to Ledger)
                </p>
              </div>
              <span className="p-3 rounded-2xl bg-amber-500 text-white font-black text-sm">
                !
              </span>
            </div>
          </div>

          {/* Donations Filter Bar */}
          <div className="bg-card border border-border rounded-2xl p-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs shadow-2xs">
            <div className="flex items-center gap-2 flex-1 flex-wrap">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search name, Ad.No, receipt..."
                  value={donationSearch}
                  onChange={(e) => setDonationSearch(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl pl-9 pr-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <select
                value={donationStatusFilter}
                onChange={(e) => setDonationStatusFilter(e.target.value as any)}
                className="bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:outline-none"
              >
                <option value="all">All Payment Statuses</option>
                <option value="paid">Fully Paid</option>
                <option value="partial">Partial</option>
                <option value="pending">Pending / Unpaid</option>
              </select>

              <select
                value={donationAdditionFilter}
                onChange={(e) => setDonationAdditionFilter(e.target.value as any)}
                className="bg-background border border-border rounded-xl px-3 py-2 text-xs text-foreground focus:outline-none"
              >
                <option value="all">All Addition Statuses</option>
                <option value="Added">Added</option>
                <option value="Not Added">Not Added</option>
              </select>
            </div>

            {isFinancialController && (
              <button
                onClick={() => {
                  setEditingDonation(null);
                  setIsAddDonationOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground font-bold flex items-center gap-1.5 hover:bg-primary/90 transition-colors shadow-xs cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>+ Add Student</span>
              </button>
            )}
          </div>

          {/* Students Donation Table matching SS1 / SS2 format */}
          <div className="rounded-3xl border border-border overflow-hidden bg-card shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase border-b border-border">
                    <th className="py-2.5 px-3 w-14 text-center">N.o</th>
                    <th className="py-2.5 px-3 w-20">Ad.No</th>
                    <th className="py-2.5 px-3">Name</th>
                    <th className="py-2.5 px-3 w-20">Sheet</th>
                    <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                    <th className="py-2.5 px-3 text-right">Paid (₹)</th>
                    <th className="py-2.5 px-3 text-right">Balance (₹)</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-center">Payment</th>
                    <th className="py-2.5 px-3 text-right">Receipt / Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredDonations.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-muted-foreground text-xs">
                        No students found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredDonations.map((d, idx) => {
                      const balance = Math.max(0, d.pledged_amount - d.collected_amount);
                      return (
                        <tr key={d.id} className="hover:bg-muted/40 transition-colors">
                          <td className="py-2.5 px-3 text-center font-mono text-muted-foreground text-[11px]">
                            {d.serial_no || idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-foreground">
                            {d.admission_no || d.student_id || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-foreground">
                            {d.student_name}
                          </td>
                          <td className="py-2.5 px-3 text-muted-foreground">
                            <span className="px-2 py-0.5 rounded-md bg-muted text-[10px] font-mono font-bold">
                              {d.sheet_name || 'SS1'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-foreground">
                            ₹{d.pledged_amount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {d.collected_amount > 0 ? `₹${d.collected_amount.toLocaleString('en-IN')}` : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold">
                            <span className={balance > 0 ? 'text-rose-500' : 'text-emerald-600'}>
                              {balance > 0 ? `₹${balance.toLocaleString('en-IN')}` : '0'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={cn(
                                'inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase',
                                d.addition_status === 'Not Added'
                                  ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20'
                                  : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                              )}
                            >
                              {d.addition_status || 'Added'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={cn(
                                'inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase',
                                d.status === 'paid'
                                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                  : d.status === 'partial'
                                  ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                  : 'bg-muted text-muted-foreground'
                              )}
                            >
                              {d.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => setReceiptViewingStudent(d)}
                                className="px-2 py-1 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                title="View & Print Official Receipt"
                              >
                                <FileText className="h-3 w-3 text-primary" />
                                <span>Receipt</span>
                              </button>

                              {isFinancialController && (
                                <>
                                  <button
                                    onClick={() => {
                                      setEditingDonation(d);
                                      setIsAddDonationOpen(true);
                                    }}
                                    className="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                                    title="Edit Student"
                                  >
                                    <Edit2 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => {
                                      setDeleteTarget({
                                        isOpen: true,
                                        title: 'Delete Student Donation Record',
                                        itemTitle: d.student_name,
                                        itemDetails: `Ad.No: ${d.admission_no || d.serial_no} · ${d.sheet_name || 'SS1'} · Pledged: ₹${d.pledged_amount} · Paid: ₹${d.collected_amount}`,
                                        onConfirm: () => deleteStudentDonation(d.id),
                                      });
                                    }}
                                    className="p-1 rounded text-muted-foreground hover:text-rose-500 cursor-pointer"
                                    title="Delete Student (2-Step Verification)"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: BILLS & VOUCHERS TAB                                           */}
      {/* ===================================================================== */}
      {activeTab === 'bills' && (
        <BillsVouchersTab
          isFinancialController={isFinancialController}
          launchRequest={billsLaunchRequest}
          onClearLaunchRequest={() => setBillsLaunchRequest(null)}
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 5: DEBT & CREDIT (GROUPED BY TYPE, 2-WAY GOOGLE SHEET SYNC)        */}
      {/* ===================================================================== */}
      {activeTab === 'debt' && (
        <div className="space-y-6">
          {/* Top Sheet Sync & Actions Bar */}
          <div className="bg-card border border-border rounded-2xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs shadow-2xs">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold">
                <FileSpreadsheet className="h-4 w-4" />
                <span>Sheet Tab: {debtTabName}</span>
                <a
                  href={connectedSheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:opacity-80"
                  title="Open Google Sheet"
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <span className="text-[11px] text-muted-foreground font-semibold">
                {groupedDebtsByType.length} {groupedDebtsByType.length === 1 ? 'Group' : 'Groups'} · {filteredDebts.length} of {debtEntries.length} Records
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  const label = debtTypeFilter === 'all' ? 'All Types' : debtTypeFilter;
                  exportDebtsGroupedByTypePdf(
                    filteredDebts,
                    `Debt & Credit Statement — ${label}`,
                    `Grouped by Type · ${filteredDebts.length} Records`
                  );
                }}
                disabled={filteredDebts.length === 0}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-bold transition-all cursor-pointer disabled:opacity-40"
                title="Print Debt & Credit Statement grouped by Type"
              >
                <Printer className="h-3.5 w-3.5 text-primary" />
                <span>Print by Type</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const label = debtTypeFilter === 'all' ? 'All Types' : debtTypeFilter;
                  exportAllDebtInvoicesPdf(filteredDebts, `Debt & Credit Invoices — ${label}`);
                }}
                disabled={filteredDebts.length === 0}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold transition-all cursor-pointer disabled:opacity-40"
                title="Print Official Invoice Slips for Filtered Debt/Credit Records"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>All Invoices</span>
              </button>

              <button
                type="button"
                onClick={handleSyncDebtFromSheet}
                disabled={isSyncingDebt !== null}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold transition-all cursor-pointer disabled:opacity-50"
                title={`Retrieve latest records from "${debtTabName}" sheet tab`}
              >
                <RefreshCw className={cn('h-3.5 w-3.5', isSyncingDebt === 'pull' && 'animate-spin')} />
                <span>{isSyncingDebt === 'pull' ? 'Syncing...' : `Sync ${debtTabName} Sheet`}</span>
              </button>

              {isFinancialController && (
                <>
                  <button
                    type="button"
                    onClick={handlePushDebtToSheet}
                    disabled={isSyncingDebt !== null}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-bold transition-all cursor-pointer disabled:opacity-50"
                    title={`Save all Debt & Credit records back to "${debtTabName}" sheet tab`}
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', isSyncingDebt === 'push' && 'animate-spin')} />
                    <span>{isSyncingDebt === 'push' ? 'Saving...' : 'Push to Sheet'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openAddDebtModal()}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-all cursor-pointer shadow-xs"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Debt / Credit</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Debt Sync Feedback */}
          {debtSyncFeedback && (
            <div
              className={cn(
                'p-3 rounded-2xl border text-xs flex items-center justify-between gap-3 animate-in fade-in',
                debtSyncFeedback.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
              )}
            >
              <div className="flex items-center gap-2 font-semibold">
                {debtSyncFeedback.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                )}
                <span>{debtSyncFeedback.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setDebtSyncFeedback(null)}
                className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* 4 Summary KPI Cards: Total Debt, Total Credit, Pending Balance, Total Paid/Cleared */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-3xl bg-card border border-rose-500/25 space-y-1.5 shadow-2xs">
              <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center justify-between">
                <span>Total Debt</span>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/10 text-[10px] font-mono">
                  {debtTotals.debtCount} entries
                </span>
              </span>
              <div className="text-2xl font-black text-rose-600 dark:text-rose-400">
                ₹{debtTotals.debtAmount.toLocaleString('en-IN')}
              </div>
              <div className="flex items-center justify-between text-[10px] font-semibold pt-1 border-t border-border/60">
                <span className="text-emerald-600 dark:text-emerald-400">Paid: ₹{debtTotals.debtPaid.toLocaleString('en-IN')}</span>
                <span className="text-rose-600 dark:text-rose-400">Bal: ₹{debtTotals.debtBalance.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="p-4 rounded-3xl bg-card border border-emerald-500/25 space-y-1.5 shadow-2xs">
              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center justify-between">
                <span>Total Credit</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-[10px] font-mono">
                  {debtTotals.creditCount} entries
                </span>
              </span>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                ₹{debtTotals.creditAmount.toLocaleString('en-IN')}
              </div>
              <div className="flex items-center justify-between text-[10px] font-semibold pt-1 border-t border-border/60">
                <span className="text-emerald-600 dark:text-emerald-400">Paid: ₹{debtTotals.creditPaid.toLocaleString('en-IN')}</span>
                <span className="text-amber-600 dark:text-amber-400">Bal: ₹{debtTotals.creditBalance.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="p-4 rounded-3xl bg-card border border-amber-500/25 space-y-1.5 shadow-2xs">
              <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 flex items-center justify-between">
                <span>Total Pending Balance</span>
                <Scale className="h-3.5 w-3.5 text-amber-500" />
              </span>
              <div className="text-2xl font-black text-amber-600 dark:text-amber-400">
                ₹{debtTotals.totalBalance.toLocaleString('en-IN')}
              </div>
              <div className="flex items-center justify-between text-[10px] font-semibold pt-1 border-t border-border/60">
                <span className="text-rose-600 dark:text-rose-400">Debt: ₹{debtTotals.debtBalance.toLocaleString('en-IN')}</span>
                <span className="text-emerald-600 dark:text-emerald-400">Credit: ₹{debtTotals.creditBalance.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div className="p-4 rounded-3xl bg-card border border-border space-y-1.5 shadow-2xs">
              <span className="text-[11px] font-bold text-muted-foreground flex items-center justify-between">
                <span>Total Paid / Cleared</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              </span>
              <div className="text-2xl font-black text-foreground">
                ₹{debtTotals.totalPaid.toLocaleString('en-IN')}
              </div>
              <div className="flex items-center justify-between text-[10px] font-semibold pt-1 border-t border-border/60">
                <span className="text-emerald-600 dark:text-emerald-400">{debtTotals.clearedCount} Cleared</span>
                <span className="text-rose-600 dark:text-rose-400">{debtTotals.pendingCount} Pending</span>
              </div>
            </div>
          </div>

          {/* Filters Bar */}
          <div className="bg-card border border-border rounded-2xl p-3 space-y-3 text-xs shadow-2xs">
            <div className="flex flex-col md:flex-row md:items-center gap-2.5">
              <div className="flex items-center gap-2 flex-1 bg-muted/40 border border-border rounded-xl px-3 py-2">
                <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                <input
                  type="text"
                  value={debtSearch}
                  onChange={(e) => setDebtSearch(e.target.value)}
                  placeholder="Search by Name, Type, N.o or Status..."
                  className="bg-transparent border-none outline-none w-full text-foreground placeholder:text-muted-foreground text-xs"
                />
                {debtSearch && (
                  <button
                    type="button"
                    onClick={() => setDebtSearch('')}
                    className="text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Status Filter (Debt / Credit) */}
                <div className="flex items-center bg-muted/50 p-1 rounded-xl border border-border">
                  {(['all', 'Debt', 'Credit'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setDebtStatusFilter(st)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer',
                        debtStatusFilter === st
                          ? st === 'Debt'
                            ? 'bg-rose-600 text-white shadow-2xs'
                            : st === 'Credit'
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'bg-primary text-primary-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {st === 'all' ? 'All Status' : st}
                    </button>
                  ))}
                </div>

                {/* Payment State Filter */}
                <div className="flex items-center bg-muted/50 p-1 rounded-xl border border-border">
                  {(['all', 'pending', 'cleared'] as const).map((pf) => (
                    <button
                      key={pf}
                      type="button"
                      onClick={() => setDebtPaymentFilter(pf)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg font-bold text-[11px] capitalize transition-all cursor-pointer',
                        debtPaymentFilter === pf
                          ? 'bg-foreground text-background shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {pf === 'all' ? 'All Payments' : pf}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Type Section Filter Pills */}
            {allDebtTypes.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-border/60">
                <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 mr-1">
                  <Layers className="h-3.5 w-3.5" />
                  <span>Type Groups:</span>
                </span>
                <button
                  type="button"
                  onClick={() => setDebtTypeFilter('all')}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer border',
                    debtTypeFilter === 'all'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground'
                  )}
                >
                  All Types ({debtEntries.length})
                </button>
                {allDebtTypes.map((t) => {
                  const cnt = debtEntries.filter((d) => ((d.type || '').trim() || 'Uncategorized') === t).length;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDebtTypeFilter(t)}
                      className={cn(
                        'px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer border',
                        debtTypeFilter === t
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-muted/40 text-muted-foreground border-border hover:text-foreground'
                      )}
                    >
                      {t} ({cnt})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Grouped Sections by Type */}
          {groupedDebtsByType.length === 0 ? (
            <div className="bg-card border border-border rounded-3xl p-10 text-center space-y-3">
              <div className="h-12 w-12 rounded-2xl bg-muted/60 text-muted-foreground flex items-center justify-center mx-auto">
                <Scale className="h-6 w-6" />
              </div>
              <div className="font-bold text-sm text-foreground">No Debt or Credit Records Found</div>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSyncDebtFromSheet}
                  className="px-3.5 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:bg-emerald-500/20"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', isSyncingDebt === 'pull' && 'animate-spin')} />
                  <span>Sync {debtTabName} Sheet</span>
                </button>
                {isFinancialController && (
                  <button
                    type="button"
                    onClick={() => openAddDebtModal()}
                    className="px-3.5 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:bg-primary/90"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Record</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {groupedDebtsByType.map((group) => (
                <div
                  key={group.typeName}
                  className="bg-card border border-border rounded-3xl overflow-hidden shadow-2xs"
                >
                  {/* Group Section Header */}
                  <div className="px-5 py-3.5 bg-muted/40 border-b border-border flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="p-2 rounded-xl bg-primary/10 text-primary">
                        <Layers className="h-4 w-4" />
                      </span>
                      <h3 className="font-extrabold text-sm text-foreground">{group.typeName}</h3>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-background border border-border font-mono font-bold text-muted-foreground">
                        {group.items.length} {group.items.length === 1 ? 'record' : 'records'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap text-[11px]">
                      {group.debtCnt > 0 && (
                        <span className="px-2.5 py-1 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300 font-bold">
                          Debt: ₹{group.debtAmt.toLocaleString('en-IN')}
                          {group.debtBal > 0 ? ` (Bal ₹${group.debtBal.toLocaleString('en-IN')})` : ' (Cleared)'}
                        </span>
                      )}
                      {group.creditCnt > 0 && (
                        <span className="px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold">
                          Credit: ₹{group.creditAmt.toLocaleString('en-IN')}
                          {group.creditBal > 0 ? ` (Bal ₹${group.creditBal.toLocaleString('en-IN')})` : ' (Cleared)'}
                        </span>
                      )}
                      <span className="px-2.5 py-1 rounded-xl bg-background border border-border text-foreground font-bold">
                        Paid: ₹{group.totalPaid.toLocaleString('en-IN')} · Bal: ₹{group.totalBal.toLocaleString('en-IN')}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          exportDebtsGroupedByTypePdf(
                            group.items,
                            `${group.typeName} — Debt & Credit Statement`,
                            `Category Statement · ${group.items.length} ${group.items.length === 1 ? 'Record' : 'Records'}`
                          )
                        }
                        className="flex items-center gap-1 px-2.5 py-1 rounded-xl border border-border bg-background hover:bg-muted text-foreground font-bold cursor-pointer transition-all"
                        title={`Print ${group.typeName} statement`}
                      >
                        <Printer className="h-3.5 w-3.5 text-primary" />
                        <span>Print</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setInvoiceViewingGroup({ typeName: group.typeName, items: group.items })}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold cursor-pointer transition-all"
                        title={`View & Print Official Invoice for ${group.typeName}`}
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span>Invoice</span>
                      </button>

                      {isFinancialController && (
                        <button
                          type="button"
                          onClick={() => openAddDebtModal(group.typeName)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 cursor-pointer transition-all"
                          title={`Add new record under ${group.typeName}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Group Records Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-muted/20 border-b border-border/70 text-[11px] uppercase tracking-wider text-muted-foreground font-bold">
                          <th className="py-2.5 px-4 w-16">N.o</th>
                          <th className="py-2.5 px-4">Name</th>
                          <th className="py-2.5 px-4 text-right">Amount</th>
                          <th className="py-2.5 px-4 text-right">Paid</th>
                          <th className="py-2.5 px-4 text-right">Balance</th>
                          <th className="py-2.5 px-4 text-center">Status</th>
                          <th className="py-2.5 px-4 text-right">Invoice / Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {group.items.map((item, idx) => {
                          const amt = Math.max(0, Number(item.amount) || 0);
                          const pd = Math.max(0, Number(item.paid) || 0);
                          const bal = Math.max(0, item.balance !== undefined ? Number(item.balance) : amt - pd);
                          const isCredit = item.status === 'Credit';
                          const isCleared = bal <= 0;

                          return (
                            <tr
                              key={item.id}
                              className="hover:bg-muted/25 transition-colors"
                            >
                              <td className="py-3 px-4 font-mono text-muted-foreground font-semibold">
                                {item.serial_no ?? idx + 1}
                              </td>
                              <td className="py-3 px-4 font-bold text-foreground">
                                {item.name}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-bold text-foreground">
                                ₹{amt.toLocaleString('en-IN')}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                                {pd > 0 ? `₹${pd.toLocaleString('en-IN')}` : '—'}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-extrabold">
                                <span
                                  className={cn(
                                    isCleared
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  )}
                                >
                                  ₹{bal.toLocaleString('en-IN')}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-center">
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide border',
                                    isCredit
                                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                                      : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25'
                                  )}
                                >
                                  {isCredit ? 'Credit' : 'Debt'}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setInvoiceViewingDebt(item)}
                                    className="px-2 py-1 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-colors"
                                    title="View & Print Official Invoice"
                                  >
                                    <FileText className="h-3 w-3" />
                                    <span>Invoice</span>
                                  </button>
                                  {isFinancialController && (
                                    <>
                                      {!isCleared && (
                                        <button
                                          type="button"
                                          onClick={() => updateDebtEntry(item.id, { paid: amt, balance: 0 })}
                                          className="px-2 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-colors"
                                          title="Mark as fully paid / cleared"
                                        >
                                          <CheckCircle2 className="h-3 w-3" />
                                          <span>Clear</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => openEditDebtModal(item)}
                                        className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                                        title="Edit record"
                                      >
                                        <Edit2 className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDeleteTarget({
                                            isOpen: true,
                                            title: `Delete ${item.status} Record`,
                                            itemTitle: `${item.name} (${group.typeName})`,
                                            itemDetails: `${item.status} · Amount: ₹${amt} · Paid: ₹${pd} · Balance: ₹${bal}`,
                                            onConfirm: async () => {
                                              await deleteDebtEntry(item.id);
                                            },
                                          })
                                        }
                                        className="p-1.5 rounded-lg hover:bg-rose-500/10 text-muted-foreground hover:text-rose-600 cursor-pointer transition-colors"
                                        title="Delete record"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: OFFICIAL RECEIPT VOUCHER DIALOG                                */}
      {/* ===================================================================== */}
      {receiptViewingStudent && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-border rounded-3xl max-w-lg w-full p-6 animate-in fade-in zoom-in-95 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Landmark className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-foreground">Official Donation Voucher</h3>
                  <p className="text-xs text-muted-foreground">ChromaDiaries Student Campaign</p>
                </div>
              </div>
              <button
                onClick={() => setReceiptViewingStudent(null)}
                className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Voucher Card Simulation */}
            <div className="p-5 rounded-2xl border-2 border-primary/30 bg-muted/15 space-y-4 text-xs">
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-3">
                  <img src="/logo.png" alt="ChromaDiaries" className="h-9 object-contain" />
                  <div>
                    <div className="font-extrabold text-base text-primary">ChromaDiaries</div>
                    <div className="text-[11px] text-muted-foreground">Official Donation Receipt</div>
                  </div>
                </div>
                <div className="text-right">
                  <span className="font-mono font-bold text-foreground bg-card px-2 py-1 rounded-md border border-border text-[11px]">
                    {receiptViewingStudent.receipt_no || `REC-${receiptViewingStudent.sheet_name || 'SS'}-${receiptViewingStudent.admission_no || 'NA'}`}
                  </span>
                  <div className="text-[10px] text-muted-foreground mt-1">Date: {receiptViewingStudent.date || format(new Date(), 'dd-MM-yyyy')}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border/80">
                <div>
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">Student Name</span>
                  <strong className="text-sm text-foreground">{receiptViewingStudent.student_name}</strong>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">Admission Number</span>
                  <strong className="text-sm font-mono text-foreground">{receiptViewingStudent.admission_no || receiptViewingStudent.student_id || '—'}</strong>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">Workspace Sheet</span>
                  <span className="font-semibold text-foreground">{receiptViewingStudent.sheet_name ? `${receiptViewingStudent.sheet_name} Sheet` : 'SS1'}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">Ledger Status</span>
                  <span className={cn('font-bold', receiptViewingStudent.addition_status === 'Not Added' ? 'text-rose-500' : 'text-emerald-500')}>
                    {receiptViewingStudent.addition_status || 'Added'}
                  </span>
                </div>
              </div>

              {/* Amount Breakdown */}
              <div className="grid grid-cols-3 gap-2 bg-card p-3 rounded-xl border border-border text-center">
                <div>
                  <span className="text-[10px] text-muted-foreground block">Target</span>
                  <strong className="text-foreground">₹{receiptViewingStudent.pledged_amount}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block">Paid</span>
                  <strong className="text-emerald-600 dark:text-emerald-400">₹{receiptViewingStudent.collected_amount}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block">Balance Due</span>
                  <strong className={receiptViewingStudent.pledged_amount - receiptViewingStudent.collected_amount > 0 ? 'text-rose-500' : 'text-emerald-600'}>
                    ₹{Math.max(0, receiptViewingStudent.pledged_amount - receiptViewingStudent.collected_amount)}
                  </strong>
                </div>
              </div>

              {/* Authorized Signatory of GM */}
              <div className="flex justify-between items-end pt-3 border-t border-dashed border-border/80">
                <div>
                  <span className={cn(
                    'inline-block px-3 py-1 rounded-full text-[10px] font-extrabold uppercase',
                    receiptViewingStudent.collected_amount >= receiptViewingStudent.pledged_amount
                      ? 'bg-emerald-500/10 text-emerald-600'
                      : receiptViewingStudent.collected_amount > 0
                      ? 'bg-amber-500/10 text-amber-600'
                      : 'bg-rose-500/10 text-rose-600'
                  )}>
                    {receiptViewingStudent.collected_amount >= receiptViewingStudent.pledged_amount
                      ? 'PAID FULLY'
                      : receiptViewingStudent.collected_amount > 0
                      ? 'PARTIALLY PAID'
                      : 'PAYMENT PENDING'}
                  </span>
                  <div className="text-[9px] text-muted-foreground mt-1">
                    Verified ChromaDiaries Computer Generated Voucher
                  </div>
                </div>
                <div className="text-center min-w-[140px]">
                  <img src="/sign.png" alt="GM Signature" className="h-10 object-contain mx-auto block mb-0.5" />
                  <div className="border-t border-border pt-1 font-bold text-[10px] text-foreground">Naseef Ugrapuram</div>
                  <div className="text-[9px] font-semibold text-muted-foreground">General Manager (GM)</div>
                  <div className="text-[8px] text-muted-foreground/80">Authorized Signatory</div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReceiptViewingStudent(null)}
                className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold text-xs cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => exportSingleStudentReceiptPdf(receiptViewingStudent)}
                className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center gap-1.5 hover:bg-primary/90 transition-all cursor-pointer shadow-xs"
              >
                <Printer className="h-4 w-4" />
                <span>Print Official PDF Receipt</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: DEBT TYPE GROUP OFFICIAL INVOICE PREVIEW                       */}
      {/* ===================================================================== */}
      {invoiceViewingGroup && (() => {
        const gItems = invoiceViewingGroup.items;
        let gTotalAmt = 0;
        let gTotalPaid = 0;
        let gTotalBal = 0;
        gItems.forEach((it) => {
          const a = Math.max(0, Number(it.amount) || 0);
          const p = Math.max(0, Number(it.paid) || 0);
          const b = Math.max(0, it.balance !== undefined ? Number(it.balance) : a - p);
          gTotalAmt += a;
          gTotalPaid += p;
          gTotalBal += b;
        });
        const typeCode = ((invoiceViewingGroup.typeName || 'GEN').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6)) || 'GEN';
        const groupInvNo = `INV-${typeCode}-${format(new Date(), 'yyyyMMdd')}`;
        const isAllCleared = gTotalBal <= 0;
        const isPartial = gTotalPaid > 0 && !isAllCleared;

        return (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <div className="bg-card border border-border rounded-3xl max-w-2xl w-full p-6 animate-in fade-in zoom-in-95 space-y-5 shadow-2xl max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-border shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    <FileText className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-foreground">Official Category Invoice</h3>
                    <p className="text-xs text-muted-foreground">Debt &amp; Credit Type: {invoiceViewingGroup.typeName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInvoiceViewingGroup(null)}
                  className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="overflow-y-auto flex-1 pr-1 space-y-4">
                <div className="p-5 rounded-2xl border-2 border-primary/30 bg-muted/15 space-y-4 text-xs">
                  <div className="flex justify-between items-start gap-3">
                    <div className="flex items-center gap-3">
                      <img src="/logo.png" alt="ChromaDiaries" className="h-9 object-contain" />
                      <div>
                        <div className="font-extrabold text-base text-primary">ChromaDiaries</div>
                        <div className="text-[11px] text-muted-foreground">Official Debt &amp; Credit Invoice</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-foreground bg-card px-2.5 py-1 rounded-md border border-border text-[11px]">
                        {groupInvNo}
                      </span>
                      <div className="text-[10px] text-muted-foreground mt-1">
                        Date: {format(new Date(), 'dd-MM-yyyy')}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-border/80">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-muted-foreground block">Category / Debt Type</span>
                      <strong className="text-sm text-foreground">{invoiceViewingGroup.typeName}</strong>
                      <span className="text-[10px] text-muted-foreground ml-2">({gItems.length} records)</span>
                    </div>
                    <span className={cn(
                      'px-3 py-1 rounded-full text-[10px] font-extrabold uppercase',
                      isAllCleared
                        ? 'bg-emerald-500/10 text-emerald-600'
                        : isPartial
                        ? 'bg-amber-500/10 text-amber-600'
                        : 'bg-rose-500/10 text-rose-600'
                    )}>
                      {isAllCleared ? 'SETTLED / CLEARED' : isPartial ? 'PARTIALLY PAID' : 'PAYMENT DUE'}
                    </span>
                  </div>

                  {/* Line Items Table */}
                  <div className="rounded-xl border border-border overflow-hidden bg-card">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-muted/50 border-b border-border text-[10px] uppercase text-muted-foreground font-bold">
                          <th className="py-2 px-3 w-12">N.o</th>
                          <th className="py-2 px-3">Account / Name</th>
                          <th className="py-2 px-3 text-center">Status</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                          <th className="py-2 px-3 text-right">Paid</th>
                          <th className="py-2 px-3 text-right">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {gItems.map((it, i) => {
                          const a = Math.max(0, Number(it.amount) || 0);
                          const p = Math.max(0, Number(it.paid) || 0);
                          const b = Math.max(0, it.balance !== undefined ? Number(it.balance) : a - p);
                          return (
                            <tr key={it.id}>
                              <td className="py-2 px-3 font-mono text-muted-foreground">{it.serial_no ?? i + 1}</td>
                              <td className="py-2 px-3 font-semibold text-foreground">{it.name}</td>
                              <td className="py-2 px-3 text-center">
                                <span className={cn(
                                  'px-2 py-0.5 rounded-full text-[9px] font-bold uppercase',
                                  it.status === 'Credit' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'
                                )}>
                                  {it.status}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold">₹{a.toLocaleString('en-IN')}</td>
                              <td className="py-2 px-3 text-right font-mono text-emerald-600 font-semibold">₹{p.toLocaleString('en-IN')}</td>
                              <td className={cn('py-2 px-3 text-right font-mono font-extrabold', b > 0 ? 'text-rose-500' : 'text-emerald-600')}>
                                ₹{b.toLocaleString('en-IN')}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Summary Breakdown */}
                  <div className="grid grid-cols-3 gap-2 bg-card p-3 rounded-xl border border-border text-center">
                    <div>
                      <span className="text-[10px] text-muted-foreground block">Total Billed</span>
                      <strong className="text-sm text-foreground font-mono">₹{gTotalAmt.toLocaleString('en-IN')}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-muted-foreground block">Total Paid</span>
                      <strong className="text-sm text-emerald-600 dark:text-emerald-400 font-mono">₹{gTotalPaid.toLocaleString('en-IN')}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-muted-foreground block">Balance Due</span>
                      <strong className={cn('text-sm font-mono', gTotalBal > 0 ? 'text-rose-500' : 'text-emerald-600')}>
                        ₹{gTotalBal.toLocaleString('en-IN')}
                      </strong>
                    </div>
                  </div>

                  {/* Authorized Signatory */}
                  <div className="flex justify-between items-end pt-3 border-t border-dashed border-border/80">
                    <div className="text-[9px] text-muted-foreground">
                      Verified ChromaDiaries Computer Generated Invoice • www.chromadiaries.in
                    </div>
                    <div className="text-center min-w-[140px]">
                      <img src="/sign.png" alt="GM Signature" className="h-10 object-contain mx-auto block mb-0.5" />
                      <div className="border-t border-border pt-1 font-bold text-[10px] text-foreground">Naseef Ugrapuram</div>
                      <div className="text-[9px] font-semibold text-muted-foreground">General Manager (GM)</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border shrink-0">
                <button
                  type="button"
                  onClick={() => setInvoiceViewingGroup(null)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold text-xs cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => exportAllDebtInvoicesPdf(gItems, `${invoiceViewingGroup.typeName} — Individual Invoices`)}
                  className="px-4 py-2 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <FileText className="h-4 w-4" />
                  <span>Print Individual Slips</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportDebtGroupInvoicePdf(invoiceViewingGroup.typeName, gItems)}
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center gap-1.5 hover:bg-primary/90 transition-all cursor-pointer shadow-xs"
                >
                  <Printer className="h-4 w-4" />
                  <span>Print Official Invoice (PDF)</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* MODAL: SINGLE DEBT / CREDIT RECORD INVOICE PREVIEW                    */}
      {/* ===================================================================== */}
      {invoiceViewingDebt && (() => {
        const amt = Math.max(0, Number(invoiceViewingDebt.amount) || 0);
        const pd = Math.max(0, Number(invoiceViewingDebt.paid) || 0);
        const bal = Math.max(0, invoiceViewingDebt.balance !== undefined ? Number(invoiceViewingDebt.balance) : amt - pd);
        const isCleared = bal <= 0;
        const isPartial = pd > 0 && !isCleared;
        const isCredit = invoiceViewingDebt.status === 'Credit';
        const typeLabel = (invoiceViewingDebt.type || '').trim() || 'Uncategorized';
        const typeCode = (typeLabel.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4)) || 'GEN';
        const invNo = `${isCredit ? 'INV-CRD' : 'INV-DEBT'}-${typeCode}-${String(invoiceViewingDebt.serial_no ?? 1).padStart(3, '0')}`;

        return (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <div className="bg-card border border-border rounded-3xl max-w-lg w-full p-6 animate-in fade-in zoom-in-95 space-y-5 shadow-2xl">
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    <FileText className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-foreground">Official {isCredit ? 'Credit' : 'Debt'} Invoice</h3>
                    <p className="text-xs text-muted-foreground">Category: {typeLabel}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInvoiceViewingDebt(null)}
                  className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="p-5 rounded-2xl border-2 border-primary/30 bg-muted/15 space-y-4 text-xs">
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-3">
                    <img src="/logo.png" alt="ChromaDiaries" className="h-9 object-contain" />
                    <div>
                      <div className="font-extrabold text-base text-primary">ChromaDiaries</div>
                      <div className="text-[11px] text-muted-foreground">Official {isCredit ? 'Credit' : 'Debt'} Invoice</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-mono font-bold text-foreground bg-card px-2 py-1 rounded-md border border-border text-[11px]">
                      {invNo}
                    </span>
                    <div className="text-[10px] text-muted-foreground mt-1">Date: {format(new Date(), 'dd-MM-yyyy')}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border/80">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground block">Account / Name</span>
                    <strong className="text-sm text-foreground">{invoiceViewingDebt.name}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground block">Debt / Credit Type</span>
                    <strong className="text-sm text-foreground">{typeLabel}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground block">Serial N.o</span>
                    <span className="font-mono font-semibold text-foreground">#{invoiceViewingDebt.serial_no ?? '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-muted-foreground block">Classification</span>
                    <span className={cn('font-bold', isCredit ? 'text-emerald-600' : 'text-rose-600')}>
                      {isCredit ? 'Credit' : 'Debt'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 bg-card p-3 rounded-xl border border-border text-center">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Total Amount</span>
                    <strong className="text-foreground font-mono">₹{amt.toLocaleString('en-IN')}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Paid</span>
                    <strong className="text-emerald-600 dark:text-emerald-400 font-mono">₹{pd.toLocaleString('en-IN')}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Balance Due</span>
                    <strong className={cn('font-mono', bal > 0 ? 'text-rose-500' : 'text-emerald-600')}>
                      ₹{bal.toLocaleString('en-IN')}
                    </strong>
                  </div>
                </div>

                <div className="flex justify-between items-end pt-3 border-t border-dashed border-border/80">
                  <div>
                    <span className={cn(
                      'inline-block px-3 py-1 rounded-full text-[10px] font-extrabold uppercase',
                      isCleared
                        ? 'bg-emerald-500/10 text-emerald-600'
                        : isPartial
                        ? 'bg-amber-500/10 text-amber-600'
                        : 'bg-rose-500/10 text-rose-600'
                    )}>
                      {isCleared ? 'CLEARED / PAID' : isPartial ? 'PARTIALLY PAID' : 'PENDING DUE'}
                    </span>
                    <div className="text-[9px] text-muted-foreground mt-1">
                      Verified ChromaDiaries Computer Generated Invoice
                    </div>
                  </div>
                  <div className="text-center min-w-[140px]">
                    <img src="/sign.png" alt="GM Signature" className="h-10 object-contain mx-auto block mb-0.5" />
                    <div className="border-t border-border pt-1 font-bold text-[10px] text-foreground">Naseef Ugrapuram</div>
                    <div className="text-[9px] font-semibold text-muted-foreground">General Manager (GM)</div>
                    <div className="text-[8px] text-muted-foreground/80">Authorized Signatory</div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInvoiceViewingDebt(null)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold text-xs cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => exportSingleDebtInvoicePdf(invoiceViewingDebt)}
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center gap-1.5 hover:bg-primary/90 transition-all cursor-pointer shadow-xs"
                >
                  <Printer className="h-4 w-4" />
                  <span>Print Official PDF Invoice</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* MODAL: ADD / EDIT TRANSACTION (WITH SUB-ADD OPTION & BOTTOM APPEND)   */}
      {/* ===================================================================== */}
      {isAddTransactionOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-border rounded-3xl max-w-lg w-full p-6 animate-in fade-in zoom-in-95 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <FileSpreadsheet className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-foreground">
                    {editingTransaction ? 'Edit Transaction' : isSubEntryMode ? 'Add Sub-Entry (Travel, Extra, Sub-Item)' : 'Add Main Transaction'}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {isSubEntryMode ? 'No serial number will be assigned (appended to bottom)' : 'Assigned sequential serial number (appended to bottom)'}
                  </p>
                </div>
              </div>
              <button onClick={() => setIsAddTransactionOpen(false)} className="p-1 rounded-lg hover:bg-muted">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const date = (form.elements.namedItem('date') as HTMLInputElement).value;
                const bill_no = (form.elements.namedItem('bill_no') as HTMLInputElement).value.trim() || null;
                const item = (form.elements.namedItem('item') as HTMLInputElement).value;
                const creditStr = (form.elements.namedItem('credit') as HTMLInputElement).value;
                const debitStr = (form.elements.namedItem('debit') as HTMLInputElement).value;
                const remark = (form.elements.namedItem('remark') as HTMLInputElement).value;
                const payment_mode = (form.elements.namedItem('payment_mode') as HTMLSelectElement).value as any;

                const credit = creditStr ? parseFloat(creditStr) : null;
                const debit = debitStr ? parseFloat(debitStr) : null;

                const serial_no = isSubEntryMode
                  ? null
                  : editingTransaction
                  ? editingTransaction.serial_no
                  : nextSerialNo;

                if (editingTransaction) {
                  await updateLedgerEntry(editingTransaction.id, {
                    serial_no,
                    bill_no,
                    date,
                    item,
                    credit,
                    debit,
                    remark,
                    payment_mode,
                  });
                } else {
                  await addLedgerEntry({
                    serial_no,
                    bill_no,
                    date,
                    item,
                    credit,
                    debit,
                    remark,
                    category: 'General',
                    payment_mode,
                  });
                }

                setIsAddTransactionOpen(false);
              }}
              className="space-y-4 text-xs"
            >
              {/* Sub-entry Toggle */}
              {!editingTransaction && (
                <div className="p-3 rounded-2xl bg-muted/40 border border-border flex items-center justify-between">
                  <div>
                    <span className="font-bold text-foreground block">Sub-Entry (Sub Add)</span>
                    <span className="text-[11px] text-muted-foreground">Leaves N.o blank under previous batch row</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={isSubEntryMode}
                    onChange={(e) => setIsSubEntryMode(e.target.checked)}
                    className="h-4 w-4 rounded text-primary focus:ring-primary cursor-pointer"
                  />
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Bill.No</label>
                  <input
                    type="text"
                    name="bill_no"
                    defaultValue={editingTransaction ? (editingTransaction.bill_no ? formatBillNoLabel(editingTransaction.bill_no) : '') : nextAutoBillNo}
                    placeholder="Bill.No - 01"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono font-bold focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Date *</label>
                  <input
                    type="text"
                    name="date"
                    required
                    defaultValue={editingTransaction?.date || format(new Date(), 'dd-MM-yyyy')}
                    placeholder="07-09-2026"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Payment Mode</label>
                  <select
                    name="payment_mode"
                    defaultValue={editingTransaction?.payment_mode || 'Cash'}
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                  >
                    <option value="Cash">Cash Paid / Received</option>
                    <option value="Fampay">By Fampay</option>
                    <option value="UPI">UPI / GPay</option>
                    <option value="Bank">Bank Transfer</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">Item / Description *</label>
                <input
                  type="text"
                  name="item"
                  required
                  defaultValue={editingTransaction?.item || ''}
                  placeholder="e.g. Travel, Seal Purchase, Party Fund..."
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-emerald-600 dark:text-emerald-400">Credit (Income ₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    name="credit"
                    defaultValue={editingTransaction?.credit || ''}
                    placeholder="e.g. 4950"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-rose-600 dark:text-rose-400">Debit (Expense ₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    name="debit"
                    defaultValue={editingTransaction?.debit || ''}
                    placeholder="e.g. 60"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">Remark / Note</label>
                <input
                  type="text"
                  name="remark"
                  defaultValue={editingTransaction?.remark || ''}
                  placeholder="e.g. Cash Paid, By Fampay, Author Honorarium..."
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="pt-3 border-t border-border flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddTransactionOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-all cursor-pointer shadow-xs"
                >
                  {editingTransaction ? 'Save Changes' : isSubEntryMode ? 'Append Sub-Entry to Bottom' : 'Append Transaction to Bottom'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: ADD / EDIT STUDENT DONATION                                    */}
      {/* ===================================================================== */}
      {isAddDonationOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-border rounded-3xl max-w-lg w-full p-6 animate-in fade-in zoom-in-95 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <Users className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-foreground">
                    {editingDonation ? 'Edit Student Donation' : 'Add Student to Donation Sheet'}
                  </h3>
                  <p className="text-xs text-muted-foreground">Select workspace sheet (SS1 or SS2) and pledge details</p>
                </div>
              </div>
              <button onClick={() => setIsAddDonationOpen(false)} className="p-1 rounded-lg hover:bg-muted">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const sheet_name = (form.elements.namedItem('sheet_name') as HTMLSelectElement).value;
                const admission_no = (form.elements.namedItem('admission_no') as HTMLInputElement).value;
                const student_name = (form.elements.namedItem('student_name') as HTMLInputElement).value;
                const pledged_amount = Math.max(1, parseFloat((form.elements.namedItem('pledged_amount') as HTMLInputElement).value) || 250);
                const collected_amount = Math.max(0, parseFloat((form.elements.namedItem('collected_amount') as HTMLInputElement).value) || 0);
                const balance = Math.max(0, pledged_amount - collected_amount);
                const addition_status = (form.elements.namedItem('addition_status') as HTMLSelectElement).value as any;

                const status: 'paid' | 'partial' | 'pending' =
                  collected_amount >= pledged_amount ? 'paid' : collected_amount > 0 ? 'partial' : 'pending';

                if (editingDonation) {
                  await updateStudentDonation(editingDonation.id, {
                    sheet_name,
                    admission_no,
                    student_name,
                    pledged_amount,
                    collected_amount,
                    balance,
                    addition_status,
                    status,
                    receipt_no: collected_amount > 0 ? (editingDonation.receipt_no || `REC-${sheet_name}-${admission_no}`) : null,
                    payment_mode: collected_amount > 0 ? (editingDonation.payment_mode || 'Cash') : undefined,
                  });
                } else {
                  await addStudentDonation({
                    sheet_name,
                    admission_no,
                    student_name,
                    student_id: `AD-${admission_no}`,
                    batch_or_class: `${sheet_name} Batch`,
                    pledged_amount,
                    collected_amount,
                    balance,
                    addition_status,
                    status,
                    date: format(new Date(), 'dd-MM-yyyy'),
                    receipt_no: collected_amount > 0 ? `REC-${sheet_name}-${admission_no}` : null,
                    payment_mode: collected_amount > 0 ? 'Cash' : undefined,
                  });
                }

                setIsAddDonationOpen(false);
              }}
              className="space-y-4 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Target Sheet *</label>
                  <select
                    name="sheet_name"
                    defaultValue={editingDonation?.sheet_name || 'SS1'}
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-bold"
                  >
                    <option value="SS1">SS1 Workspace Sheet</option>
                    <option value="SS2">SS2 Workspace Sheet</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Admission No (Ad.No) *</label>
                  <input
                    type="text"
                    name="admission_no"
                    required
                    defaultValue={editingDonation?.admission_no || ''}
                    placeholder="e.g. 1008, 970..."
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">Student Name *</label>
                <input
                  type="text"
                  name="student_name"
                  required
                  defaultValue={editingDonation?.student_name || ''}
                  placeholder="e.g. MUHAMMED MINHAJ.KT"
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Amount (Target ₹) *</label>
                  <input
                    type="number"
                    name="pledged_amount"
                    required
                    defaultValue={editingDonation?.pledged_amount || 250}
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-emerald-600 dark:text-emerald-400">Paid Amount (₹)</label>
                  <input
                    type="number"
                    name="collected_amount"
                    defaultValue={editingDonation?.collected_amount || 0}
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">Addition Status *</label>
                <select
                  name="addition_status"
                  defaultValue={editingDonation?.addition_status || 'Added'}
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-bold"
                >
                  <option value="Added">Added</option>
                  <option value="Not Added">Not Added</option>
                </select>
              </div>

              <div className="pt-3 border-t border-border flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddDonationOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-all cursor-pointer shadow-xs"
                >
                  {editingDonation ? 'Save Student Record' : 'Add Student to Sheet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: ADD / EDIT HOLDING LOCATION                                    */}
      {/* ===================================================================== */}
      {isAddHoldingOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-border rounded-3xl max-w-md w-full p-6 animate-in fade-in zoom-in-95 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-primary" />
                <h3 className="font-bold text-sm text-foreground">Add Money Holding Location</h3>
              </div>
              <button onClick={() => setIsAddHoldingOpen(false)} className="p-1 rounded hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const account_name = (form.elements.namedItem('name') as HTMLInputElement).value;
                const account_type = (form.elements.namedItem('type') as HTMLSelectElement).value as any;
                const balance = parseFloat((form.elements.namedItem('balance') as HTMLInputElement).value) || 0;
                const custodian_name = (form.elements.namedItem('custodian') as HTMLInputElement).value;
                const notes = (form.elements.namedItem('notes') as HTMLInputElement).value;

                await addMoneyHolding({
                  account_name,
                  account_type,
                  balance,
                  custodian_name,
                  notes,
                });

                setIsAddHoldingOpen(false);
              }}
              className="space-y-3 text-xs"
            >
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Account / Holding Name *</label>
                <input
                  type="text"
                  name="name"
                  required
                  placeholder="e.g. Petty Cash Box, Backup Bank..."
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Category</label>
                  <select name="type" className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground">
                    <option value="bank">Bank Balance</option>
                    <option value="cash_in_hand">Cash In Hand</option>
                    <option value="debt">Debt / Receivables</option>
                    <option value="wallet">Digital Wallet</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Balance (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    name="balance"
                    required
                    placeholder="1000"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">Custodian Person</label>
                <input
                  type="text"
                  name="custodian"
                  placeholder="e.g. General Manager, Treasurer..."
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">Notes / Verification Details</label>
                <input
                  type="text"
                  name="notes"
                  placeholder="Verified on 07-11-2026"
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                />
              </div>

              <div className="pt-3 border-t border-border flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddHoldingOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 shadow-xs"
                >
                  Add Holding
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: EDIT HOLDING BALANCE                                           */}
      {/* ===================================================================== */}
      {editingHolding && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-border rounded-3xl max-w-sm w-full p-6 animate-in fade-in zoom-in-95 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h3 className="font-bold text-sm text-foreground">Update {editingHolding.account_name}</h3>
              <button onClick={() => setEditingHolding(null)} className="p-1 rounded hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const balance = parseFloat((form.elements.namedItem('balance') as HTMLInputElement).value) || 0;
                const custodian_name = (form.elements.namedItem('custodian') as HTMLInputElement).value;
                const notes = (form.elements.namedItem('notes') as HTMLInputElement).value;

                await updateMoneyHolding(editingHolding.id, {
                  balance,
                  custodian_name,
                  notes,
                });

                setEditingHolding(null);
              }}
              className="space-y-3 text-xs"
            >
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Updated Balance (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  name="balance"
                  required
                  defaultValue={editingHolding.balance}
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono text-base font-bold focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">Custodian Person</label>
                <input
                  type="text"
                  name="custodian"
                  defaultValue={editingHolding.custodian_name || ''}
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">Notes</label>
                <input
                  type="text"
                  name="notes"
                  defaultValue={editingHolding.notes || ''}
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground"
                />
              </div>

              <div className="pt-3 border-t border-border flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingHolding(null)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 shadow-xs"
                >
                  Save Balance
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: ADD / EDIT DEBT & CREDIT RECORD                                */}
      {/* ===================================================================== */}
      {isAddDebtOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-border rounded-3xl max-w-md w-full p-6 animate-in fade-in zoom-in-95 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <Scale className="h-5 w-5" />
                </div>
                <h3 className="font-extrabold text-base text-foreground">
                  {editingDebt ? 'Edit Debt / Credit Record' : 'Add Debt / Credit Record'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddDebtOpen(false)}
                className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const finalName = debtFormName.trim();
                if (!finalName) return;

                const resolvedType =
                  debtFormType === '__custom__'
                    ? debtFormCustomType.trim() || 'Uncategorized'
                    : debtFormType.trim() || 'Uncategorized';

                const amount = Math.max(0, parseFloat(debtFormAmount) || 0);
                const paid = Math.max(0, parseFloat(debtFormPaid) || 0);
                const balance = Math.max(0, amount - paid);

                if (editingDebt) {
                  await updateDebtEntry(editingDebt.id, {
                    name: finalName,
                    type: resolvedType,
                    amount,
                    paid,
                    balance,
                    status: debtFormStatus,
                  });
                } else {
                  await addDebtEntry({
                    name: finalName,
                    type: resolvedType,
                    amount,
                    paid,
                    status: debtFormStatus,
                  });
                }

                setIsAddDebtOpen(false);
              }}
              className="space-y-4 text-xs"
            >
              {/* Status Toggle: Debt vs Credit */}
              <div className="space-y-1.5">
                <label className="font-bold text-foreground block">Status (Debt / Credit) *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDebtFormStatus('Debt')}
                    className={cn(
                      'py-2.5 px-3 rounded-xl font-bold border transition-all cursor-pointer text-center',
                      debtFormStatus === 'Debt'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-background text-muted-foreground border-border hover:text-foreground'
                    )}
                  >
                    Debt
                  </button>
                  <button
                    type="button"
                    onClick={() => setDebtFormStatus('Credit')}
                    className={cn(
                      'py-2.5 px-3 rounded-xl font-bold border transition-all cursor-pointer text-center',
                      debtFormStatus === 'Credit'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-background text-muted-foreground border-border hover:text-foreground'
                    )}
                  >
                    Credit
                  </button>
                </div>
              </div>

              {/* Name */}
              <div className="space-y-1">
                <label className="font-bold text-foreground block">Name *</label>
                <input
                  type="text"
                  required
                  value={debtFormName}
                  onChange={(e) => setDebtFormName(e.target.value)}
                  placeholder="Enter person or party name..."
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              {/* Type Group */}
              <div className="space-y-1.5">
                <label className="font-bold text-foreground block">Type Group</label>
                <select
                  value={debtFormType}
                  onChange={(e) => setDebtFormType(e.target.value)}
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {Array.from(new Set(['Book Due', 'Other Due', ...allDebtTypes.filter((t) => t !== 'Uncategorized')])).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  <option value="Uncategorized">Uncategorized</option>
                  <option value="__custom__">+ Create New Type Group...</option>
                </select>
                {debtFormType === '__custom__' && (
                  <input
                    type="text"
                    required
                    value={debtFormCustomType}
                    onChange={(e) => setDebtFormCustomType(e.target.value)}
                    placeholder="e.g. Print Due, Travel Advance, Event Credit..."
                    className="w-full bg-background border border-primary/50 rounded-xl px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                )}
              </div>

              {/* Amount & Paid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-foreground block">Amount (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={debtFormAmount}
                    onChange={(e) => setDebtFormAmount(e.target.value)}
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-foreground block">Paid (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={debtFormPaid}
                    onChange={(e) => setDebtFormPaid(e.target.value)}
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              {/* Live Balance Preview */}
              {(() => {
                const amt = Math.max(0, parseFloat(debtFormAmount) || 0);
                const pd = Math.max(0, parseFloat(debtFormPaid) || 0);
                const bal = Math.max(0, amt - pd);
                return (
                  <div className="p-3 rounded-2xl bg-muted/40 border border-border flex items-center justify-between">
                    <span className="font-bold text-muted-foreground">Calculated Balance</span>
                    <span className={cn('font-mono text-sm font-black', bal > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400')}>
                      ₹{bal.toLocaleString('en-IN')} {bal <= 0 ? '(Cleared)' : ''}
                    </span>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsAddDebtOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 cursor-pointer shadow-xs"
                >
                  {editingDebt ? 'Save Changes' : 'Add & Sync to Sheet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Google Sheet Linking & Apps Script Code Modal */}
      {isScriptModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-card border border-border rounded-3xl max-w-2xl w-full p-6 space-y-4 animate-in fade-in zoom-in-95 max-h-[92vh] flex flex-col overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-emerald-500" />
                <h3 className="font-bold text-base text-foreground">Link Google Sheet &amp; Apps Script</h3>
              </div>
              <button
                onClick={() => setIsScriptModalOpen(false)}
                className="text-muted-foreground hover:text-foreground p-1 rounded-lg cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Editable Sheet Connection Form */}
            <div className="space-y-3 text-xs bg-muted/30 p-4 rounded-2xl border border-border">
              <div className="space-y-1">
                <label className="font-bold text-foreground block">Google Sheet URL *</label>
                <input
                  type="url"
                  value={cfgSheetUrl}
                  onChange={(e) => setCfgSheetUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit"
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono text-[11px] focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-foreground block">Apps Script Web App URL (For 2-Way Push &amp; Private Sheets)</label>
                <input
                  type="url"
                  value={cfgWebhookUrl}
                  onChange={(e) => setCfgWebhookUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec (leave empty to pull via public Sheet link)"
                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono text-[11px] focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground block">Ledger Book Tab</label>
                  <input
                    type="text"
                    value={cfgLedgerTab}
                    onChange={(e) => setCfgLedgerTab(e.target.value)}
                    placeholder="Income & Expense"
                    className="w-full bg-background border border-border rounded-xl px-3 py-1.5 text-foreground font-mono text-[11px]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground block">SS1 Donation Tab</label>
                  <input
                    type="text"
                    value={cfgSs1Tab}
                    onChange={(e) => setCfgSs1Tab(e.target.value)}
                    placeholder="SS1 (250)"
                    className="w-full bg-background border border-border rounded-xl px-3 py-1.5 text-foreground font-mono text-[11px]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground block">SS2 Donation Tab</label>
                  <input
                    type="text"
                    value={cfgSs2Tab}
                    onChange={(e) => setCfgSs2Tab(e.target.value)}
                    placeholder="SS2 (250)"
                    className="w-full bg-background border border-border rounded-xl px-3 py-1.5 text-foreground font-mono text-[11px]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground block">Debt &amp; Credit Tab</label>
                  <input
                    type="text"
                    value={cfgDebtTab}
                    onChange={(e) => setCfgDebtTab(e.target.value)}
                    placeholder="Debt"
                    className="w-full bg-background border border-border rounded-xl px-3 py-1.5 text-foreground font-mono text-[11px]"
                  />
                </div>
              </div>

              {cfgSavedMsg && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{cfgSavedMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const cleanUrl = cfgSheetUrl.trim();
                    const idMatch = cleanUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
                    updateSheetConfig({
                      google_sheet_url: cleanUrl || FALLBACK_SHEET_URL,
                      google_sheet_csv_url: idMatch ? `https://docs.google.com/spreadsheets/d/${idMatch[1]}/export?format=csv` : undefined,
                      apps_script_url: cfgWebhookUrl.trim(),
                      ledger_sheet_name: cfgLedgerTab.trim() || 'Income & Expense',
                      ss1_sheet_name: cfgSs1Tab.trim() || 'SS1 (250)',
                      ss2_sheet_name: cfgSs2Tab.trim() || 'SS2 (250)',
                      debt_sheet_name: cfgDebtTab.trim() || 'Debt',
                    });
                    setCfgSavedMsg('Sheet configuration saved! Click Sync in any tab to pull live data.');
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer shadow-xs"
                >
                  Save Sheet Link
                </button>
              </div>
            </div>

            <div className="text-xs text-muted-foreground space-y-2">
              <div className="font-bold text-foreground">Apps Script Setup (for 2-Way Sync)</div>
              <ol className="list-decimal list-inside space-y-1 font-mono text-[11px] bg-muted/40 p-3 rounded-xl border border-border">
                <li>Open your new Google Sheet &gt; Extensions &gt; Apps Script</li>
                <li>Replace all code with the script below and Save</li>
                <li>Click <strong>Deploy &gt; New deployment &gt; Web app</strong></li>
                <li>Execute as: <strong>Me</strong> | Who has access: <strong>Anyone</strong></li>
                <li>Copy the Web App URL (ends with <code>/exec</code>) and paste it above</li>
              </ol>
            </div>

            <div className="relative max-h-56 bg-zinc-950 rounded-2xl border border-zinc-800 p-3 font-mono text-[11px] text-zinc-200 overflow-y-auto">
              <pre className="whitespace-pre-wrap">{APPS_SCRIPT_CODE}</pre>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-border">
              <span className="text-[11px] text-muted-foreground">
                Tabs: <strong className="text-foreground">Income &amp; Expense</strong>, <strong className="text-foreground">SS1 (250)</strong>, <strong className="text-foreground">SS2 (250)</strong>, <strong className="text-foreground">Debt</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsScriptModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold text-xs cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      navigator.clipboard.writeText(APPS_SCRIPT_CODE);
                      setIsScriptCopied(true);
                      setTimeout(() => setIsScriptCopied(false), 3000);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  {isScriptCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{isScriptCopied ? 'Copied!' : 'Copy Script Code'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* 2-Step Delete Verification Modal */}
      {deleteTarget && (
        <TwoStepDeleteModal
          isOpen={deleteTarget.isOpen}
          title={deleteTarget.title}
          itemTitle={deleteTarget.itemTitle}
          itemDetails={deleteTarget.itemDetails}
          onClose={() => setDeleteTarget(null)}
          onConfirmDelete={deleteTarget.onConfirm}
        />
      )}
    </div>
  );
}
