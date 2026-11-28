import type { PageTags } from "./product-page.ts";

// Reads the few tags a product preview needs from a page's HTML. Pages are untrusted and often malformed, so this
// scans for tags rather than parsing a document, and never runs or follows anything it reads.

const attributePattern = /([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;

/** A tag's attributes by lower-cased name. The first of a repeated attribute wins, as in browsers. */
export const readAttributes = (tag: string): ReadonlyMap<string, string> => {
  const attributes = new Map<string, string>();
  for (const match of tag.matchAll(attributePattern)) {
    const name = match[1]!.toLowerCase();
    if (!attributes.has(name)) attributes.set(name, match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
};

const tagsNamed = (html: string, name: string) => html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? [];

/** The meta tags, title, JSON-LD blocks and product image markup of `html`. */
export const readPageTags = (html: string): PageTags => {
  const meta: Array<readonly [string, string]> = [];
  for (const tag of tagsNamed(html, "meta")) {
    const attributes = readAttributes(tag);
    const key = attributes.get("property") ?? attributes.get("name") ?? attributes.get("itemprop");
    const content = attributes.get("content");
    if (key !== undefined && content !== undefined) meta.push([key.toLowerCase(), content]);
  }

  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";

  const jsonLd: Array<string> = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/application\/ld\+json/i.test(match[1]!)) jsonLd.push(match[2]!.trim());
  }

  const images: Array<string> = [];
  for (const tag of tagsNamed(html, "link")) {
    const attributes = readAttributes(tag);
    const href = attributes.get("href");
    if (href !== undefined && attributes.get("rel")?.toLowerCase() === "image_src") images.push(href);
  }
  // Shops that skip Open Graph usually mark the main product picture, as Amazon's `landingImage` does.
  for (const tag of tagsNamed(html, "img")) {
    const attributes = readAttributes(tag);
    const id = attributes.get("id")?.toLowerCase() ?? "";
    if (!/landingimage|main-?image|product-?image|imgblkfront/.test(id)) continue;
    const source = attributes.get("data-old-hires") || attributes.get("src");
    if (source !== undefined && source !== "" && !source.startsWith("data:")) images.push(source);
  }

  return { meta, title, jsonLd, images };
};
