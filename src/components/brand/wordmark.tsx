import type { ComponentProps } from "react";

import { cx } from "@/lib/utils";
import {
  DESCRIPTOR_LETTERS,
  WORDMARK_DESCRIPTOR_VIEWBOX,
  WORDMARK_LETTERS,
  WORDMARK_VIEWBOX,
} from "./brand-paths";

type WordmarkProps = Omit<ComponentProps<"svg">, "viewBox" | "children"> & {
  /** add the "specialty coffee" descriptor underneath */
  descriptor?: boolean;
};

/**
 * The seemore wordmark, inline, in `currentColor` (keep it cream or navy/blue —
 * never stretch it: size it with width OR height only).
 *
 * Animation hooks (stable, for GSAP DrawSVG / staggers):
 *   .wordmark-letter              each of the 7 letters, in reading order,
 *                                 with data-letter="s|e|e|m|o|r|e" and data-index="0…6"
 *   .wordmark-descriptor-letter   each glyph of "specialty coffee" (when shown)
 */
export function Wordmark({ descriptor = false, className, ...props }: WordmarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={descriptor ? WORDMARK_DESCRIPTOR_VIEWBOX : WORDMARK_VIEWBOX}
      fill="currentColor"
      role="img"
      aria-label={descriptor ? "seemore specialty coffee" : "seemore"}
      focusable="false"
      className={cx("wordmark block h-auto", className)}
      {...props}
    >
      <g className="wordmark-letters">
        {WORDMARK_LETTERS.map((glyph, i) => (
          <path
            key={i}
            className="wordmark-letter"
            data-letter={glyph.char}
            data-index={i}
            d={glyph.d}
          />
        ))}
      </g>
      {descriptor ? (
        <g className="wordmark-descriptor">
          {DESCRIPTOR_LETTERS.map((glyph, i) => (
            <path
              key={i}
              className="wordmark-descriptor-letter"
              data-letter={glyph.char}
              data-index={i}
              d={glyph.d}
            />
          ))}
        </g>
      ) : null}
    </svg>
  );
}
