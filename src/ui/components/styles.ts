// Tailwind classes the pages share, written against the theme in `src/ui/styles.css`.

const control = "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40";

// The dark theme's green is light, so its text turns dark.
export const primaryButton = `${control} bg-forest px-5 py-2.5 text-sm text-white hover:bg-forest/90 dark:text-page`;
/** Giftful's "Log In": an outline of the same shape. */
export const button = `${control} border border-line bg-page px-5 py-2.5 text-sm text-ink hover:border-ink`;
export const dangerButton = `${control} bg-over px-5 py-2.5 text-sm text-white hover:bg-over/90 dark:text-page`;
/** Giftwise's "Add a gift for someone like Mom": a green text action. */
export const textAction = "inline-flex items-center gap-1.5 text-sm font-semibold text-forest hover:underline underline-offset-4 disabled:opacity-40";
export const quietAction = "text-sm text-muted hover:text-ink underline-offset-4 hover:underline disabled:opacity-40";

export const input =
  "w-full rounded-xl border border-line bg-page px-3.5 py-2.5 text-[15px] text-ink placeholder:text-faint focus:border-ink focus:outline-none aria-[invalid=true]:border-over";
export const label = "text-sm font-medium text-ink";
export const errorText = "text-sm text-over";
export const muted = "text-sm text-muted";
export const display = "display font-extrabold text-ink";

export const dialogBackdrop = "fixed inset-0 bg-black/30 dark:bg-black/60";
export const dialogViewport = "fixed inset-0 grid place-items-center p-4";
export const dialogPopup = "grid w-full max-w-md gap-4 rounded-3xl bg-page p-6 shadow-2xl dark:border dark:border-line";

export const menuPopup = "min-w-40 rounded-2xl border border-line bg-page p-1.5 shadow-lg outline-none";
export const menuItem =
  "cursor-default rounded-xl px-3 py-2 text-sm text-ink outline-none select-none data-[highlighted]:bg-tile aria-disabled:opacity-40";

const papers = ["paper-holly", "paper-pine", "paper-gold", "paper-snow"] as const;

/** The wrapping paper a gift is drawn in while it's hidden: picked from its id, so each gift keeps its own. */
export const wrappingPaper = (id: string): (typeof papers)[number] => {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return papers[Math.abs(hash) % papers.length]!;
};

/** A status's pill: grey until it's dealt with, then a colour per step. A pickup waiting is the loudest. */
export const statusTone = {
  "to-buy": "bg-tile text-ink dark:bg-[#2c2a26]",
  ordered: "bg-amber-50 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
  shipped: "bg-sky-50 text-sky-800 dark:bg-sky-400/15 dark:text-sky-300",
  pickup: "bg-orange-100 text-orange-900 dark:bg-orange-400/25 dark:text-orange-200",
  arrived: "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300",
  wrapped: "bg-red-50 text-red-700 dark:bg-red-400/15 dark:text-red-300",
} as const;
