'use client';

import React from 'react';
import { FileText, ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';

interface GoogleDocsButtonProps {
  url?: string | null;
  onMissingClick?: () => void;
  linkedLabel?: string;
  missingLabel?: string;
  compact?: boolean;
  circle?: boolean;
  className?: string;
}

export function normalizeGoogleDocHref(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/**
 * Renders a redirect button to Google Docs when a link is present,
 * or a red button when no Google Docs link has been provided.
 */
export function GoogleDocsButton({
  url,
  onMissingClick,
  linkedLabel = 'Google Docs',
  missingLabel = 'Google Docs',
  compact = false,
  circle = false,
  className,
}: GoogleDocsButtonProps) {
  const href = normalizeGoogleDocHref(url);
  const sizeClass = circle
    ? 'h-8 w-8 rounded-full justify-center'
    : compact
    ? 'px-2.5 py-0.5 rounded-lg'
    : 'px-2.5 py-1 rounded-lg';

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        title={circle ? `Open Google Docs: ${href}` : href}
        aria-label={`Open Google Docs (${href})`}
        className={cn(
          'inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-2xs transition-colors',
          sizeClass,
          className
        )}
      >
        <FileText className={cn('shrink-0', circle ? 'h-4 w-4' : 'h-3 w-3')} />
        {!circle && (
          <>
            <span>{linkedLabel}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </>
        )}
      </a>
    );
  }

  if (onMissingClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onMissingClick();
        }}
        title="Google Docs link not added yet — click to add"
        aria-label="Google Docs link missing — click to add"
        className={cn(
          'inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] shadow-2xs transition-colors cursor-pointer',
          sizeClass,
          className
        )}
      >
        <FileText className={cn('shrink-0', circle ? 'h-4 w-4' : 'h-3 w-3')} />
        {!circle && <span>{missingLabel}</span>}
      </button>
    );
  }

  return (
    <span
      title="No Google Docs link added yet"
      aria-label="No Google Docs link added"
      className={cn(
        'inline-flex items-center gap-1.5 bg-rose-600 text-white font-bold text-[11px] shadow-2xs',
        sizeClass,
        className
      )}
    >
      <FileText className={cn('shrink-0', circle ? 'h-4 w-4' : 'h-3 w-3')} />
      {!circle && <span>{missingLabel}</span>}
    </span>
  );
}
