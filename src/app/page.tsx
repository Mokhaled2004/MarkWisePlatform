import Navbar from "@/components/Navbar";
import { HeroSection } from "@/components/landing/HeroSection";

export default function Home() {
  return (
    <div className="min-h-screen bg-[#120d16] flex flex-col">
      {/* Header merged cleanly into the Hero Section */}
      <Navbar transparentOverHero />

      <main className="flex-1">
        <HeroSection />
      </main>
    </div>
  );
}
