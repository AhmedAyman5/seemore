import { MotionConfig } from "motion/react";

import { Footer } from "@/components/sections/footer";
import { Hero } from "@/components/sections/hero";
import { Intro } from "@/components/sections/intro";
import { MenuTeaser } from "@/components/sections/menu-teaser";
import { Pour } from "@/components/sections/pour";
import { Signature } from "@/components/sections/signature";
import { Story } from "@/components/sections/story";
import { Visit } from "@/components/sections/visit";
import { SmoothScroll } from "@/lib/smooth-scroll";

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <SmoothScroll>
        <a
          href="#menu"
          className="sr-only z-50 rounded-full bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
        >
          skip to the menu
        </a>
        <main>
          <Intro />
          <Hero />
          <Pour />
          <Story />
          <Signature />
          <MenuTeaser />
          <Visit />
        </main>
        <Footer />
      </SmoothScroll>
    </MotionConfig>
  );
}
