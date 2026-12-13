// The single source of truth for every menu item the page shows (CLAUDE.md §7).
// Exactly these 18 items — the full menu is reached through site.fullMenuUrl.
// Prices were verified by eye against the printed menu. Never read them from
// the PDF's text layer, and never add descriptions or ingredients here.

import type { ProductImageSlug } from "./image-manifest";

export const categories = [
  "warm brews",
  "iced coffee",
  "matcha",
  "sparkling",
  "cacao",
  "manual brews",
] as const;

export type Category = (typeof categories)[number];

/** the four tabs of the menu teaser, in printed-menu order */
export const teaserCategories = [
  "warm brews",
  "iced coffee",
  "matcha",
  "sparkling",
] as const satisfies readonly Category[];

/**
 * teaser    — a card in the menu teaser tabs
 * hidden    — the 5th card revealed by the lens / long-press (a find on our page,
 *             never presented as a secret item of the café)
 * signature — the signature drinks section
 * pour      — the drink poured in the pour scene
 */
export type Role = "teaser" | "hidden" | "signature" | "pour";

export type MenuItem = {
  slug: string;
  /** as printed, lowercase */
  name: string;
  /** egp */
  price: number;
  category: Category;
  roles: readonly Role[];
  /** a file set in public/assets/products, or null when the menu has no photo */
  image: ProductImageSlug | null;
};

export const menu = [
  // warm brews
  { slug: "spanish-latte", name: "spanish latte", price: 120, category: "warm brews", roles: ["teaser"], image: "spanish-latte" },
  { slug: "tiramisu-latte", name: "tiramisu latte", price: 140, category: "warm brews", roles: ["teaser", "signature"], image: "tiramisu-latte" },
  { slug: "flat-white", name: "flat white", price: 110, category: "warm brews", roles: ["teaser"], image: "flat-white" },
  { slug: "salted-caramel-latte", name: "salted caramel latte", price: 120, category: "warm brews", roles: ["teaser"], image: "salted-caramel-latte" },

  // iced coffee
  { slug: "iced-spanish-latte", name: "iced spanish latte", price: 140, category: "iced coffee", roles: ["teaser", "pour"], image: "iced-spanish-latte" },
  { slug: "iced-rose-latte", name: "iced rose latte", price: 140, category: "iced coffee", roles: ["teaser"], image: "iced-rose-latte" },
  { slug: "iced-apple-pie-latte", name: "iced apple pie latte", price: 140, category: "iced coffee", roles: ["teaser"], image: "iced-apple-pie-latte" },
  { slug: "iced-mocha", name: "iced mocha", price: 140, category: "iced coffee", roles: ["teaser"], image: "iced-mocha" },

  // matcha
  { slug: "rose-cloud-matcha", name: "rose cloud matcha", price: 180, category: "matcha", roles: ["teaser", "signature"], image: "rose-cloud-matcha" },
  { slug: "mango-cloud-matcha", name: "mango cloud matcha", price: 180, category: "matcha", roles: ["teaser", "signature"], image: "mango-cloud-matcha" },
  { slug: "strawberry-cloud-matcha", name: "strawberry cloud matcha", price: 180, category: "matcha", roles: ["teaser"], image: "strawberry-cloud-matcha" },
  { slug: "classic-iced-matcha", name: "classic iced matcha", price: 140, category: "matcha", roles: ["teaser"], image: "classic-iced-matcha" },

  // sparkling
  { slug: "blue-citric-mojito", name: "blue citric mojito", price: 120, category: "sparkling", roles: ["teaser", "signature"], image: "blue-citric-mojito" },
  { slug: "passion-fruit-mojito", name: "passion fruit mojito", price: 120, category: "sparkling", roles: ["teaser"], image: "passion-fruit-mojito" },
  { slug: "blueberry-mojito", name: "blueberry mojito", price: 120, category: "sparkling", roles: ["teaser"], image: "blueberry-mojito" },
  { slug: "lavender-mojito", name: "lavender mojito", price: 120, category: "sparkling", roles: ["teaser"], image: "lavender-mojito" },

  // cacao
  { slug: "kinder-chocolate", name: "kinder chocolate", price: 140, category: "cacao", roles: ["signature"], image: "kinder-chocolate" },

  // manual brews — the printed menu shows only a "?" for it: no photo, we design our own mystery cup
  { slug: "the-best-v60", name: "the best V60", price: 1000, category: "manual brews", roles: ["hidden"], image: null },
] as const satisfies readonly MenuItem[];

export type MenuSlug = (typeof menu)[number]["slug"];

export const withRole = (role: Role): MenuItem[] =>
  menu.filter((item: MenuItem) => item.roles.includes(role));

export const inCategory = (category: Category, role: Role = "teaser"): MenuItem[] =>
  withRole(role).filter((item) => item.category === category);

export const getItem = (slug: MenuSlug): MenuItem =>
  menu.find((item) => item.slug === slug) as MenuItem;

const priceFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** "1,000 egp" — the space is a no-break space so the price never splits */
export const formatPrice = (price: number): string => `${priceFormat.format(price)}\u00a0egp`;
