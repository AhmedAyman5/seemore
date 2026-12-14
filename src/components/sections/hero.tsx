import { Wordmark } from "@/components/brand/wordmark";
import { Picture } from "@/components/picture";
import { heroPoster } from "@/data/hero-poster";
import { bootProgress } from "@/lib/boot-progress";
import { HERO_POSTER_TASK } from "@/lib/boot-tasks";
import { SectionPlaceholder } from "./section-placeholder";

/** the intro waits (briefly, honestly) for this before it opens onto the hero */
const reportPoster = () => bootProgress.done(HERO_POSTER_TASK);

/**
 * 1 · hero: the 3D GOAT on cream (coming next).
 * Visual check for now: the wordmark as the page's h1, and the figurine photo
 * as the still poster that paints first (eager, high fetch priority, preloaded
 * from index.html). The h1 takes focus when the intro closes.
 */
export function Hero() {
  return (
    <SectionPlaceholder id="hero" name="hero" nameIsHeading={false}>
      <div className="grid items-center gap-10 md:grid-cols-[1.1fr_1fr]">
        <h1 tabIndex={-1} className="text-navy">
          <Wordmark className="w-full max-w-xl" />
        </h1>
        <Picture
          dir={heroPoster.dir}
          name={heroPoster.name}
          variants={heroPoster.variants}
          alt={heroPoster.alt}
          sizes={heroPoster.sizes}
          priority
          onLoad={reportPoster}
          onError={reportPoster}
          // already in the memory cache (e.g. preloaded): load may have fired before React listened
          ref={(img) => {
            if (img?.complete) reportPoster();
          }}
          className="h-auto w-full max-w-md rounded-3xl"
        />
      </div>
    </SectionPlaceholder>
  );
}
