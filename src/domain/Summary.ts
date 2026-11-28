import { giftStatuses, giftStatusPhrase, isBought, type Gift, type GiftStatus } from "./Gift.ts";
import type { Person, PersonId } from "./Person.ts";

/** Money per currency, as gifts from different shops can be priced in different ones. */
export type Totals = ReadonlyMap<string, number>;

export interface Tally {
  readonly gifts: number;
  readonly bought: number;
  readonly wrapped: number;
  // What all the listed gifts cost, and how much of that is already bought.
  readonly planned: Totals;
  readonly spent: Totals;
}

const add = (totals: Map<string, number>, currency: string, cents: number) =>
  totals.set(currency, (totals.get(currency) ?? 0) + cents);

export const tally = (gifts: ReadonlyArray<Gift>): Tally => {
  const planned = new Map<string, number>();
  const spent = new Map<string, number>();
  let bought = 0;
  let wrapped = 0;
  for (const gift of gifts) {
    if (isBought(gift.status)) bought += 1;
    if (gift.status === "wrapped") wrapped += 1;
    if (gift.priceCents === null) continue;
    add(planned, gift.currency, gift.priceCents);
    if (isBought(gift.status)) add(spent, gift.currency, gift.priceCents);
  }
  return { gifts: gifts.length, bought, wrapped, planned, spent };
};

export const giftsFor = (gifts: ReadonlyArray<Gift>, personId: PersonId): ReadonlyArray<Gift> =>
  gifts.filter((gift) => gift.personId === personId);

/** How a person's listed gifts compare with their budget, in the budget's currency only. */
export const budgetUse = (person: Person, planned: Totals, currency: string) => {
  if (person.budgetCents === null) return null;
  const used = planned.get(currency) ?? 0;
  return { budget: person.budgetCents, used, over: used > person.budgetCents, ratio: person.budgetCents === 0 ? 1 : used / person.budgetCents };
};

const DAY = 24 * 60 * 60 * 1000;

/** Whole days from `now` until the next 25 December, in UTC. Christmas Day itself is 0. */
export const daysUntilChristmas = (now: number): number => {
  const today = new Date(now);
  const year = today.getUTCFullYear();
  const start = Date.UTC(year, today.getUTCMonth(), today.getUTCDate());
  const thisYear = Date.UTC(year, 11, 25);
  const next = start > thisYear ? Date.UTC(year + 1, 11, 25) : thisYear;
  return Math.round((next - start) / DAY);
};

/** `cents` in `currency`, such as "€24.99". */
export const formatMoney = (cents: number, currency: string): string => {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
};

/** Every currency's total, joined: "€120 + $30". Nothing priced is "—". */
export const formatTotals = (totals: Totals): string =>
  totals.size === 0 ? "—" : [...totals].map(([currency, cents]) => formatMoney(cents, currency)).join(" + ");

/**
 * Reads a typed or scraped price, such as "24.99", "1,299.00", "24,99 €" or "1.299,00", as cents. The last
 * separator followed by one or two digits is the decimal one; any other separator groups thousands.
 */
export const parsePrice = (text: string): number | null => {
  const cleaned = text.replace(/[^\d.,]/g, "");
  if (!/\d/.test(cleaned)) return null;
  const decimal = /[.,](\d{1,2})$/.exec(cleaned);
  const whole = (decimal === null ? cleaned : cleaned.slice(0, decimal.index)).replace(/[.,]/g, "");
  const fraction = decimal === null ? "00" : decimal[1]!.padEnd(2, "0");
  const cents = Number(whole === "" ? "0" : whole) * 100 + Number(fraction);
  return Number.isSafeInteger(cents) ? cents : null;
};

/** `planned` less `spent`, per currency: what the gifts not bought yet will cost. */
const stillToSpend = ({ planned, spent }: Tally): Totals =>
  new Map([...planned].map(([currency, cents]) => [currency, cents - (spent.get(currency) ?? 0)] as const).filter(([, cents]) => cents > 0));

/**
 * One person's money in Giftwise's words: "€64.99 + €35 planned of €150", "€49.99 of €120", "€150 budget", or
 * "€85 + €20 planned" without a budget. Empty when there's nothing to say.
 */
export const moneyLine = (summary: Tally, budgetCents: number | null, currency: string): string => {
  const toSpend = stillToSpend(summary);
  const parts = [summary.spent.size > 0 ? formatTotals(summary.spent) : null, toSpend.size > 0 ? `${formatTotals(toSpend)} planned` : null]
    .filter((part) => part !== null);
  const used = parts.join(" + ");
  if (budgetCents === null) return used;
  const budget = formatMoney(budgetCents, currency);
  return used === "" ? `${budget} budget` : `${used} of ${budget}`;
};


/** How many gifts are at each status, every status present even at zero. */
export const statusCounts = (gifts: ReadonlyArray<Gift>): ReadonlyMap<GiftStatus, number> =>
  new Map(giftStatuses.map((status) => [status, gifts.filter((gift) => gift.status === status).length]));

/** Where a list stands, in status order and leaving out the empty ones: "2 to buy · 1 shipped · 1 to pick up". */
export const statusLine = (gifts: ReadonlyArray<Gift>): string =>
  [...statusCounts(gifts)].filter(([, count]) => count > 0).map(([status, count]) => `${count} ${giftStatusPhrase[status]}`).join(" · ");
