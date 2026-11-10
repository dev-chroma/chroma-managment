'use client';

import React, { useState, useEffect } from 'react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/context/auth-context';
import { useData } from '@/lib/context/data-context';
import { 
  Sparkles, 
  Lock, 
  KeyRound,
  Eye,
  EyeOff,
  User, 
  ArrowRight, 
  AlertCircle, 
  ShieldCheck, 
  UserPlus, 
  CheckCircle2, 
  Building2, 
  FileText,
  Mail,
  Phone,
  Globe,
  ExternalLink,
  Headphones
} from 'lucide-react';

export default function LoginPage() {
  const { login, requestPasswordResetOtp, resetPasswordWithOtp } = useAuth();
  const { departments, createRoleRequest } = useData();

  const [activeTab, setActiveTab] = useState<'signin' | 'request' | 'forgot'>('signin');

  // Sign In state - Clean credentials (no prefilled demo data)
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showSignInPassword, setShowSignInPassword] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [signInSuccess, setSignInSuccess] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  // Request to Join state
  const [reqName, setReqName] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqDeptId, setReqDeptId] = useState(departments[0]?.id || 'd1111111-1111-1111-1111-111111111111');

  useEffect(() => {
    if (departments.length > 0 && (!reqDeptId || !departments.some((d) => d.id === reqDeptId))) {
      setReqDeptId(departments[0].id);
    }
  }, [departments, reqDeptId]);
  const [reqRole, setReqRole] = useState<'member' | 'admin' | 'general_member'>('member');
  const [reqPassword, setReqPassword] = useState('');
  const [showReqPassword, setShowReqPassword] = useState(false);
  const [reqReason, setReqReason] = useState('');
  const [reqSubmitted, setReqSubmitted] = useState(false);
  const [isSubmittingReq, setIsSubmittingReq] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);

  // Forgot Password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [forgotStep, setForgotStep] = useState<'request' | 'verify'>('request');
  const [isForgotSending, setIsForgotSending] = useState(false);
  const [isForgotResetting, setIsForgotResetting] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotNotice, setForgotNotice] = useState<string | null>(null);
  const [activeOtpCode, setActiveOtpCode] = useState<string | null>(null);

  const handleForgotSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotNotice(null);

    if (!forgotEmail.trim()) {
      setForgotError('Please enter your registered email address.');
      return;
    }

    setIsForgotSending(true);
    try {
      const res = await requestPasswordResetOtp(forgotEmail);
      if (res.error) {
        setForgotError(res.error);
        return;
      }
      setActiveOtpCode(res.code || null);
      setForgotNotice(`A 6-digit security verification code has been dispatched to ${forgotEmail}. Valid for 10 minutes.`);
      setForgotStep('verify');
    } catch {
      setForgotError('Failed to dispatch security code. Please try again.');
    } finally {
      setIsForgotSending(false);
    }
  };

  const handleForgotResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);

    if (!forgotOtp.trim() || forgotOtp.trim().length !== 6) {
      setForgotError('Please enter the 6-digit OTP code.');
      return;
    }

    if (!forgotNewPassword.trim() || forgotNewPassword.length < 6) {
      setForgotError('New password must be at least 6 characters long.');
      return;
    }

    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotError('Passwords do not match. Please re-enter.');
      return;
    }

    setIsForgotResetting(true);
    try {
      const res = await resetPasswordWithOtp(forgotEmail, forgotOtp, forgotNewPassword);
      if (res.error) {
        setForgotError(res.error);
        return;
      }

      setSignInSuccess(`Password reset successful for ${forgotEmail}! You can now sign in with your new credentials.`);
      setUsername(forgotEmail);
      setPassword('');
      setForgotEmail('');
      setForgotOtp('');
      setActiveOtpCode(null);
      setForgotNewPassword('');
      setForgotConfirmPassword('');
      setForgotStep('request');
      setForgotNotice(null);
      setActiveTab('signin');
    } catch {
      setForgotError('Failed to reset password. Please try again.');
    } finally {
      setIsForgotResetting(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSignInError(null);
    setIsSigningIn(true);

    try {
      const result = await login(username, password);
      if (result.error) {
        setSignInError(result.error);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqError(null);

    if (!reqName.trim() || !reqEmail.trim() || !reqReason.trim()) {
      setReqError('Please fill in all required fields.');
      return;
    }

    setIsSubmittingReq(true);
    try {
      await createRoleRequest({
        applicant_name: reqName.trim(),
        applicant_email: reqEmail.trim(),
        requested_password: reqPassword.trim() || undefined,
        current_role: 'visitor',
        requested_role: reqRole,
        requested_department_id: reqRole === 'general_member' ? null : reqDeptId,
        reason: reqReason.trim(),
      });

      setReqSubmitted(true);
      setReqName('');
      setReqEmail('');
      setReqPassword('');
      setReqReason('');
    } catch {
      setReqError('Failed to submit request. Please try again.');
    } finally {
      setIsSubmittingReq(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-4 relative overflow-hidden select-none">
      {/* Background Decorative Ambient Gradients */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-md w-full relative z-10 space-y-4 my-8">
        <div className="bg-card border border-border rounded-3xl p-7 md:p-8 space-y-6 shadow-sm">
        {/* Brand Header */}
        <div className="text-center space-y-3">
          <div className="flex items-center justify-center gap-2">
            <img
              src="/logo.png"
              alt="ChromaDiaries"
              className="h-9 w-auto object-contain max-w-[240px]"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Centralized Editorial Management & Workspace Studio
          </p>
        </div>

        {/* Tab Navigation: Sign In / Request */}
        <div className="grid grid-cols-2 p-1 bg-muted/60 border border-border rounded-2xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setActiveTab('signin');
              setReqSubmitted(false);
            }}
            className={`py-2 px-3 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === 'signin'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('request')}
            className={`py-2 px-3 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === 'request'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Request to Join</span>
          </button>
        </div>

        {/* TAB 1: Sign In Form */}
        {activeTab === 'signin' && (
          <form onSubmit={handleSignIn} className="space-y-4 text-xs">
            {signInSuccess && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{signInSuccess}</span>
              </div>
            )}

            {signInError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{signInError}</span>
              </div>
            )}

            <div>
              <label className="block font-semibold text-foreground mb-1.5">
                Username or Email
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username or email"
                  className="w-full bg-background border border-border rounded-xl pl-10 pr-3 py-2.5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary transition-all font-medium text-xs shadow-xs"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block font-semibold text-foreground">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(username.includes('@') ? username : '');
                    setForgotError(null);
                    setForgotNotice(null);
                    setForgotStep('request');
                    setActiveTab('forgot');
                  }}
                  className="text-[11px] text-primary hover:underline font-semibold cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                <input
                  type={showSignInPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-background border border-border rounded-xl pl-10 pr-10 py-2.5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary transition-all font-medium text-xs shadow-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowSignInPassword(!showSignInPassword)}
                  className="absolute right-3 top-3 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showSignInPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSigningIn}
              className="w-full py-3 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-50 cursor-pointer"
            >
              <span>{isSigningIn ? 'Signing In...' : 'Sign In to Workspace'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}

        {/* TAB 3: Forgot Password Form with OTP Verification */}
        {activeTab === 'forgot' && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-foreground">Reset Password</h3>
                  <p className="text-[11px] text-muted-foreground">Verify OTP to reset your account password</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('signin');
                  setForgotError(null);
                  setForgotNotice(null);
                }}
                className="text-xs text-primary font-semibold hover:underline cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>

            {forgotError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{forgotError}</span>
              </div>
            )}

            {forgotNotice && (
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
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {forgotNotice}
                </p>
                {activeOtpCode && (
                  <div className="flex items-center justify-between p-2 rounded-xl bg-background border border-emerald-500/30 shadow-2xs">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-muted-foreground font-semibold">Verification Code:</span>
                      <span className="font-mono font-extrabold text-sm text-foreground tracking-widest">{activeOtpCode}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setForgotOtp(activeOtpCode)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] transition-colors cursor-pointer shadow-xs"
                    >
                      Auto-Fill OTP
                    </button>
                  </div>
                )}
              </div>
            )}

            {forgotStep === 'request' ? (
              <form onSubmit={handleForgotSendOtp} className="space-y-3.5">
                <div>
                  <label className="block font-semibold text-foreground mb-1.5">
                    Registered Email Address *
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="e.g. editor@chromadiaries.in"
                      className="w-full bg-background border border-border rounded-xl pl-10 pr-3 py-2.5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs shadow-xs"
                    />
                  </div>
                  <span className="text-[10px] text-muted-foreground mt-1 block">
                    A 6-digit security OTP will be dispatched to your registered email.
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={isForgotSending}
                  className="w-full py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-50 cursor-pointer"
                >
                  <KeyRound className="h-4 w-4" />
                  <span>{isForgotSending ? 'Sending OTP Code...' : 'Send Security OTP'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleForgotResetPassword} className="space-y-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-foreground">
                      6-Digit OTP Code *
                    </label>
                    <button
                      type="button"
                      onClick={handleForgotSendOtp}
                      disabled={isForgotSending}
                      className="text-[10px] text-primary hover:underline font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Resend Code
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={forgotOtp}
                    onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="e.g. 123456"
                    className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground font-mono text-center tracking-widest text-sm font-bold focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <span className="text-[10px] text-muted-foreground mt-0.5 block">
                    Sent to {forgotEmail}. Valid for 10 minutes.
                  </span>
                </div>

                <div>
                  <label className="block font-semibold text-foreground mb-1">
                    New Password *
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                    <input
                      type={showForgotNewPassword ? 'text' : 'password'}
                      required
                      value={forgotNewPassword}
                      onChange={(e) => setForgotNewPassword(e.target.value)}
                      placeholder="At least 6 characters..."
                      className="w-full bg-background border border-border rounded-xl pl-10 pr-10 py-2 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowForgotNewPassword(!showForgotNewPassword)}
                      className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showForgotNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-foreground mb-1">
                    Confirm New Password *
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                    <input
                      type={showForgotNewPassword ? 'text' : 'password'}
                      required
                      value={forgotConfirmPassword}
                      onChange={(e) => setForgotConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password..."
                      className="w-full bg-background border border-border rounded-xl pl-10 pr-3 py-2 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isForgotResetting || forgotOtp.length !== 6}
                  className="w-full py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{isForgotResetting ? 'Resetting Password...' : 'Verify OTP & Reset Password'}</span>
                </button>
              </form>
            )}
          </div>
        )}

        {/* TAB 2: Request to Join Form */}
        {activeTab === 'request' && (
          <div className="space-y-4 text-xs">
            {reqSubmitted ? (
              <div className="p-6 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-center space-y-3">
                <div className="h-10 w-10 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div className="font-bold text-sm text-foreground">Join Request Submitted!</div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Your request has been delivered to the Department Administrator and Workspace Owner. You will be able to sign in once approved.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setReqSubmitted(false);
                    setActiveTab('signin');
                  }}
                  className="mt-2 px-4 py-2 bg-primary text-primary-foreground text-xs rounded-xl font-semibold cursor-pointer hover:bg-primary/90 transition-colors shadow-xs"
                >
                  Return to Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleRequestSubmit} className="space-y-3.5">
                {reqError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{reqError}</span>
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-foreground mb-1">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                    <input
                      type="text"
                      required
                      value={reqName}
                      onChange={(e) => setReqName(e.target.value)}
                      placeholder="e.g. Maya Sharma"
                      className="w-full bg-background border border-border rounded-xl pl-10 pr-3 py-2 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs shadow-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-foreground mb-1">
                    Email Address <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                    <input
                      type="email"
                      required
                      value={reqEmail}
                      onChange={(e) => setReqEmail(e.target.value)}
                      placeholder="maya@example.com"
                      className="w-full bg-background border border-border rounded-xl pl-10 pr-3 py-2 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs shadow-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-foreground mb-1">
                    Desired Password <span className="text-muted-foreground font-normal">(optional - reviewer can set/confirm)</span>
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                    <input
                      type={showReqPassword ? 'text' : 'password'}
                      value={reqPassword}
                      onChange={(e) => setReqPassword(e.target.value)}
                      placeholder="Create your initial password"
                      className="w-full bg-background border border-border rounded-xl pl-10 pr-10 py-2 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs shadow-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowReqPassword(!showReqPassword)}
                      className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showReqPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className={cn("grid gap-3", reqRole === 'general_member' ? "grid-cols-1" : "grid-cols-2")}>
                  <div>
                    <label className="block font-semibold text-foreground mb-1">
                      Requested Role <span className="text-rose-500">*</span>
                    </label>
                    {(() => {
                      const selDept = departments.find((d) => d.id === reqDeptId);
                      const isFinance = reqRole !== 'general_member' && selDept?.slug === 'finance';
                      const isPrograme = reqRole !== 'general_member' && selDept?.slug === 'programe';

                      if (isFinance) {
                        return (
                          <select
                            value={reqRole}
                            onChange={(e) => setReqRole(e.target.value as 'member' | 'admin' | 'general_member')}
                            className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs cursor-pointer shadow-xs"
                          >
                            <option value="admin">Finance Admin (Admin Only)</option>
                            <option value="general_member">General Member (Cross-Department)</option>
                          </select>
                        );
                      }

                      if (isPrograme) {
                        return (
                          <select
                            value={reqRole}
                            onChange={(e) => setReqRole(e.target.value as 'member' | 'admin' | 'general_member')}
                            className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs cursor-pointer shadow-xs"
                          >
                            <option value="member">Programme Member</option>
                            <option value="admin">Programme Department Admin</option>
                            <option value="general_member">General Member (Cross-Department)</option>
                          </select>
                        );
                      }

                      return (
                        <select
                          value={reqRole}
                          onChange={(e) => setReqRole(e.target.value as 'member' | 'admin' | 'general_member')}
                          className="w-full bg-background border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs cursor-pointer shadow-xs"
                        >
                          <option value="member">Department Member</option>
                          <option value="general_member">General Member (Cross-Department)</option>
                          <option value="admin">Dept Admin</option>
                        </select>
                      );
                    })()}
                  </div>

                  {reqRole !== 'general_member' && (
                    <div>
                      <label className="block font-semibold text-foreground mb-1">
                        Department <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <Building2 className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                        <select
                          value={reqDeptId}
                          onChange={(e) => {
                            const newDeptId = e.target.value;
                            setReqDeptId(newDeptId);
                            const dept = departments.find((d) => d.id === newDeptId);
                            if (dept?.slug === 'finance') {
                              setReqRole('admin');
                            } else if (reqRole !== 'admin' && reqRole !== 'member') {
                              setReqRole('member');
                            }
                          }}
                          className="w-full bg-background border border-border rounded-xl pl-9 pr-2 py-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs cursor-pointer shadow-xs"
                        >
                          {departments
                            .filter((d) => reqRole !== 'member' || d.slug !== 'finance')
                            .map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-foreground mb-1">
                    Why do you want to join? <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <FileText className="absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
                    <textarea
                      required
                      rows={2}
                      value={reqReason}
                      onChange={(e) => setReqReason(e.target.value)}
                      placeholder="Briefly state your skills, background, or links to your work..."
                      className="w-full bg-background border border-border rounded-xl pl-10 pr-3 py-2 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary text-xs resize-none shadow-xs"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingReq}
                  className="w-full py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                >
                  <span>{isSubmittingReq ? 'Submitting Application...' : 'Submit Request'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                <p className="text-[10px] text-slate-500 text-center">
                  Your request is securely routed to the department administrator and owner.
                </p>
              </form>
            )}
          </div>
        )}
        </div>

        {/* Official Website Quick Link Card */}
        <a
          href="https://www.chromadiaries.in"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between p-3.5 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-primary/10 border border-emerald-500/25 hover:border-emerald-500/50 transition-all group shadow-2xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Globe className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                <span>ChromaDiaries Official Portal</span>
                <ExternalLink className="h-3 w-3 opacity-60 group-hover:opacity-100" />
              </div>
              <span className="text-[11px] text-muted-foreground font-mono truncate block">
                www.chromadiaries.in
              </span>
            </div>
          </div>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
            Visit Web →
          </span>
        </a>

        {/* Official Contact & Leadership Support Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* Administrator & General Manager */}
          <div className="p-3 rounded-2xl bg-card border border-border/80 space-y-1.5 shadow-2xs">
            <div className="flex items-center gap-1.5 text-foreground font-bold text-[11px]">
              <ShieldCheck className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="truncate">Administrator & General Manager</span>
            </div>
            <div className="space-y-1 text-[11px] text-muted-foreground font-medium">
              <a
                href="mailto:admin@chromadiaries.in"
                className="flex items-center gap-1.5 hover:text-foreground transition-colors truncate"
              >
                <Mail className="h-3 w-3 text-muted-foreground shrink-0" />
                <span className="truncate">admin@chromadiaries.in</span>
              </a>
              <a
                href="tel:+918075585732"
                className="flex items-center gap-1.5 hover:text-foreground transition-colors"
              >
                <Phone className="h-3 w-3 text-muted-foreground shrink-0" />
                <span>+91 8075585732</span>
              </a>
            </div>
          </div>

          {/* Technical & Workspace Support */}
          <div className="p-3 rounded-2xl bg-card border border-border/80 space-y-1.5 shadow-2xs">
            <div className="flex items-center gap-1.5 text-foreground font-bold text-[11px]">
              <Headphones className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">Help & Technical Support</span>
            </div>
            <div className="space-y-1 text-[11px] text-muted-foreground font-medium">
              <a
                href="mailto:support@chromadiaries.in"
                className="flex items-center gap-1.5 hover:text-foreground transition-colors truncate"
              >
                <Mail className="h-3 w-3 text-muted-foreground shrink-0" />
                <span className="truncate">support@chromadiaries.in</span>
              </a>
              <a
                href="tel:+918086636371"
                className="flex items-center gap-1.5 hover:text-foreground transition-colors"
              >
                <Phone className="h-3 w-3 text-muted-foreground shrink-0" />
                <span>+91 8086636371</span>
              </a>
            </div>
          </div>
        </div>

        {/* Footer Editorial System Badges */}
        <div className="text-center pt-1 space-y-1">
          <div className="text-[10px] text-muted-foreground font-medium flex items-center justify-center gap-2">
            <span>Editing Team</span>
            <span>•</span>
            <span>Media Team</span>
            <span>•</span>
            <span>Video Team</span>
            <span>•</span>
            <span>Outreach Team</span>
          </div>
          <p className="text-[10px] text-muted-foreground/60">
            ChromaDiaries Organization Editorial Network & Governance Studio
          </p>
        </div>
      </div>
    </div>
  );
}
