import { Wordmark } from "@/components/brand/wordmark";
import { Picture } from "@/components/picture";
import { posterImages } from "@/data/image-manifest";
import { SectionPlaceholder } from "./section-placeholder";

/**
 * 1 · hero: the 3D GOAT on cream (coming next).
 * Visual check for now: the wordmark as the page's h1, and the figurine photo
 * as the still poster that paints first (eager, high fetch priority).
 */
export function Hero() {
  return (
    <SectionPlaceholder id="hero" name="hero" nameIsHeading={false}>
      <div className="grid items-center gap-10 md:grid-cols-[1.1fr_1fr]">
        <h1 className="text-navy">
          <Wordmark className="w-full max-w-xl" />
        </h1>
        <Picture
          dir="/assets/brand"
          name="goat-figurine"
          variants={posterImages["goat-figurine"]}
          alt="the seemore mascot: a royal-blue goat figurine in sunglasses holding a seemore cup, one hoof on a white rock"
          sizes="(min-width: 768px) 40vw, 85vw"
          priority
          className="h-auto w-full max-w-md rounded-3xl"
        />
      </div>
    </SectionPlaceholder>
  );
}
