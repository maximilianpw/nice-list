/**
 * The wrapping a hidden gift is drawn in, generated from its id. The id seeds a small random generator, which picks a
 * palette, a pattern and its scale, and how the ribbon is tied. The same id always gives the same wrapping, on the
 * server and in the browser, so a gift keeps its paper and neighbours rarely match.
 *
 * Only curated values come out of here: palettes are chosen to look good together, and every pattern is a CSS
 * gradient in `src/ui/styles.css` (`.paper-*`, `.ribbon-*`) that reads these custom properties.
 */

/** Custom properties for an element's inline style. */
export type CustomProperties = Readonly<Record<`--${string}`, string>>;

interface Palette {
  readonly paper: string;
  readonly motif: string;
  readonly ribbon: string;
  /** Light papers get a darker version in the dark theme, so they don't glare. */
  readonly dark?: { readonly paper: string; readonly motif: string };
}

const palettes: ReadonlyArray<Palette> = [
  { paper: "#b3261e", motif: "rgb(255 255 255 / .24)", ribbon: "#e2b84f" }, // holly
  { paper: "#1d4d35", motif: "rgb(255 255 255 / .1)", ribbon: "#c8342b" }, // pine
  { paper: "#1d4d35", motif: "rgb(226 184 79 / .35)", ribbon: "#e2b84f" }, // pine and gold
  { paper: "#e2b84f", motif: "rgb(255 255 255 / .4)", ribbon: "#1d4d35" }, // gold
  { paper: "#1f2a44", motif: "rgb(226 184 79 / .35)", ribbon: "#e2b84f" }, // midnight
  { paper: "#7d1d2c", motif: "rgb(244 239 229 / .16)", ribbon: "#f4efe5" }, // cranberry
  { paper: "#b8895b", motif: "rgb(255 255 255 / .28)", ribbon: "#b3261e" }, // kraft
  {
    paper: "#f4efe5", motif: "rgb(179 38 30 / .16)", ribbon: "#b3261e", // snow
    dark: { paper: "#2a2622", motif: "rgb(200 52 43 / .28)" },
  },
  {
    paper: "#d9e6ee", motif: "rgb(31 42 68 / .16)", ribbon: "#b3261e", // frost
    dark: { paper: "#1f2a33", motif: "rgb(217 230 238 / .16)" },
  },
];

/** The patterns `src/ui/styles.css` draws as `.paper-<pattern>`. */
export const paperPatterns = ["dots", "polka", "stripes", "pinstripes", "gingham", "diamonds"] as const;
export type PaperPattern = (typeof paperPatterns)[number];

/** How the ribbon band is drawn, as `.ribbon-<kind>`. */
export const ribbonKinds = ["solid", "double", "satin"] as const;
export type RibbonKind = (typeof ribbonKinds)[number];

/** Where the ribbon runs, as percentages of the box. `across: false` ties it one way only. */
interface RibbonLayout {
  readonly x: string;
  readonly y: string;
  readonly across: boolean;
}

// Repeated entries weight the pick: mostly a centred cross, sometimes off-centre, now and then one way only.
const ribbonLayouts: ReadonlyArray<RibbonLayout> = [
  { x: "50%", y: "50%", across: true },
  { x: "50%", y: "50%", across: true },
  { x: "50%", y: "50%", across: true },
  { x: "32%", y: "36%", across: true },
  { x: "68%", y: "36%", across: true },
  { x: "32%", y: "64%", across: true },
  { x: "68%", y: "64%", across: true },
  { x: "50%", y: "50%", across: false },
  { x: "36%", y: "50%", across: false },
];

const repeats = ["5", "7", "9", "11"] as const;
const stripeAngles = ["45deg", "135deg", "90deg"] as const;

export interface GiftWrapping {
  readonly pattern: PaperPattern;
  readonly ribbonKind: RibbonKind;
  /** Classes for the paper, drawn when the gift has no picture. */
  readonly paperClass: string;
  /** Custom properties for the paper. */
  readonly paperStyle: CustomProperties;
  /** Classes for the ribbon, drawn over the paper or the blurred picture. */
  readonly ribbonClass: string;
  /** Custom properties for the ribbon. */
  readonly ribbonStyle: CustomProperties;
}

/** A 32-bit FNV-1a hash of `text`. */
const hash = (text: string): number => {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
};

/** Mulberry32: a small, fast generator of numbers in [0, 1) from a 32-bit seed. */
const generator = (seed: number) => {
  let state = seed;
  return (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
};

/** The wrapping for the gift with this id. */
export const giftWrapping = (id: string): GiftWrapping => {
  const next = generator(hash(id));
  const pick = <A>(items: ReadonlyArray<A>): A => items[Math.floor(next() * items.length)]!;

  const palette = pick(palettes);
  const pattern = pick(paperPatterns);
  const repeat = pick(repeats);
  const angle = pick(stripeAngles);
  const layout = pick(ribbonLayouts);
  const ribbonKind = pick(ribbonKinds);

  return {
    pattern,
    ribbonKind,
    paperClass: `paper paper-${pattern}`,
    paperStyle: {
      "--paper": palette.paper,
      "--motif": palette.motif,
      "--repeat": repeat,
      "--angle": angle,
      ...(palette.dark === undefined ? {} : { "--paper-dark": palette.dark.paper, "--motif-dark": palette.dark.motif }),
    },
    ribbonClass: `ribbon ribbon-${ribbonKind}`,
    ribbonStyle: {
      "--ribbon": palette.ribbon,
      "--ribbon-x": layout.x,
      "--ribbon-y": layout.y,
      "--ribbon-across": layout.across ? "block" : "none",
      "--ribbon-width": ribbonKind === "double" ? "14%" : "9%",
    },
  };
};
