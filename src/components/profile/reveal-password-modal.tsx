'use client';

import React, { useState } from 'react';
import { ShieldCheck, Lock, KeyRound, AlertCircle, CheckCircle2, X, Eye, Copy, Check } from 'lucide-react';
import { Profile } from '@/types/database';
import { useAuth } from '@/lib/context/auth-context';

interface RevealPasswordModalProps {
  isOpen: boolean;
  profile: Profile;
  onClose: () => void;
  onPasswordRevealed: (password: string) => void;
}

export function RevealPasswordModal({
  isOpen,
  profile,
  onClose,
  onPasswordRevealed,
}: RevealPasswordModalProps) {
  const { requestPasswordRevealOtp, verifyPasswordRevealOtp } = useAuth();
  const [otpCode, setOtpCode] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [activeMessage, setActiveMessage] = useState<string | null>(null);
  const [dispatchedCode, setDispatchedCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasDispatched, setHasDispatched] = useState(false);
  const [unlockedPassword, setUnlockedPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleSendOtp = async () => {
    setError(null);
    setIsSending(true);
    try {
      const res = await requestPasswordRevealOtp(profile.id);
      if (res.error) {
        setError(res.error);
        return;
      }
      setHasDispatched(true);
      setDispatchedCode(res.code || null);
      setActiveMessage(`A 6-digit security verification code has been dispatched to ${profile.email}. Valid for 10 minutes.`);
    } catch {
      setError('Failed to dispatch security OTP. Please try again.');
    } finally {
      setIsSending(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode.trim()) {
      setError('Please enter the 6-digit OTP code.');
      return;
    }

    setError(null);
    setIsVerifying(true);
    try {
      const res = await verifyPasswordRevealOtp(profile.id, otpCode);
      if (res.error || !res.password) {
        setError(res.error || 'Invalid OTP code.');
        return;
      }

      setUnlockedPassword(res.password);
      onPasswordRevealed(res.password);
    } catch {
      setError('Failed to verify OTP code.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCopy = () => {
    if (!unlockedPassword) return;
    navigator.clipboard.writeText(unlockedPassword);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-card text-card-foreground border border-primary/30 rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl relative">
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-foreground flex items-center gap-2">
                <span>Security OTP Verification</span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Protected credentials for <span className="font-semibold text-foreground">{profile.full_name}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Unlocked State */}
        {unlockedPassword ? (
          <div className="space-y-4 text-xs py-2">
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-2">
              <div className="h-9 w-9 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="font-bold text-sm text-foreground">Password Successfully Unlocked</div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                OTP verified for registered email <strong className="text-foreground">{profile.email}</strong>.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-background border border-border space-y-2">
              <span className="text-[11px] text-muted-foreground font-semibold block">Decrypted Password</span>
              <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-muted/40 border border-border">
                <span className="font-mono font-extrabold text-sm text-foreground tracking-wider select-all">
                  {unlockedPassword}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors cursor-pointer shadow-sm"
            >
              Close & Return to Profile
            </button>
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Passwords are fully confidential. Workspace Owners and Department Admins cannot view credentials until a 6-digit OTP code is sent to the registered email and verified.
            </p>

            {/* Error notice */}
            {error && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Dispatched OTP notification */}
            {activeMessage && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>OTP Sent to Registered Mail</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                    Dispatched
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground leading-relaxed">{activeMessage}</div>
                {dispatchedCode && (
                  <div className="flex items-center justify-between p-2 rounded-xl bg-background border border-emerald-500/30 shadow-2xs">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-muted-foreground font-semibold">Verification Code:</span>
                      <span className="font-mono font-extrabold text-sm text-foreground tracking-widest">{dispatchedCode}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOtpCode(dispatchedCode)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] transition-colors cursor-pointer shadow-xs"
                    >
                      Auto-Fill OTP
                    </button>
                  </div>
                )}
              </div>
            )}

            {!hasDispatched ? (
              <div className="space-y-3 pt-2">
                <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-1">
                  <span className="text-[11px] text-muted-foreground block">Destination Email:</span>
                  <span className="font-mono font-semibold text-foreground text-xs block break-all">
                    {profile.email}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={isSending}
                  className="w-full py-3 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>{isSending ? 'Dispatching OTP Code...' : `Send Security OTP to ${profile.email}`}</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleVerify} className="space-y-3.5">
                <div>
                  <label className="block font-semibold text-foreground mb-1">
                    Enter 6-Digit OTP Code *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="e.g. 123456"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2.5 text-foreground font-mono text-center tracking-widest text-base font-bold focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <span className="text-[10px] text-muted-foreground mt-1 block">
                    Valid for 10 minutes. Check inbox at {profile.email}.
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleSendOtp}
                    disabled={isSending}
                    className="text-[11px] text-primary hover:underline font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Resend Code
                  </button>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-3.5 py-2 rounded-xl border border-border text-foreground hover:bg-muted font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isVerifying || otpCode.length !== 6}
                      className="px-5 py-2 rounded-xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-colors cursor-pointer shadow-sm disabled:opacity-50"
                    >
                      {isVerifying ? 'Verifying...' : 'Verify & Reveal'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
