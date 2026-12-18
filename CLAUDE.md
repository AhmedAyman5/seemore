# CLAUDE.md — seemore landing page

## 1. What we are building

- A single cinematic landing page for **seemore**, an existing specialty café at 2 Saad Zaghloul St, Mansoura, Egypt.
- It is a **pitch**: Ahmed shows it to the café owner to win the project. The owner must say "wow" in the first 5 seconds and keep saying it until the footer — **on a phone exactly as much as on a laptop**.
- One page only. No backend, no ordering, no CMS. English only, but i18n-ready: logical CSS (`margin-inline`, `inset-inline`), no hard-coded left/right.
- You have full creative freedom inside the rules below. Bold ideas are welcome — propose them in your report.

## 2. How we work (hard rules)

- Ahmed reviews and commits. **Never run `git commit`, `git push`, or anything that rewrites git history.**
- Stop every dev server, preview or watcher you start before you finish.
- After stopping, run `netstat -ano | findstr LISTENING` and make sure no Vite dev/preview process you started is still listening (ports 4173–4199 and 5173–5199). If one is, kill it with `taskkill /PID <pid> /F` and say so in the report.
- This machine is Windows: use PowerShell-compatible commands.
- Before finishing any task: `npm run build` and `npm run lint` pass; open the page with Playwright MCP at 360, 390, 768 and 1440 px wide, scroll through what you changed, read the console, fix what you find.
- Final message: first line `FINISHED`, then a report (what you built, files changed, decisions and why, what you could not do, problems you noticed anywhere, perf numbers you measured), then **one** suggested commit message in Conventional Commits format.
- If this file conflicts with a task prompt, stop and say so in the report instead of guessing.

## 3. Skills — read before the work

| Before you…                                                     | Read                                                                                                           |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| animate anything, scroll, smooth scroll                         | `cafe-motion`, `gsap-react`, `gsap-scrolltrigger`, `gsap-performance`                                          |
| touch the 3D scene, shaders, the goat, the pour                 | `cafe-motion`, `threejs-react-three-fiber`, `threejs-shaders`, `threejs-performance`, `threejs-asset-pipeline` |
| add, convert or compress any image, video, font, model or sound | `cafe-media`                                                                                                   |
| build or restyle UI                                             | `frontend-design`, `shadcn`                                                                                    |
| write React components                                          | `vercel-react-best-practices`                                                                                  |
| say a section is done                                           | `core-web-vitals`, `accessibility` (web-quality-skills)                                                        |

For any library API — especially **Anime.js v4**, Motion, Lenis, drei and R3F — check current docs with **Context7** before writing code. Do not rely on memory of older versions.

## 4. Stack

- Installed: Vite 8, React, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), shadcn/ui (Radix UI primitives, Nova preset, Lucide icons), alias `@/` → `src/`.
- Planned (install when a task first needs them): `gsap` + `@gsap/react` (ScrollTrigger, SplitText, DrawSVG, MorphSVG, Flip), `lenis`, `three`, `@react-three/fiber`, `@react-three/drei`, `motion`, `animejs` (v4), `howler`, `detect-gpu`. Dev only: `r3f-perf`, `@gltf-transform/cli`, `sharp`.
- 3D finish: the vignette + grain on mid/high tiers is our own full-screen shader (`src/three/finish.tsx`) drawn last in the transparent canvas — not an EffectComposer (which would render the scene twice and could only darken the goat, never the page's cream around him).
- GSAP: only `gsap`, `ScrollTrigger` and `useGSAP` load globally. Every other plugin (SplitText, DrawSVG, MorphSVG, Flip) is loaded with the helper in `src/lib/gsap.ts` inside the chunk of the section that uses it.
- React Bits and 21st.dev pieces are allowed as starting points, but restyle them until they look like seemore, not the demo.
- You may add another library, effect or asset if it clearly adds to the wow, when: its license allows commercial client work (check it), it is lazy-loaded if heavy, it stays inside the budgets in section 10, and you add a row to `CREDITS.md` (name, source, author, license, why).
- shadcn: ask before `shadcn add` from any URL or non-default registry, and before any `--overwrite`.
- Never install skills, plugins or MCP servers.
- Playwright MCP: open `localhost` URLs only.
- To find and download free assets you may use web search, web fetch and curl. Playwright still opens localhost only.

## 5. Brand

- Name: always **seemore**, lowercase. Voice: lowercase, short, playful, confident — like the printed menu ("manual brews", "warm brews").
- Colors (sampled from their files): navy `#234A83` (menu), deep blue `#0D4D80` (logo background), cream `#FCF9F2`. Define them as tokens in `src/index.css`. Each drink may tint its own scene (matcha green, rose pink, mango yellow, citric blue) — no other new brand colors.
- Fonts: **CS Lamont** for display and category headings, **Gerstein** for item names (both from the printed menu; demo files for the pitch, licenses bought later). Body text: one readable OFL sans.
- Logo: vector wordmark in `source-assets/brand/seemore-wordmark.svg` (one path per letter: s-e-e-m-o-r-e), with the "specialty coffee" descriptor in `seemore-wordmark-specialty-coffee.svg`, and the menu's hand-drawn arrow in `menu-squiggle-arrow.svg`. Never stretch, flip or recolor it outside the brand colors.
- Real brand lines — use verbatim, never invent new slogans and present them as theirs: "ready to see what others miss?" · "see what others miss" · "see more love today!"

## 6. The mascot — the GOAT

- Look (from the real 3D-printed figurine — the photo is the truth): royal-blue goat with blue horns and blue inner ears (white ear rims), white face, white forehead tuft, white dripping beard, white collar, white socks above blue hooves, white tail tuft, sunglasses with dark frames and black lenses. Holds a white seemore cup with a navy band, one front hoof on a white rock, stands on a white seemore base with a print-blue panel.
- Personality: cool, confident, chill, a bit of a show-off — he is the G.O.A.T. Moves slow and smooth, never frantic. Small reactions, no slapstick.
- Shades stay on. He lowers them a little once in the story; he takes them off only in the footer finale.
- Never off-model: no new outfits, props, colors or text on him. Speech: one short line at most.

## 7. Content truth (hard rules)

- Never invent menu items, prices, ingredients, descriptions, reviews, ratings, numbers, history, awards, people or social handles.
- All menu data lives in `src/data/menu.ts` — the single source of truth. Prices below were verified by eye against every page of the printed menu. Do NOT read prices from PDF text extraction: its column order is wrong.
- Missing info → list it as a `TODO` in the report. Never a placeholder that looks real.
- Stock photos and videos (Pexels, Mixkit, Pixabay, Unsplash — free commercial licenses, each in CREDITS.md) may be used for atmosphere: coffee, milk, ice, beans, steam, textures. Never present them as the café's own place, people or products, and never put the seemore logo on them as if they were theirs.
- Facts we can use: address "2 Saad Zaghloul St, Mansoura, Dakahlia, Egypt"; opening hours "8:00 AM – 2:00 AM"; socials via Linktree `https://linktr.ee/seemore.eg`; full menu `https://drive.google.com/file/d/1_PZA1KBvNjG3MgEceap69AvvpoBYI27X/view`; map = a Google Maps search link for the address.

Menu data (prices in egp):

- warm brews: spanish latte 120 · tiramisu latte 140 · flat white 110 · salted caramel latte 120
- iced coffee: iced spanish latte 140 · iced rose latte 140 · iced apple pie latte 140 · iced mocha 140
- matcha: rose cloud matcha 180 · mango cloud matcha 180 · strawberry cloud matcha 180 · classic iced matcha 140
- sparkling: blue citric mojito 120 · passion fruit mojito 120 · blueberry mojito 120 · lavender mojito 120
- cacao: kinder chocolate 140
- manual brews: the best V60 1,000 (the printed menu shows only a "?" for it — no photo)
- Photos: every item above has a cut-out in `source-assets/products/<slug>.png` except "the best V60" — design our own mystery cup for it. `iced-spanish-latte` uses the menu's shared generic iced-latte photo.
- The page shows ONLY the items listed above — never more of the menu. The full menu is reached through the "see the full menu" link.

Where they go:

- Menu teaser: the 4 tabs warm brews, iced coffee, matcha, sparkling (4 items each) + a hidden 5th card, "the best V60", revealed by the lens or a long-press. Present it as a hidden find on our page — never claim it is a secret item of the café.
- Signature drinks: tiramisu latte · rose cloud matcha · mango cloud matcha · blue citric mojito · kinder chocolate.
- The pour: iced spanish latte.

## 8. Page storyboard (in order)

0. **intro — "the lens"**: navy screen; the shades draw out from the bridge, the wordmark writes across the lenses ("see" left lens, "m" on the bridge, "ore" right lens), "ready to see what others miss?" lights up word by word, a glint runs across the lenses. The "see more" pill's outline shows the real loading progress; its tap asks iOS motion permission, starts sound if chosen, and irises the lenses open into the hero.
1. **hero**: the GOAT in 3D on cream. Head follows the pointer (desktop) or phone tilt (mobile, drag fallback). The lens shows a hidden "seemore view" of the scene. On scroll the camera orbits and he raises his cup.
2. **the pour**: the camera dives into the clear seemore cup; scroll drives ice → milk → espresso swirling into an iced spanish latte. It is real-time 3D in the page's one canvas (`src/three/pour/`, its own lazy chunk), no video and no pre-rendered images: a dark navy studio sweep, one tall clear glass (lathe with real wall thickness, the product photo's vertical seemore print), rounded ice cubes, a milk stream, an espresso marbling shader — every object a pure function of the scroll, so scrolling back un-pours. It is framed like a product shot: the whole glass on screen at every moment, on every screen, a level camera with a shift lens (`src/three/pour/framing.ts`), the ice and the streams falling in from above the frame. The dive opens a lens from the hero goat's cup into the glass's dark mouth; the big beat words stand behind the glass and refract through it (DOM words on low tiers); the GOAT has a short cameo beside the finished glass; then the page's cream rises and the payoff is the real iced spanish latte cut-out with its name and price. (The first version — stock footage as scroll-scrubbed WebP frame sequences — is in git history, commit `6f6f826`; it is no longer shipped. Plan and log of the 3D pour: `source-assets/reference/pour-3d/PROGRESS.md`.)
3. **story — "see what others miss"**: only real facts (name, Mansoura, brand lines, hours). The goat lowers his shades a little.
4. **signature drinks**: real cut-out photos under condensation fog you wipe with the lens or a finger; the background takes each drink's color.
5. **menu teaser**: the most important content. Tabs, cards with real photos, item detail (dialog on desktop, bottom drawer on mobile), a clear "see the full menu" CTA to the Drive link.
6. **visit us**: the background has reached night navy; hours, address, map button, Linktree button; a small goat pointing.
7. **footer finale**: the logo draws stroke by stroke; the goat takes off his shades and throws them at the screen; they become the "see more love today!" CTA. Easter egg: tap the goat 3 times → a little jump (and a goat sound if sound is on).

Across the page: lens cursor on desktop, finger lens ~60 px above the finger on mobile (long-press); the background moves from cream (8 AM) to navy (2 AM) as you scroll; sound is off by default with a toggle.

## 9. Mobile parity (hard rule)

- Mobile is not a lite version. Every desktop interaction has a touch equivalent: hover → tap or long-press; pointer-follow → device tilt (permission asked inside the intro tap) with drag fallback; horizontal pinned scroll → full-screen swipe cards.
- Design and test at 360 px first. Use `svh` / `dvh` units for pinned scenes. Lenis keeps native touch scrolling.
- Quality tiers (detect-gpu) may lower resolution, effects and texture size. They never remove the story, the lens, the goat, the pour or the menu.

## 10. Performance and accessibility budgets

- First paint needs no JavaScript: a static boot screen in `index.html` (inline critical CSS, inline SVG wordmark, the intro line) that matches the intro's first frame. React takes it over without a visible jump. Built together with the intro scene.
- LCP ≤ 2.5 s on mobile 4G: the static boot screen is the first paint; the hero poster `<img>` is the hero's first frame — loaded early but not at high priority, because it stays hidden until the iris; the 3D loads as a lazy chunk after the intro starts. Nothing below the fold loads early.
- "see more" waits for the main JS, then the intro's 1.9 s choreography. On a slow network bandwidth is the limit, so before the main JS is in, fetch only what the intro's first frame needs: the main CSS and JS, the intro's SplitText + DrawSVG chunks (modulepreloaded) and the low-priority poster. Nothing else is preloaded — no fonts (the ring's body font is requested with the main JS and still lands ~0.8 s before "see more"; preloading it measured slower FCP and "see more"; `src/lib/boot-fonts.ts`), no MorphSVG (fetched when the intro starts; the tap waits for it, ≤ 3 s, else the intro fades). Every KB in the main bundle delays "see more": our own components join classes with `cx` (`src/lib/utils.ts`); only shadcn components use `cn`. Measure any boot change on Slow 4G (± 4× CPU), 3 runs, median.
- One WebGL canvas for the whole page (drei `View` per section). Stop rendering when off-screen. DPR cap: 1.5 on phones, 2 on desktop.
- Initial JS ≤ 200 KB gzipped before the 3D chunk. GLB ≤ 1.5 MB. Product images ≤ 60 KB each (WebP or AVIF, sized to their slot).
- Product cut-outs are only ~425–555 px wide. Never display one wider than ~260 CSS px, so 2× screens stay sharp. Big hero moments use 3D, shaders, type or the goat — never an upscaled photo.
- `prefers-reduced-motion`: crossfades instead of scrubbed motion; the lens and the goat stay, but calm.
- No WebGL → posters and stills; all content stays readable.
- Text over images or video sits on a dark gradient (WCAG AA). Visible focus states, keyboard-reachable menu, Radix dialogs, real alt text.

## 11. Design quality

- Avoid template tells: an accented word in every headline, ALL-CAPS eyebrow labels, identical cards everywhere, "→" on every link, generic gradients.
- Every section must look like seemore (navy and cream, the menu's pill labels and vertical category names), not like a component demo.

## 12. Folder map

- `src/components/sections/` — one file per section
- `src/components/ui/` — shadcn components
- `src/three/` — canvas, scenes, shaders, models
- `src/lib/` — hooks, motion setup, quality tiers
- `src/data/menu.ts` — menu data
- `public/` — shipped assets (rules in `cafe-media`)
- `source-assets/` — originals, never shipped
- `CREDITS.md` — one row per external asset, component or library beyond the base stack
