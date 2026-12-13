'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useData } from '@/lib/context/data-context';
import { AuthorProfile } from '@/types/database';
import { User, MapPin, Building2, Plus, ChevronDown, Check, Link2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AuthorAutocompleteInputProps {
  value: string;
  onChange: (value: string) => void;
  onSelectAuthor?: (author: AuthorProfile) => void;
  placeholder?: string;
  className?: string;
  allowQuickSave?: boolean;
}

export function AuthorAutocompleteInput({
  value,
  onChange,
  onSelectAuthor,
  placeholder = 'Select or type saved author name...',
  className,
  allowQuickSave = true,
}: AuthorAutocompleteInputProps) {
  const { authors, addAuthor } = useData();
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [quickSavedMsg, setQuickSavedMsg] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const lastAutoMatchedIdRef = useRef<string | null>(null);

  // Source strictly from active authors saved in System Control Settings
  const savedControlAuthors = useMemo(() => {
    return authors
      .filter((a) => a.is_active !== false)
      .slice()
      .sort((a, b) => a.full_name.localeCompare(b.full_name));
  }, [authors]);

  const filteredAuthors = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return savedControlAuthors.slice(0, 20);
    return savedControlAuthors
      .filter((a) => {
        return (
          a.full_name.toLowerCase().includes(q) ||
          (a.pen_name && a.pen_name.toLowerCase().includes(q)) ||
          (a.institution && a.institution.toLowerCase().includes(q)) ||
          (a.district && a.district.toLowerCase().includes(q))
        );
      })
      .slice(0, 20);
  }, [savedControlAuthors, value]);

  const exactSavedAuthor = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return null;
    return savedControlAuthors.find((a) => a.full_name.trim().toLowerCase() === q) || null;
  }, [savedControlAuthors, value]);

  // Auto-connect profile link when typed text exactly matches a Control Settings author
  useEffect(() => {
    if (exactSavedAuthor && lastAutoMatchedIdRef.current !== exactSavedAuthor.id) {
      lastAutoMatchedIdRef.current = exactSavedAuthor.id;
      onSelectAuthor?.(exactSavedAuthor);
    } else if (!exactSavedAuthor) {
      lastAutoMatchedIdRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exactSavedAuthor?.id]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    setHighlightIdx(0);
  }, [value, isOpen]);

  const handlePick = (author: AuthorProfile) => {
    lastAutoMatchedIdRef.current = author.id;
    onChange(author.full_name);
    onSelectAuthor?.(author);
    setIsOpen(false);
  };

  const handleQuickSave = async () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const saved = await addAuthor({
      full_name: trimmed,
      country: 'India',
      is_active: true,
    });
    lastAutoMatchedIdRef.current = saved.id;
    onChange(saved.full_name);
    onSelectAuthor?.(saved);
    setQuickSavedMsg(`Saved "${saved.full_name}" to Control Settings`);
    setTimeout(() => setQuickSavedMsg(null), 2500);
    setIsOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setIsOpen(true);
      return;
    }
    if (!isOpen) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((prev) => Math.min(filteredAuthors.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Enter' && filteredAuthors[highlightIdx]) {
      e.preventDefault();
      handlePick(filteredAuthors[highlightIdx]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative">
        <input
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          className={cn(
            'w-full bg-background border border-border rounded-lg pl-3 pr-8 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs',
            exactSavedAuthor && 'border-emerald-500/50',
            className
          )}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setIsOpen((prev) => !prev)}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
          title="Open Control Settings Authors dropdown"
        >
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', isOpen && 'rotate-180')} />
        </button>
      </div>

      {exactSavedAuthor && (
        <div className="mt-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
          <Check className="h-3 w-3 shrink-0" />
          <span className="truncate">
            Control Settings Author{exactSavedAuthor.profile_link ? ' · Profile link auto-connected' : ''}
          </span>
        </div>
      )}

      {quickSavedMsg && !exactSavedAuthor && (
        <div className="mt-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
          <Check className="h-3 w-3" />
          <span>{quickSavedMsg}</span>
        </div>
      )}

      {isOpen && (
        <div className="absolute left-0 right-0 mt-1 z-50 bg-card border border-border rounded-xl shadow-xl overflow-hidden max-h-60 flex flex-col">
          <div className="px-3 py-1.5 bg-muted/50 border-b border-border flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            <span>Control Settings Authors</span>
            <span className="font-mono">{filteredAuthors.length} / {savedControlAuthors.length}</span>
          </div>

          <div className="overflow-y-auto divide-y divide-border/50">
            {filteredAuthors.length === 0 ? (
              <div className="px-3 py-3 text-[11px] text-muted-foreground">
                {savedControlAuthors.length === 0
                  ? 'No authors saved in System Control yet. Add authors in System Control → Authors Directory or save below.'
                  : 'No matching saved author found in Control Settings.'}
              </div>
            ) : (
              filteredAuthors.map((author, idx) => {
                const isSelected = author.full_name.trim().toLowerCase() === value.trim().toLowerCase();
                return (
                  <button
                    key={author.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handlePick(author);
                    }}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    className={cn(
                      'w-full text-left px-3 py-2 transition-colors flex items-center justify-between gap-2 cursor-pointer',
                      idx === highlightIdx ? 'bg-primary/10' : 'hover:bg-muted/60'
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <User className="h-3 w-3 text-primary shrink-0" />
                        <span className="font-bold text-xs text-foreground truncate">
                          {author.full_name}
                        </span>
                        {author.age ? (
                          <span className="text-[10px] px-1.5 rounded bg-muted text-muted-foreground font-mono shrink-0">
                            {author.age}y
                          </span>
                        ) : null}
                      </div>
                      {(author.institution || author.district) && (
                        <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5 truncate">
                          {author.institution && (
                            <span className="inline-flex items-center gap-0.5 truncate">
                              <Building2 className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">{author.institution}</span>
                            </span>
                          )}
                          {author.district && (
                            <span className="inline-flex items-center gap-0.5 shrink-0">
                              <MapPin className="h-2.5 w-2.5 shrink-0" />
                              <span>{author.district}</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {author.profile_link && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          title={author.profile_link}
                        >
                          <Link2 className="h-2.5 w-2.5" />
                          <span>Link</span>
                        </span>
                      )}
                      {isSelected && <Check className="h-3.5 w-3.5 text-primary" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {allowQuickSave && value.trim().length >= 2 && !exactSavedAuthor && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleQuickSave();
              }}
              className="w-full px-3 py-2 bg-primary/10 hover:bg-primary/20 border-t border-border text-primary font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save &quot;{value.trim()}&quot; to Control Settings Authors</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
