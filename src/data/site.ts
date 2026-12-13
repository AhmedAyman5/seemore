// Real facts about seemore that the page may use (CLAUDE.md §5 and §7).
// Nothing here is invented: no handles, phone numbers, reviews or history.

export const address = "2 Saad Zaghloul St, Mansoura, Dakahlia, Egypt";

export const openingHours = {
  opens: "8:00 AM",
  closes: "2:00 AM",
  label: "8:00 AM – 2:00 AM",
} as const;

export const linktreeUrl = "https://linktr.ee/seemore.eg";

export const fullMenuUrl =
  "https://drive.google.com/file/d/1_PZA1KBvNjG3MgEceap69AvvpoBYI27X/view";

export const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/** the café's own lines — use verbatim, never invent new slogans */
export const brandLines = {
  ready: "ready to see what others miss?",
  see: "see what others miss",
  love: "see more love today!",
} as const;

export const site = {
  name: "seemore",
  descriptor: "specialty coffee",
  address,
  openingHours,
  linktreeUrl,
  fullMenuUrl,
  mapsUrl,
  brandLines,
} as const;
