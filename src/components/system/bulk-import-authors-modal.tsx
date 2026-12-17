'use client';

import React, { useState, useRef, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { useData } from '@/lib/context/data-context';
import { calculateAgeFromDob, cn } from '@/lib/utils';
import {
  X,
  FileSpreadsheet,
  UploadCloud,
  Download,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Info,
  ArrowRight,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { isValid } from 'date-fns';

interface ParsedAuthorRow {
  id: string;
  full_name: string;
  pen_name: string;
  dob: string;
  age: number | null;
  school: string;
  phone: string;
  email: string;
  profile_link: string;
  district: string;
  state: string;
  country: string;
  isValid: boolean;
  validationError?: string;
}

interface BulkImportAuthorsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (result: { added: number; updated: number; skipped: number }) => void;
}

export function BulkImportAuthorsModal({
  isOpen,
  onClose,
  onSuccess,
}: BulkImportAuthorsModalProps) {
  const { authors, bulkUpsertAuthors } = useData();

  const [file, setFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedAuthorRow[]>([]);
  const [updateExisting, setUpdateExisting] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const existingAuthorNames = useMemo(() => {
    return new Set(authors.map((a) => a.full_name.trim().toLowerCase()));
  }, [authors]);

  if (!isOpen) return null;

  const normalizeKey = (key: string): string => {
    return key.toLowerCase().replace(/[\s_\-./()]/g, '');
  };

  // Parse DOB from Excel serial number, Date object, DD/MM/YYYY, DD-MM-YYYY, or YYYY-MM-DD -> YYYY-MM-DD
  const parseSpreadsheetDob = (val: unknown): string => {
    if (val === undefined || val === null || val === '') return '';

    if (typeof val === 'number' && !isNaN(val)) {
      try {
        const dateObj = XLSX.SSF.parse_date_code(val);
        if (dateObj && dateObj.y && dateObj.m && dateObj.d) {
          const yyyy = String(dateObj.y).padStart(4, '0');
          const mm = String(dateObj.m).padStart(2, '0');
          const dd = String(dateObj.d).padStart(2, '0');
          return `${yyyy}-${mm}-${dd}`;
        }
      } catch {}
    }

    if (val instanceof Date && isValid(val)) {
      const yyyy = val.getFullYear();
      const mm = String(val.getMonth() + 1).padStart(2, '0');
      const dd = String(val.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }

    const str = String(val).trim();
    if (!str) return '';

    // Handle DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
    const dmyMatch = str.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
    if (dmyMatch) {
      const p1 = parseInt(dmyMatch[1], 10);
      const p2 = parseInt(dmyMatch[2], 10);
      let year = parseInt(dmyMatch[3], 10);
      if (year < 100) year += year <= 30 ? 2000 : 1900;

      // Default to DD/MM/YYYY unless second segment > 12 (then MM/DD/YYYY)
      const day = p2 > 12 ? p2 : p1;
      const month = p2 > 12 ? p1 : p2;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
    }

    // Handle YYYY-MM-DD or YYYY/MM/DD
    const ymdMatch = str.match(/^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})/);
    if (ymdMatch) {
      return `${ymdMatch[1]}-${String(parseInt(ymdMatch[2], 10)).padStart(2, '0')}-${String(parseInt(ymdMatch[3], 10)).padStart(2, '0')}`;
    }

    const parsed = new Date(str);
    if (isValid(parsed) && !isNaN(parsed.getTime())) {
      const yyyy = parsed.getFullYear();
      const mm = String(parsed.getMonth() + 1).padStart(2, '0');
      const dd = String(parsed.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }

    return str;
  };

  const formatPhoneCell = (val: unknown): string => {
    if (val === undefined || val === null || val === '') return '';
    if (typeof val === 'number') {
      return Math.trunc(val).toString();
    }
    return String(val).trim();
  };

  const handleFileProcess = async (uploadedFile: File) => {
    setParseError(null);
    setIsProcessing(true);
    setFile(uploadedFile);

    try {
      const buffer = await uploadedFile.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
      const sheetName = workbook.SheetNames[0];

      if (!sheetName) {
        setParseError('The uploaded file contains no sheets.');
        setParsedRows([]);
        return;
      }

      const sheet = workbook.Sheets[sheetName];
      const rawRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet, {
        defval: '',
        blankrows: false,
      });

      if (!rawRows || rawRows.length === 0) {
        setParseError('The uploaded spreadsheet has no data rows.');
        setParsedRows([]);
        return;
      }

      const rows: ParsedAuthorRow[] = rawRows.map((rawRow, idx) => {
        const rowMap: Record<string, unknown> = {};
        Object.entries(rawRow).forEach(([k, v]) => {
          rowMap[normalizeKey(k)] = v;
        });

        const full_name = String(
          rowMap['name'] ??
            rowMap['fullname'] ??
            rowMap['authorname'] ??
            rowMap['author'] ??
            rowMap['studentname'] ??
            rowMap['writer'] ??
            ''
        ).trim();

        const pen_name = String(
          rowMap['penname'] ?? rowMap['alias'] ?? ''
        ).trim();

        const dobRaw =
          rowMap['dob'] ??
          rowMap['dateofbirth'] ??
          rowMap['birthdate'] ??
          rowMap['birthday'] ??
          '';
        const dob = parseSpreadsheetDob(dobRaw);

        const rawAgeVal = rowMap['age'] ?? rowMap['years'] ?? '';
        const parsedManualAge = rawAgeVal !== '' ? parseInt(String(rawAgeVal).trim(), 10) : NaN;
        const calculatedDobAge = dob ? calculateAgeFromDob(dob) : null;
        const age =
          !isNaN(parsedManualAge) && parsedManualAge > 0 && parsedManualAge <= 120
            ? parsedManualAge
            : calculatedDobAge;

        const school = String(
          rowMap['school'] ??
            rowMap['schoolname'] ??
            rowMap['institution'] ??
            rowMap['institutionname'] ??
            rowMap['college'] ??
            rowMap['campus'] ??
            rowMap['organization'] ??
            ''
        ).trim();

        const phone = formatPhoneCell(
          rowMap['phone'] ??
            rowMap['phonenumber'] ??
            rowMap['mobile'] ??
            rowMap['mobilenumber'] ??
            rowMap['contact'] ??
            rowMap['contactnumber'] ??
            rowMap['whatsapp'] ??
            rowMap['tel'] ??
            ''
        );

        const email = String(
          rowMap['email'] ??
            rowMap['emailid'] ??
            rowMap['emailaddress'] ??
            rowMap['mail'] ??
            ''
        ).trim();

        const profile_link = String(
          rowMap['authorlink'] ??
            rowMap['profilelink'] ??
            rowMap['link'] ??
            rowMap['url'] ??
            rowMap['profileurl'] ??
            rowMap['profile'] ??
            rowMap['website'] ??
            ''
        ).trim();

        const district = String(rowMap['district'] ?? '').trim();
        const state = String(rowMap['state'] ?? '').trim();
        const country = String(rowMap['country'] ?? '').trim() || 'India';

        let isValidRow = true;
        let validationError: string | undefined;
        if (!full_name) {
          isValidRow = false;
          validationError = 'Missing Name (Required)';
        }

        return {
          id: `author-row-${idx}-${Date.now()}`,
          full_name,
          pen_name,
          dob,
          age,
          school,
          phone,
          email,
          profile_link,
          district,
          state,
          country,
          isValid: isValidRow,
          validationError,
        };
      });

      setParsedRows(rows);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to read file. Please check formatting.';
      setParseError(msg);
      setParsedRows([]);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadTemplate = (type: 'xlsx' | 'csv') => {
    const sampleData = [
      {
        Name: 'Amina Farooq',
        DOB: '2011-05-14',
        School: 'Darul Huda Academy',
        Phone: '9876543210',
        Email: 'amina.farooq@example.com',
        'Author Link': 'https://www.chromadiaries.in/profile/amina-farooq',
      },
      {
        Name: 'Muhammed Jalal',
        DOB: '2010-11-22',
        School: 'Crescent Public School',
        Phone: '9847012345',
        Email: 'jalal.writer@example.com',
        'Author Link': 'https://www.chromadiaries.in/profile/muhammed-jalal',
      },
    ];

    const worksheet = XLSX.utils.json_to_sheet(sampleData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Authors');

    const fileName = `ChromaDiaries_Authors_Bulk_Template.${type}`;
    if (type === 'xlsx') {
      XLSX.writeFile(workbook, fileName);
    } else {
      XLSX.writeFile(workbook, fileName, { bookType: 'csv' });
    }
  };

  const handleRemoveRow = (rowId: string) => {
    setParsedRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const stats = useMemo(() => {
    let newCount = 0;
    let updateCount = 0;
    let skipCount = 0;
    let invalidCount = 0;
    const seenInFile = new Set<string>();

    for (const r of parsedRows) {
      if (!r.isValid) {
        invalidCount++;
        continue;
      }
      const key = r.full_name.trim().toLowerCase();
      const existsInDir = existingAuthorNames.has(key) || seenInFile.has(key);
      if (existsInDir) {
        if (updateExisting) updateCount++;
        else skipCount++;
      } else {
        newCount++;
        seenInFile.add(key);
      }
    }

    return {
      newCount,
      updateCount,
      skipCount,
      invalidCount,
      actionableCount: newCount + updateCount,
    };
  }, [parsedRows, existingAuthorNames, updateExisting]);

  const handleConfirmImport = async () => {
    const validRows = parsedRows.filter((r) => r.isValid);
    if (validRows.length === 0 || stats.actionableCount === 0) return;

    setIsImporting(true);
    try {
      const payload = validRows.map((r) => ({
        full_name: r.full_name,
        pen_name: r.pen_name || null,
        dob: r.dob || null,
        age: r.age ?? calculateAgeFromDob(r.dob),
        institution: r.school || null,
        phone: r.phone || null,
        email: r.email || null,
        profile_link: r.profile_link || null,
        district: r.district || null,
        state: r.state || null,
        country: r.country || 'India',
        is_active: true,
      }));

      const result = await bulkUpsertAuthors(payload, { updateExisting });
      onSuccess?.(result);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to import authors.';
      setParseError(msg);
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-card border border-border rounded-3xl max-w-5xl w-full p-6 space-y-5 shadow-2xl relative max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-extrabold text-base text-foreground">
                  Bulk Import Authors (Excel / CSV)
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                  AUTHORS DIRECTORY
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Import multiple authors at once with <strong>Name, DOB, School, Phone, Email, Author Link</strong>. Automatically feeds the Control Settings dropdown and Writings Report.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground cursor-pointer p-1 rounded-lg"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto flex-1 pr-1 text-xs">
          {/* Template Download & Duplicate Policy Bar */}
          <div className="p-4 rounded-2xl bg-muted/40 border border-border flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-[11px] font-bold text-foreground">
                Required &amp; Supported Columns
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['Name *', 'DOB', 'School', 'Phone', 'Email', 'Author Link'].map((col) => (
                  <span
                    key={col}
                    className={cn(
                      'px-2 py-0.5 rounded-md font-mono text-[10px] font-bold border',
                      col.includes('*')
                        ? 'bg-primary/10 text-primary border-primary/30'
                        : 'bg-background text-foreground border-border'
                    )}
                  >
                    {col}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
              <span className="text-[11px] text-muted-foreground">Download Template:</span>
              <button
                type="button"
                onClick={() => handleDownloadTemplate('xlsx')}
                className="px-2.5 py-1.5 rounded-lg bg-background border border-border hover:bg-muted text-foreground text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
              >
                <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTemplate('csv')}
                className="px-2.5 py-1.5 rounded-lg bg-background border border-border hover:bg-muted text-foreground text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
              >
                <Download className="h-3.5 w-3.5 text-primary" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          {/* Duplicate Match Toggle */}
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-card border border-border cursor-pointer hover:bg-muted/20 transition-colors">
            <div className="flex items-center gap-2.5">
              <RefreshCw className="h-4 w-4 text-primary shrink-0" />
              <div>
                <div className="font-bold text-foreground">
                  Update existing authors if Name already exists
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {updateExisting
                    ? 'Matching names will be updated with new DOB, School, Phone, Email & Author Link from the file.'
                    : 'Matching names will be skipped; only brand-new authors will be added.'}
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={updateExisting}
              onChange={(e) => setUpdateExisting(e.target.checked)}
              className="h-4 w-4 accent-primary cursor-pointer"
            />
          </label>

          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) handleFileProcess(dropped);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              'border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all flex flex-col items-center justify-center space-y-2',
              isDragging
                ? 'border-primary bg-primary/5 scale-[0.99]'
                : file
                ? 'border-emerald-500/40 bg-emerald-500/5'
                : 'border-border hover:border-primary/50 hover:bg-muted/30'
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) handleFileProcess(picked);
              }}
            />

            <div className="h-10 w-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <UploadCloud className="h-5 w-5" />
            </div>

            <div>
              <div className="font-bold text-sm text-foreground">
                {isProcessing
                  ? 'Reading spreadsheet...'
                  : file
                  ? file.name
                  : 'Click to upload or drag & drop Excel / CSV file'}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Supports .xlsx, .xls, and .csv files with Name, DOB, School, Phone, Email, Author Link
              </p>
            </div>

            {file && !isProcessing && (
              <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                {(file.size / 1024).toFixed(1)} KB • {parsedRows.length} rows detected
              </span>
            )}
          </div>

          {parseError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Preview Table */}
          {parsedRows.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-xs text-foreground uppercase tracking-wider">
                    Parsed Authors Preview
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono">
                    {stats.newCount} New
                  </span>
                  {stats.updateCount > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 font-mono">
                      {stats.updateCount} Update
                    </span>
                  )}
                  {stats.skipCount > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-mono">
                      {stats.skipCount} Skip
                    </span>
                  )}
                  {stats.invalidCount > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 font-mono">
                      {stats.invalidCount} Invalid
                    </span>
                  )}
                </div>
              </div>

              <div className="border border-border rounded-2xl overflow-hidden max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-muted/95 backdrop-blur-xs border-b border-border text-[10px] uppercase font-bold text-muted-foreground tracking-wider z-10">
                    <tr>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Name</th>
                      <th className="py-2.5 px-3">DOB (Age)</th>
                      <th className="py-2.5 px-3">School</th>
                      <th className="py-2.5 px-3">Phone</th>
                      <th className="py-2.5 px-3">Email</th>
                      <th className="py-2.5 px-3">Author Link</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {parsedRows.map((row) => {
                      const existsInDir = row.isValid && existingAuthorNames.has(row.full_name.trim().toLowerCase());
                      return (
                        <tr
                          key={row.id}
                          className={cn(
                            'hover:bg-muted/30 transition-colors',
                            !row.isValid && 'bg-rose-500/5'
                          )}
                        >
                          <td className="py-2 px-3 whitespace-nowrap">
                            {!row.isValid ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-500">
                                <AlertTriangle className="h-3 w-3" />
                                <span>{row.validationError}</span>
                              </span>
                            ) : existsInDir ? (
                              updateExisting ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                                  <RefreshCw className="h-3 w-3" />
                                  <span>Update</span>
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold text-muted-foreground">Skip</span>
                              )
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="h-3 w-3" />
                                <span>New</span>
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-bold text-foreground max-w-[150px] truncate">
                            {row.full_name || <span className="text-rose-500 italic">[Empty Name]</span>}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap font-mono text-[11px] text-foreground">
                            {row.dob ? (
                              <span>
                                {row.dob}
                                {row.age ? <span className="text-muted-foreground"> ({row.age}y)</span> : ''}
                              </span>
                            ) : row.age ? (
                              <span>{row.age}y</span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-foreground max-w-[150px] truncate">
                            {row.school || <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                            {row.phone || '—'}
                          </td>
                          <td className="py-2 px-3 text-[11px] text-muted-foreground max-w-[150px] truncate">
                            {row.email || '—'}
                          </td>
                          <td className="py-2 px-3 text-[11px] max-w-[150px] truncate">
                            {row.profile_link ? (
                              <a
                                href={row.profile_link}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-primary hover:underline font-mono"
                              >
                                <span className="truncate max-w-[120px]">{row.profile_link}</span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.id)}
                              className="p-1 rounded text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                              title="Exclude from import"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="p-3 rounded-xl bg-muted/30 border border-border/70 flex items-start gap-2 text-[11px] text-muted-foreground">
                <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <div>
                  Imported authors automatically appear in the Control Settings dropdown when creating/editing writings, auto-connect their Author Link, and calculate age groups directly from DOB in the Writings Report.
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-border flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold text-xs transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleConfirmImport}
            disabled={isImporting || stats.actionableCount === 0}
            className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center gap-2 hover:bg-primary/90 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {isImporting ? (
              <span>Importing {stats.actionableCount} Authors...</span>
            ) : (
              <>
                <FileSpreadsheet className="h-4 w-4" />
                <span>Confirm &amp; Import {stats.actionableCount} Authors</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
