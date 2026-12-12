'use client';

import React, { useState } from 'react';
import { Sidebar } from '@/components/layout/sidebar';
import { Navbar } from '@/components/layout/navbar';
import { useAuth } from '@/lib/context/auth-context';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { user, isLoading, isLoggingOut } = useAuth();

  // Strictly block rendering dashboard, sidebar, or navbar until session is verified
  // Prevents unauthenticated dashboard flash on load and prevents role-switch flash on logout
  if (isLoading || isLoggingOut || !user) {
    return (
      <div className="min-h-screen w-full bg-background flex flex-col items-center justify-center p-6">
        <div className="flex flex-col items-center gap-4 animate-in fade-in duration-150">
          <img
            src="/logo.png"
            alt="ChromaDiaries"
            className="h-11 w-auto object-contain"
          />
          <div className="flex items-center gap-2.5 text-xs font-semibold text-muted-foreground">
            <span className="h-4 w-4 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
            <span>
              {isLoggingOut
                ? 'Signing out securely...'
                : isLoading
                ? 'Loading workspace...'
                : 'Redirecting to Sign In...'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar (Responsive drawer on mobile, static on desktop) */}
      <Sidebar isOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Navbar onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)} />
        <main className="flex-1 overflow-x-hidden">
          {children}
        </main>
      </div>
    </div>
  );
}
