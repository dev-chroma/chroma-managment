'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Printer, Download, ChevronDown, FileText, History, FileSpreadsheet } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ExportOptionsMenuProps {
  onNormalPdf: () => void;
  onLogsPdf: () => void;
  onNormalCsv: () => void;
  onLogsCsv: () => void;
  csvLabel?: string;
  pdfLabel?: string;
  primaryCsv?: boolean;
}

export function ExportOptionsMenu({
  onNormalPdf,
  onLogsPdf,
  onNormalCsv,
  onLogsCsv,
  csvLabel = 'Export CSV',
  pdfLabel = 'Export PDF',
  primaryCsv = false,
}: ExportOptionsMenuProps) {
  const [openMenu, setOpenMenu] = useState<'pdf' | 'csv' | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    if (openMenu) {
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleKey);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openMenu]);

  return (
    <div ref={containerRef} className="flex items-center gap-2">
      {/* PDF 2-Option Dropdown */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpenMenu((prev) => (prev === 'pdf' ? null : 'pdf'))}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card text-foreground text-xs font-semibold hover:bg-muted transition-colors cursor-pointer shadow-xs"
          title="Print / Export as PDF (Normal or With Status Logs)"
        >
          <Printer className="h-3.5 w-3.5 text-primary" />
          <span>{pdfLabel}</span>
          <ChevronDown className={cn('h-3.5 w-3.5 text-muted-foreground transition-transform', openMenu === 'pdf' && 'rotate-180')} />
        </button>

        {openMenu === 'pdf' && (
          <div className="absolute right-0 mt-1.5 w-64 rounded-2xl border border-border bg-card shadow-xl p-1.5 z-50 animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onNormalPdf();
              }}
              className="w-full flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-muted text-left transition-colors cursor-pointer"
            >
              <span className="p-1.5 rounded-lg bg-primary/10 text-primary shrink-0 mt-0.5">
                <FileText className="h-3.5 w-3.5" />
              </span>
              <div>
                <div className="text-xs font-bold text-foreground">Normal Print (PDF)</div>
                <div className="text-[10px] text-muted-foreground mt-0.5">Workspace data only</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onLogsPdf();
              }}
              className="w-full flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-muted text-left transition-colors cursor-pointer"
            >
              <span className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5">
                <History className="h-3.5 w-3.5" />
              </span>
              <div>
                <div className="text-xs font-bold text-foreground">PDF with Status &amp; Activity Logs</div>
                <div className="text-[10px] text-muted-foreground mt-0.5">Includes status change dates &amp; history</div>
              </div>
            </button>
          </div>
        )}
      </div>

      {/* CSV 2-Option Dropdown */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpenMenu((prev) => (prev === 'csv' ? null : 'csv'))}
          className={cn(
            'flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-xs',
            primaryCsv
              ? 'bg-primary text-primary-foreground hover:bg-primary/90 font-bold'
              : 'border border-border bg-card text-foreground hover:bg-muted'
          )}
          title="Export as CSV / Excel (Normal or With Status Logs)"
        >
          {primaryCsv ? <FileSpreadsheet className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
          <span>{csvLabel}</span>
          <ChevronDown
            className={cn(
              'h-3.5 w-3.5 transition-transform',
              primaryCsv ? 'text-primary-foreground/80' : 'text-muted-foreground',
              openMenu === 'csv' && 'rotate-180'
            )}
          />
        </button>

        {openMenu === 'csv' && (
          <div className="absolute right-0 mt-1.5 w-64 rounded-2xl border border-border bg-card shadow-xl p-1.5 z-50 animate-in fade-in zoom-in-95">
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onNormalCsv();
              }}
              className="w-full flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-muted text-left transition-colors cursor-pointer"
            >
              <span className="p-1.5 rounded-lg bg-primary/10 text-primary shrink-0 mt-0.5">
                <FileSpreadsheet className="h-3.5 w-3.5" />
              </span>
              <div>
                <div className="text-xs font-bold text-foreground">Normal Export (CSV)</div>
                <div className="text-[10px] text-muted-foreground mt-0.5">Workspace data only</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onLogsCsv();
              }}
              className="w-full flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-muted text-left transition-colors cursor-pointer"
            >
              <span className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5">
                <History className="h-3.5 w-3.5" />
              </span>
              <div>
                <div className="text-xs font-bold text-foreground">CSV with Status &amp; Activity Logs</div>
                <div className="text-[10px] text-muted-foreground mt-0.5">Includes status change dates &amp; log ledger</div>
              </div>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
