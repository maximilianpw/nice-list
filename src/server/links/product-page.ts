import { parsePrice } from "#domain/Summary";

/** What a product page says about itself, as its HTML tags were read. */
export interface PageTags {
  // `<meta>` tags by their `property`, `name` or `itemprop`, lower-cased, in document order.
  readonly meta: ReadonlyArray<readonly [key: string, content: string]>;
  readonly title: string;
  readonly jsonLd: ReadonlyArray<string>;
  // Candidate product image addresses from markup that shops use instead of meta tags.
  readonly images: ReadonlyArray<string>;
}

export interface ProductDetails {
  readonly title: string | null;
  readonly imageUrl: string | null;
  readonly priceCents: number | null;
  readonly currency: string | null;
  readonly siteName: string;
}

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };

/** Decodes the HTML entities that titles commonly carry. */
export const decodeEntities = (text: string): string =>
  text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
    if (code.startsWith("#")) return String.fromCodePoint(Number.parseInt(code.slice(1), 10));
    return entities[code.toLowerCase()] ?? match;
  });

const clean = (text: string | undefined): string | null => {
  if (text === undefined) return null;
  const value = decodeEntities(text).replace(/\s+/g, " ").trim();
  return value === "" ? null : value;
};

/** JSON-LD Product data: the first Product in any block, including inside `@graph`. */
interface LdProduct {
  readonly name?: string;
  readonly image?: string;
  readonly price?: string;
  readonly currency?: string;
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const firstString = (value: unknown): string | undefined => {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = firstString(item);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (isRecord(value)) return firstString(value["url"] ?? value["contentUrl"]);
  return undefined;
};

const isProduct = (node: Readonly<Record<string, unknown>>) => {
  const type = node["@type"];
  return type === "Product" || (Array.isArray(type) && type.includes("Product"));
};

const findProduct = (value: unknown, depth = 0): Readonly<Record<string, unknown>> | undefined => {
  if (depth > 6) return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findProduct(item, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  if (isProduct(value)) return value;
  return findProduct(value["@graph"], depth + 1);
};

const offerOf = (offers: unknown): Readonly<Record<string, unknown>> | undefined => {
  if (Array.isArray(offers)) return offers.find(isRecord);
  if (!isRecord(offers)) return undefined;
  // An AggregateOffer lists its offers again under `offers`.
  return offers["price"] === undefined && offers["lowPrice"] === undefined && offers["offers"] !== undefined ? offerOf(offers["offers"]) : offers;
};

export const readLdProduct = (blocks: ReadonlyArray<string>): LdProduct | undefined => {
  for (const block of blocks) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(block);
    } catch {
      continue;
    }
    const product = findProduct(parsed);
    if (product === undefined) continue;
    const offer = offerOf(product["offers"]);
    const details: { -readonly [K in keyof LdProduct]: LdProduct[K] } = {};
    const name = firstString(product["name"]);
    const image = firstString(product["image"]);
    const price = firstString(offer?.["price"] ?? offer?.["lowPrice"]);
    const currency = firstString(offer?.["priceCurrency"]);
    if (name !== undefined) details.name = name;
    if (image !== undefined) details.image = image;
    if (price !== undefined) details.price = price;
    if (currency !== undefined) details.currency = currency;
    return details;
  }
  return undefined;
};

const absolute = (address: string | null, page: URL): string | null => {
  if (address === null) return null;
  try {
    const url = new URL(address, page);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
};

/** A shop's name for itself, or its host without `www.`. */
const siteNameOf = (page: URL, named: string | null) => named ?? page.hostname.replace(/^www\./, "");

// Segment separators shops put between the product, its category and their own name.
const titleSeparator = /\s+[|–—·:]\s+|\s+-\s+/u;
const shopWords = /\b(?:buy|shop|store|online|official|free (?:delivery|shipping)|sandbox)\b/iu;

/**
 * A page title without the shop's own segments: "Millennium Falcon™ 75192 | Star Wars™ | Buy online at the Official
 * LEGO® Shop US" is "Millennium Falcon™ 75192". The product comes first in nearly every shop's titles; the segments
 * around it are categories, the shop's name, and search-engine copy. A title with one segment is kept whole, and a
 * product whose own name has a spaced hyphen loses what follows it.
 */
export const productTitle = (title: string, page: URL): string => {
  const shop = page.hostname.replace(/^www\./, "").split(".")[0] ?? "";
  const mentionsShop = (segment: string) =>
    shopWords.test(segment) || (shop.length > 2 && segment.toLowerCase().replace(/[^a-z0-9]/g, "").includes(shop.replace(/[^a-z0-9]/g, "")));
  // "Amazon.com: Sony WH-1000XM5" puts the shop first, before a colon with no space ahead of it.
  const prefix = /^([^:]{2,40}):\s+/u.exec(title);
  const unprefixed = prefix?.[1] !== undefined && mentionsShop(prefix[1]) ? title.slice(prefix[0].length) : title;
  const segments = unprefixed.split(titleSeparator).map((segment) => segment.trim()).filter((segment) => segment.length > 0);
  const product = segments.find((segment) => !mentionsShop(segment));
  return segments.length > 1 && product !== undefined && product.length >= 3 ? product : title;
};

/**
 * The title, picture and price a product page offers: Open Graph and Twitter tags first, then JSON-LD Product
 * data, then the document's own title and the image markup shops use. The product's own name in JSON-LD beats the
 * page's titles, which carry the shop's name.
 */
export const productDetails = (tags: PageTags, page: URL): ProductDetails => {
  const meta = (...keys: ReadonlyArray<string>) => {
    for (const key of keys) {
      const found = tags.meta.find(([name]) => name === key);
      const value = clean(found?.[1]);
      if (value !== null) return value;
    }
    return null;
  };
  const ld = readLdProduct(tags.jsonLd);
  const pageTitle = clean(ld?.name) ?? meta("og:title", "twitter:title") ?? clean(tags.title);
  const title = pageTitle === null ? null : productTitle(pageTitle, page);
  const image = meta("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src")
    ?? clean(ld?.image) ?? meta("image") ?? clean(tags.images[0]);
  const priceText = meta("product:price:amount", "og:price:amount", "price") ?? clean(ld?.price);
  const currency = meta("product:price:currency", "og:price:currency", "pricecurrency") ?? clean(ld?.currency);
  return {
    title,
    imageUrl: absolute(image, page),
    priceCents: priceText === null ? null : parsePrice(priceText),
    currency: currency !== null && /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : null,
    siteName: siteNameOf(page, meta("og:site_name", "application-name")),
  };
};
