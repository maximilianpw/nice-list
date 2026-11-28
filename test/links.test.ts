import { describe, expect, it } from "vitest";
import { fetchableAddress } from "../src/server/links/LinkPreview.ts";
import { readPageTags } from "../src/server/links/page-tags.ts";
import { productDetails, productTitle } from "../src/server/links/product-page.ts";

const page = new URL("https://shop.example.com/p/123");

describe("productDetails", () => {
  it("prefers Open Graph tags", () => {
    const html = `<html><head><title>Ignored</title>
      <meta property="og:title" content="Wool Scarf &amp; Hat">
      <meta content="/img/scarf.jpg" property="og:image">
      <meta property="og:site_name" content="Shop">
      <meta property="product:price:amount" content="39,90"><meta property="product:price:currency" content="eur">
    </head></html>`;
    expect(productDetails(readPageTags(html), page)).toEqual({
      title: "Wool Scarf & Hat",
      imageUrl: "https://shop.example.com/img/scarf.jpg",
      priceCents: 3990,
      currency: "EUR",
      siteName: "Shop",
    });
  });

  it("falls back to JSON-LD Product data in a graph", () => {
    const ld = { "@context": "https://schema.org", "@graph": [{ "@type": "WebPage" }, {
      "@type": ["Product"], name: "Headphones", image: [{ url: "https://cdn.example.com/h.png" }],
      offers: { "@type": "AggregateOffer", offers: [{ price: 199.5, priceCurrency: "USD" }] },
    }] };
    const html = `<title>Headphones | Shop</title><script type="application/ld+json">${JSON.stringify(ld)}</script>`;
    expect(productDetails(readPageTags(html), new URL("https://www.example.com/x"))).toEqual({
      title: "Headphones",
      imageUrl: "https://cdn.example.com/h.png",
      priceCents: 19950,
      currency: "USD",
      siteName: "example.com",
    });
  });

  it("uses the marked product picture and the document title last", () => {
    const html = `<title>  Book
      title </title><img id="landingImage" src="data:image/gif;base64,x" data-old-hires="https://m.media.example/I/big.jpg">`;
    expect(productDetails(readPageTags(html), page)).toMatchObject({ title: "Book title", imageUrl: "https://m.media.example/I/big.jpg", priceCents: null });
  });

  it("drops pictures that aren't web addresses", () => {
    const html = `<meta property="og:image" content="javascript:alert(1)">`;
    expect(productDetails(readPageTags(html), page).imageUrl).toBeNull();
  });
});

describe("fetchableAddress", () => {
  it.each(["https://www.amazon.fr/dp/1", "http://shop.example.com/x?y=1"])("allows %s", (address) =>
    expect(fetchableAddress(address)).not.toBeNull());
  it.each([
    "ftp://example.com/x", "http://localhost/x", "http://127.0.0.1/x", "http://10.0.0.2/", "http://192.168.1.1/",
    "http://[::1]/", "https://user:pw@example.com/", "https://example.com:8443/", "http://intranet/", "not a link",
  ])("refuses %s", (address) => expect(fetchableAddress(address)).toBeNull());
});

describe("productTitle", () => {
  const at = (address: string) => new URL(address);
  it.each([
    ["Millennium Falcon™ 75192 | Star Wars™ | Buy online at the Official LEGO® Shop US", "https://www.lego.com/en-us/product/x", "Millennium Falcon™ 75192"],
    ["A Light in the Attic | Books to Scrape - Sandbox", "https://books.toscrape.com/x", "A Light in the Attic"],
    ["Amazon.com: Sony WH-1000XM5 Wireless Headphones : Electronics", "https://www.amazon.com/dp/x", "Sony WH-1000XM5 Wireless Headphones"],
    ["Fnac : Casque Sony WH-1000XM5 - Noir", "https://www.fnac.com/x", "Casque Sony WH-1000XM5"],
    ["Wool scarf", "https://shop.example.com/x", "Wool scarf"],
  ])("%s", (title, page, expected) => {
    expect(productTitle(title, at(page))).toBe(expected);
  });
});
