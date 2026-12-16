import type { Metadata } from "next";
import { Suspense } from "react";
import localFont from "next/font/local";
import "./globals.css";
import { AuthProvider } from "@/lib/context/AuthContext";
import { CohortProvider } from "@/lib/context/CohortContext";
import { NotificationProvider } from "@/lib/context/NotificationContext";
import { ThemeProvider } from "@/lib/context/ThemeContext";
import { ToastContainer } from "@/components/ui/ToastContainer";
import { NotificationBell } from "@/components/ui/NotificationBell";

/* Anderson Grotesk Font Family - Fully configured with all weights */
const andersonGrotesk = localFont({
  src: [
    {
      path: "./fonts/AndersonGroteskLight.otf",
      weight: "300",
      style: "normal",
    },
    {
      path: "./fonts/AndersonGroteskLightOblique.otf",
      weight: "300",
      style: "italic",
    },
    {
      path: "./fonts/AndersonGroteskRegular.otf",
      weight: "400",
      style: "normal",
    },
    {
      path: "./fonts/AndersonGroteskOblique.otf",
      weight: "400",
      style: "italic",
    },
    {
      path: "./fonts/AndersonGroteskBold.otf",
      weight: "700",
      style: "normal",
    },
    {
      path: "./fonts/AndersonGroteskBoldOblique.otf",
      weight: "700",
      style: "italic",
    },
    {
      path: "./fonts/AndersonGroteskUltrabold.otf",
      weight: "800",
      style: "normal",
    },
    {
      path: "./fonts/AndersonGroteskBlack.otf",
      weight: "900",
      style: "normal",
    },
  ],
  variable: "--font-anderson",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MarkWise — Automated Exam Corrector",
  description: "AI-powered exam evaluation and classroom grading platform",
  manifest: "/manifest.json",
  icons: {
    icon: "/logo.png",
    shortcut: "/logo.png",
    apple: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${andersonGrotesk.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <Suspense fallback={null}>
          <ThemeProvider>
            <AuthProvider>
              <CohortProvider>
                <NotificationProvider>
                  {children}
                  <ToastContainer />
                  <NotificationBell />
                </NotificationProvider>
              </CohortProvider>
            </AuthProvider>
          </ThemeProvider>
        </Suspense>
      </body>
    </html>
  );
}
