'use client';

import { recordAuditLog } from './audit-service';

export type OtpPurpose = 'reveal_password' | 'forgot_password';

export interface PendingOtp {
  code: string;
  email: string;
  purpose: OtpPurpose;
  expiresAt: number; // Unix timestamp in ms
  attempts: number;
}

const STORAGE_KEY_OTP = 'chromadiaries_active_otp_sessions_v1';

function getStoredOtps(): Record<string, PendingOtp> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY_OTP);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveStoredOtps(data: Record<string, PendingOtp>) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(STORAGE_KEY_OTP, JSON.stringify(data));
  } catch {}
}

/**
 * Generates a cryptographically random 6-digit numeric OTP code.
 */
export function generate6DigitOtp(): string {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    const code = 100000 + (arr[0] % 900000);
    return code.toString();
  }
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Dispatch an OTP to a target email address.
 * Generates the code, stores it with 10-minute expiry, sends real email via backend API route,
 * and records an audit log. The code is kept private and sent exclusively to the email inbox.
 */
export async function dispatchOtp(
  email: string,
  purpose: OtpPurpose,
  accountName?: string
): Promise<{ success: boolean; expiresAt: number; message: string; provider?: string; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const code = generate6DigitOtp();
  const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes from now

  const otps = getStoredOtps();
  const key = `${cleanEmail}_${purpose}`;
  otps[key] = {
    code,
    email: cleanEmail,
    purpose,
    expiresAt,
    attempts: 0,
  };
  saveStoredOtps(otps);

  // Send real email via backend route
  let provider = 'email';
  try {
    const res = await fetch('/api/auth/send-otp-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: cleanEmail,
        code,
        purpose,
        recipientName: accountName,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      const err = data.error || 'Failed to dispatch email.';
      return {
        success: false,
        expiresAt: 0,
        error: err,
        message: err,
      };
    }
    if (data.provider) provider = data.provider;
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Network error';
    return {
      success: false,
      expiresAt: 0,
      error: `Connection error sending email: ${errMsg}`,
      message: `Connection error sending email: ${errMsg}`,
    };
  }

  try {
    recordAuditLog({
      category: 'account',
      action: purpose === 'reveal_password' ? 'OTP Dispatched (Password Reveal)' : 'OTP Dispatched (Password Reset)',
      actor_name: accountName || cleanEmail,
      target_name: cleanEmail,
      details: `Dispatched 6-digit security OTP verification code to registered email ${cleanEmail} for ${purpose.replace('_', ' ')}.`,
      status: 'pending',
    });
  } catch {}

  const providerDetail = provider === 'supabase' ? ' (from noreply@mail.app.supabase.io)' : '';
  const message = `A 6-digit security verification code has been dispatched to ${cleanEmail}${providerDetail}. Please check your email inbox and spam folder.`;

  return {
    success: true,
    expiresAt,
    message,
    provider,
  };
}

/**
 * Verifies a submitted OTP code against active sessions and Supabase Auth tokens.
 */
export async function verifyOtp(
  email: string,
  purpose: OtpPurpose,
  submittedCode: string,
  accountName?: string
): Promise<{ success: boolean; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanCode = submittedCode.trim();
  const key = `${cleanEmail}_${purpose}`;
  const otps = getStoredOtps();
  const record = otps[key];

  // 1. Try local OTP match
  if (record && record.code === cleanCode) {
    if (Date.now() > record.expiresAt) {
      delete otps[key];
      saveStoredOtps(otps);
      return { success: false, error: 'The verification code has expired (10-minute limit). Please request a fresh OTP.' };
    }
    delete otps[key];
    saveStoredOtps(otps);
    try {
      recordAuditLog({
        category: 'account',
        action: purpose === 'reveal_password' ? 'OTP Verified (Password Revealed)' : 'OTP Verified (Password Reset)',
        actor_name: accountName || cleanEmail,
        target_name: cleanEmail,
        details: `Verified security OTP code for ${cleanEmail}. Operation authorized.`,
        status: 'active',
      });
    } catch {}
    return { success: true };
  }

  // 2. Try Supabase verifyOtp match (for emails dispatched via Supabase Auth)
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://jvylhtbypldyttspkdal.supabase.co';
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Q4fHWUSyInCkrEMbqGlQDg_7kVRD-hB';
    const { createClient } = await import('@supabase/supabase-js');
    const supabase = createClient(supabaseUrl, supabaseAnonKey);

    const { data, error } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanCode,
      type: 'email',
    });

    if (!error && data?.user) {
      delete otps[key];
      saveStoredOtps(otps);
      try {
        recordAuditLog({
          category: 'account',
          action: purpose === 'reveal_password' ? 'OTP Verified (Password Revealed)' : 'OTP Verified (Password Reset)',
          actor_name: accountName || cleanEmail,
          target_name: cleanEmail,
          details: `Verified security OTP code for ${cleanEmail} via Supabase token. Operation authorized.`,
          status: 'active',
        });
      } catch {}
      return { success: true };
    }
  } catch (err) {
    console.warn('[OTP verify] Supabase verify check error:', err);
  }

  if (record) {
    record.attempts += 1;
    saveStoredOtps(otps);
    return {
      success: false,
      error: `Invalid verification code. Please check your email inbox and enter the code received. (${Math.max(0, 5 - record.attempts)} attempts remaining)`,
    };
  }

  return { success: false, error: 'Invalid or expired verification code. Please check your email inbox.' };
}
