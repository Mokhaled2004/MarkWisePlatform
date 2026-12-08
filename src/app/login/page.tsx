"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { useAuth } from "@/lib/context/AuthContext";
import { CatLoader } from "@/components/ui/CatLoader";

export default function AuthPage() {
  const router = useRouter();
  const { login, register, isAuthenticated, setDemoTeacherSession } = useAuth();
  const [mode, setMode] = useState<"login" | "signup">("login");

  // Login Fields
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Signup Fields (default role is teacher per project specification)
  const [role, setRole] = useState<"student" | "teacher" | "parent">("teacher");
  const [fullName, setFullName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // UI State
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If already logged in, redirect straight to dashboard
  useEffect(() => {
    if (isAuthenticated) {
      router.replace("/dashboard");
    }
    // Proactively pre-warm Neon PostgreSQL in background so it is ready before user clicks submit
    fetch("/api/health/ping").catch(() => {});
  }, [isAuthenticated, router]);

  // Handle Login Submission
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      await login({
        email: loginEmail.trim().toLowerCase(),
        password: loginPassword,
      });
      router.push("/dashboard");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Login failed. Please verify credentials.");
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Signup Submission
  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (signupPassword.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    if (signupPassword !== confirmPassword) {
      setError("Passwords do not match. Please re-enter.");
      return;
    }

    if (role === "teacher" && !phoneNumber.trim()) {
      setError("Please provide a contact phone number for teacher verification.");
      return;
    }

    if (role === "parent" && !phoneNumber.trim()) {
      setError("Please provide your phone number.");
      return;
    }

    setIsLoading(true);

    try {
      await register({
        full_name: fullName.trim(),
        email: role === "parent" ? undefined : signupEmail.trim().toLowerCase(),
        password: signupPassword,
        role,
        phone_number: role === "teacher" || role === "parent" ? phoneNumber.trim() : undefined,
      });
      router.push("/dashboard");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Registration failed. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleAuth = () => {
    window.location.href = `/api/auth/google?role=${encodeURIComponent(role)}`;
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const oauthToken = params.get("oauth_token");
    const oauthUser = params.get("oauth_user");
    const oauthErr = params.get("error");
    if (oauthErr) {
      setError(oauthErr);
      window.history.replaceState({}, "", "/login");
      return;
    }
    if (oauthToken && oauthUser) {
      localStorage.setItem("access_token", oauthToken);
      localStorage.setItem("markwise_user", oauthUser);
      window.location.href = "/dashboard";
    }
  }, []);

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center items-center p-4 sm:p-6 antialiased font-sans">
      
      {/* Back to Home Link */}
      <div className="w-full max-w-lg mb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-foreground transition-colors"
        >
          <span>&larr;</span>
          <span>Back to home</span>
        </Link>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-lg bg-surface border border-border rounded-3xl p-8 sm:p-10 shadow-sm space-y-7">
        
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="flex justify-center items-center gap-3">
            <Image
              src="/logo.png"
              alt="MarkWise Logo"
              width={42}
              height={42}
              style={{ width: "auto", height: "auto" }}
              className="object-contain"
              priority
            />
            <span className="font-extrabold text-2xl tracking-tight text-foreground font-title">
              MarkWise
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground font-title pt-1">
            {mode === "login" ? "Sign in to your account" : "Create your account"}
          </h1>
          <p className="text-xs text-muted">
            {mode === "login"
              ? "Access your automated exam evaluation studio and cohorts"
              : "Start grading exam papers with high-precision AI evaluation"}
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3.5 rounded-2xl bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] flex items-start gap-2.5">
            <svg className="w-4 h-4 shrink-0 text-[#ef4444] mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span className="font-semibold leading-relaxed">{error}</span>
          </div>
        )}

        {/* 1. SIGN IN FORM */}
        {mode === "login" && (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            
            {/* Email or Phone Field with Icon */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-foreground">
                Email or Phone Number
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                </span>
                <input
                  type="text"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="teacher@markwise.ai or 010..."
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-background border border-border text-foreground text-sm placeholder:text-muted/60 focus:outline-none focus:border-secondary transition-all"
                />
              </div>
            </div>

            {/* Password Field with Icon */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-foreground">
                  Password
                </label>
                <a href="#" className="text-[11px] font-semibold text-muted hover:text-foreground transition-colors">
                  Forgot password?
                </a>
              </div>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                </span>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-background border border-border text-foreground text-sm placeholder:text-muted/60 focus:outline-none focus:border-secondary transition-all"
                />
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md active:scale-95 disabled:opacity-60 cursor-pointer mt-2 flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <CatLoader inline size={18} />
                  <span>Signing in...</span>
                </>
              ) : (
                "Sign in →"
              )}
            </button>

            {/* Continue with Google (hidden for light testing) */}
            {false && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleGoogleAuth}
                  className="w-full h-10 rounded-full bg-surface hover:bg-background border border-border text-foreground text-xs font-bold transition-all flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  <span>Continue with Google</span>
                </button>
              </div>
            )}

            {/* Navlink to Sign Up */}
            <div className="text-center pt-3 border-t border-border">
              <p className="text-xs text-muted">
                Don&apos;t have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setError(null);
                  }}
                  className="font-bold text-foreground hover:text-primary transition-colors underline-offset-2 hover:underline cursor-pointer ml-1"
                >
                  Sign up
                </button>
              </p>
            </div>
          </form>
        )}

        {/* 2. SIGN UP FORM */}
        {mode === "signup" && (
          <form onSubmit={handleSignupSubmit} className="space-y-4">
            
            {/* Professional Role Selection (No Emojis) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-foreground">
                I am joining as:
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* Teacher Option (Default) */}
                <button
                  type="button"
                  onClick={() => setRole("teacher")}
                  className={`p-3 rounded-2xl border text-left transition-all flex items-start gap-2.5 cursor-pointer ${
                    role === "teacher"
                      ? "border-secondary bg-secondary text-white shadow-xs"
                      : "border-border bg-background text-foreground hover:bg-surface"
                  }`}
                >
                  <div className={`p-1.5 rounded-xl shrink-0 ${role === "teacher" ? "bg-white/10 text-white" : "bg-muted-light text-muted"}`}>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-xs font-bold">Teacher</p>
                    <p className={`text-[10px] mt-0.5 leading-tight ${role === "teacher" ? "text-white/80" : "text-muted"}`}>
                      Grading &amp; Cohorts
                    </p>
                  </div>
                </button>

                {/* Student Option */}
                <button
                  type="button"
                  onClick={() => setRole("student")}
                  className={`p-3 rounded-2xl border text-left transition-all flex items-start gap-2.5 cursor-pointer ${
                    role === "student"
                      ? "border-secondary bg-secondary text-white shadow-xs"
                      : "border-border bg-background text-foreground hover:bg-surface"
                  }`}
                >
                  <div className={`p-1.5 rounded-xl shrink-0 ${role === "student" ? "bg-white/10 text-white" : "bg-muted-light text-muted"}`}>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 14l9-5-9-5-9 5 9 5z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-xs font-bold">Student</p>
                    <p className={`text-[10px] mt-0.5 leading-tight ${role === "student" ? "text-white/80" : "text-muted"}`}>
                      Practice &amp; Feedback
                    </p>
                  </div>
                </button>

                {/* Parent Option */}
                <button
                  type="button"
                  onClick={() => setRole("parent")}
                  className={`p-3 rounded-2xl border text-left transition-all flex items-start gap-2.5 cursor-pointer ${
                    role === "parent"
                      ? "border-secondary bg-secondary text-white shadow-xs"
                      : "border-border bg-background text-foreground hover:bg-surface"
                  }`}
                >
                  <div className={`p-1.5 rounded-xl shrink-0 ${role === "parent" ? "bg-white/10 text-white" : "bg-muted-light text-muted"}`}>
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-xs font-bold">Parent</p>
                    <p className={`text-[10px] mt-0.5 leading-tight ${role === "parent" ? "text-white/80" : "text-muted"}`}>
                      Track Progress
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Full Name */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-foreground">
                Full Name
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </span>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Dr. Sarah Jenkins"
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-background border border-border text-foreground text-sm placeholder:text-muted/60 focus:outline-none focus:border-secondary transition-all"
                />
              </div>
            </div>

            {/* Email Field with Icon (Not required for Parent signup) */}
            {role !== "parent" && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-foreground">
                  Email Address
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </span>
                  <input
                    type="email"
                    required
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    placeholder={role === "student" ? "student@school.edu" : "teacher@school.edu"}
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-background border border-border text-foreground text-sm placeholder:text-muted/60 focus:outline-none focus:border-secondary transition-all"
                  />
                </div>
              </div>
            )}

            {/* Phone Number (Required for Teacher & Parent) */}
            {(role === "teacher" || role === "parent") && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-foreground">
                  Phone Number{" "}
                  <span className="text-muted font-normal">
                    {role === "teacher" ? "(for teacher verification)" : "(used to sign in)"}
                  </span>
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                  </span>
                  <input
                    type="tel"
                    required
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+44 7700 900077"
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-background border border-border text-foreground text-sm placeholder:text-muted/60 focus:outline-none focus:border-secondary transition-all"
                  />
                </div>
              </div>
            )}

            {/* Password Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-foreground">
                  Password
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </span>
                  <input
                    type="password"
                    required
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    placeholder="Min 6 chars"
                    className="w-full pl-10 pr-3.5 py-3 rounded-2xl bg-background border border-border text-foreground text-sm placeholder:text-muted/60 focus:outline-none focus:border-secondary transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-foreground">
                  Confirm Password
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-muted">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M5 13l4 4L19 7" />
                    </svg>
                  </span>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full pl-10 pr-3.5 py-3 rounded-2xl bg-background border border-border text-foreground text-sm placeholder:text-muted/60 focus:outline-none focus:border-secondary transition-all"
                  />
                </div>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md active:scale-95 disabled:opacity-60 cursor-pointer mt-3 flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <CatLoader inline size={18} />
                  <span>Creating Account...</span>
                </>
              ) : (
                "Create Account →"
              )}
            </button>

            {/* Navlink to Sign In */}
            <div className="text-center pt-3 border-t border-border">
              <p className="text-xs text-muted">
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                  }}
                  className="font-bold text-foreground hover:text-primary transition-colors underline-offset-2 hover:underline cursor-pointer ml-1"
                >
                  Sign in
                </button>
              </p>
            </div>
          </form>
        )}

      </div>
    </div>
  );
}
