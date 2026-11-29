import { findWebAddress } from "#domain/Gift";
import { formatMoney, leftovers, moneyLine, parsePrice, statusLine, tally } from "#domain/Summary";
import { describe, expect, it } from "vitest";

describe("parsePrice", () => {
  it.each([
    ["24.99", 2499],
    ["24,99 €", 2499],
    ["1,299.00", 129900],
    ["1.299,00", 129900],
    ["$1,299", 129900],
    ["12", 1200],
    ["9.5", 950],
  ])("reads %s as %i cents", (text, cents) => expect(parsePrice(text)).toBe(cents));

  it("reads text with no digits as nothing", () => expect(parsePrice("free")).toBeNull());
});

describe("findWebAddress", () => {
  it("finds the link after a shared title", () =>
    expect(findWebAddress("Lego Botanical set https://www.amazon.fr/dp/B0ABC.")).toBe("https://www.amazon.fr/dp/B0ABC"));
  it("finds nothing in a plain description", () => expect(findWebAddress("A warm scarf, blue")).toBeNull());
});


describe("tally", () => {
  it("totals planned and spent money per currency", () => {
    const gift = { personId: "p", occasion: { kind: "christmas", year: 2026 }, title: "", url: null, siteName: null, imageUrl: null, notes: "", createdAt: 0, updatedAt: 0 } as const;
    const result = tally([
      { ...gift, id: "a", priceCents: 1000, currency: "EUR", status: "to-buy" },
      { ...gift, id: "b", priceCents: 2000, currency: "EUR", status: "wrapped" },
      { ...gift, id: "c", priceCents: 500, currency: "USD", status: "ordered" },
    ] as never);
    expect(result).toMatchObject({ gifts: 3, bought: 2, wrapped: 1 });
    expect([...result.planned]).toEqual([["EUR", 3000], ["USD", 500]]);
    expect([...result.spent]).toEqual([["EUR", 2000], ["USD", 500]]);
    expect(formatMoney(2499, "EUR")).toBe("€24.99");
  });
});

describe("money in words", () => {
  const gift = { personId: "p", occasion: { kind: "christmas", year: 2026 }, title: "", url: null, siteName: null, imageUrl: null, notes: "", createdAt: 0, updatedAt: 0 } as const;
  const summary = tally([
    { ...gift, id: "a", priceCents: 6499, currency: "EUR", status: "wrapped" },
    { ...gift, id: "b", priceCents: 3500, currency: "EUR", status: "to-buy" },
  ] as never);

  it("says what one person's gifts cost against their budget", () => {
    expect(moneyLine(summary, 15000, "EUR")).toBe("€64.99 + €35 planned of €150");
    expect(moneyLine(summary, null, "EUR")).toBe("€64.99 + €35 planned");
    expect(moneyLine(tally([]), 8000, "EUR")).toBe("€80 budget");
    expect(moneyLine(tally([]), null, "EUR")).toBe("");
  });

});

describe("statusLine", () => {
  it("counts the statuses in order and skips the empty ones", () => {
    const gift = { personId: "p", occasion: { kind: "christmas", year: 2026 }, title: "", url: null, siteName: null, imageUrl: null, notes: "", priceCents: null, currency: "EUR", createdAt: 0, updatedAt: 0 } as const;
    const gifts = [
      { ...gift, id: "a", status: "pickup" },
      { ...gift, id: "b", status: "to-buy" },
      { ...gift, id: "c", status: "to-buy" },
      { ...gift, id: "d", status: "shipped" },
    ] as never;
    expect(statusLine(gifts)).toBe("2 to buy · 1 shipped · 1 to pick up");
    expect(statusLine([])).toBe("");
  });
});

describe("leftovers", () => {
  const gift = { personId: "p", title: "", url: null, siteName: null, imageUrl: null, notes: "", priceCents: null, currency: "EUR", createdAt: 0, updatedAt: 0 } as const;
  it("keeps the gifts still to buy for an occasion that's over", () => {
    const gifts = [
      { ...gift, id: "old idea", occasion: { kind: "christmas", year: 2025 }, status: "to-buy" },
      { ...gift, id: "old wrapped", occasion: { kind: "christmas", year: 2025 }, status: "wrapped" },
      { ...gift, id: "this year", occasion: { kind: "christmas", year: 2026 }, status: "to-buy" },
      { ...gift, id: "last birthday", occasion: { kind: "birthday", year: 2026 }, status: "to-buy" },
    ] as never;
    const now = Date.UTC(2026, 10, 29);
    expect(leftovers(gifts, "03-14" as never, now).map(({ id }) => id)).toEqual(["old idea", "last birthday"]);
  });
});
