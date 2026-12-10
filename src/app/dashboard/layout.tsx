"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { DashboardSidebar } from "@/components/DashboardSidebar";
import { useAuth } from "@/lib/context/AuthContext";
import { GradingProvider, useGrading } from "@/lib/context/GradingContext";
import { GradingAgentProgress } from "@/components/grading/GradingAgentProgress";
import { CatLoader } from "@/components/ui/CatLoader";

function GlobalGradingTracker() {
  const { agentRun, dismissAgentRun, cancelGrading, retryFailedSubmissions } = useGrading();
  return (
    <GradingAgentProgress
      run={agentRun}
      onDismiss={dismissAgentRun}
      onCancel={cancelGrading}
      onRetryFailed={() => retryFailedSubmissions()}
    />
  );
}

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const router = useRouter();
  const { user, isLoading, isAuthenticated } = useAuth();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // AUTH GUARD: Strict client-side route protection
  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isLoading, isAuthenticated, router]);

  const showLoading = isLoading;
  const showRedirecting = !isLoading && (!isAuthenticated || !user);

  return (
    <GradingProvider>
      <div className="min-h-screen bg-background text-foreground flex antialiased font-sans">
      
      {/* Mobile Floating Menu Button (NO NAVBAR - Just a small floating icon on mobile) */}
      <button
        onClick={() => setMobileSidebarOpen(true)}
        className="md:hidden fixed top-4 left-4 z-40 p-2.5 rounded-2xl bg-surface border border-border text-foreground shadow-md cursor-pointer"
        aria-label="Open Sidebar"
      >
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>

      {/* Floating Island Sidebar */}
      <DashboardSidebar
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {/* Main Dashboard Content Shell (NO NAVBAR - Pure clean canvas) */}
      <main
        suppressHydrationWarning
        className="flex-1 min-w-0 h-screen overflow-y-scroll relative"
      >
        {/* Loading Overlay */}
        {showLoading && (
          <div className="absolute inset-0 z-20 bg-background flex flex-col items-center justify-center">
            <CatLoader
              size={130}
              message="Verifying session..."
              submessage="Preparing your automated grading studio and cohort dashboard"
            />
          </div>
        )}

        {/* Redirecting Overlay */}
        {showRedirecting && (
          <div className="absolute inset-0 z-20 bg-background flex flex-col items-center justify-center">
            <CatLoader
              size={110}
              message="Redirecting to sign in..."
              submessage="Please authenticate to access your class cohorts"
            />
          </div>
        )}

        {/* Children segment is ALWAYS rendered so Next.js Instant Navigation validator never drops it */}
        <div className={`px-4 pt-20 pb-6 sm:px-8 sm:pt-20 md:p-10 max-w-7xl mx-auto ${showLoading || showRedirecting ? "invisible pointer-events-none" : ""}`}>
          {children}
        </div>
      </main>

      <GlobalGradingTracker />
    </div>
    </GradingProvider>
  );
}
