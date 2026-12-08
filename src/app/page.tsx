import Navbar from "@/components/Navbar";
import { HeroSection } from "@/components/landing/HeroSection";
import { FeaturesSection } from "@/components/landing/FeaturesSection";
import { StatsBand } from "@/components/landing/StatsBand";
import { HowItWorksSection } from "@/components/landing/HowItWorksSection";
import { PricingSection } from "@/components/landing/PricingSection";
import { CtaSection } from "@/components/landing/CtaSection";
import { LandingFooter } from "@/components/landing/LandingFooter";

export default function Home() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header merged cleanly into the Hero Section */}
      <Navbar transparentOverHero />

      <main className="flex-1">
        <HeroSection />
        {/* tight melt — just enough to dissolve the edge, not a full section */}
        <div
          aria-hidden="true"
          className="relative -mt-1 h-16 bg-gradient-to-b from-[#120d16] to-background pointer-events-none"
        />
        <FeaturesSection />
        <StatsBand />
        <HowItWorksSection />
        <PricingSection />
        <CtaSection />
      </main>

      <LandingFooter />
    </div>
  );
}
