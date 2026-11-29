import * as Schema from "effect/Schema";
import * as SchemaGetter from "effect/SchemaGetter";

// Gifts are for a Christmas or for their person's birthday, each in a year. An occasion is that pair alone: a
// birthday is always the birthday of the person the gift is for, so it needs no reference of its own.

export const OccasionKind = Schema.Literals(["christmas", "birthday"]);
export type OccasionKind = typeof OccasionKind.Type;

export const OccasionYear = Schema.Int.check(Schema.isBetween({ minimum: 2000, maximum: 2200 }));

export const Occasion = Schema.Struct({ kind: OccasionKind, year: OccasionYear });
export type Occasion = typeof Occasion.Type;

const keyPattern = /^(christmas|birthday)-(\d{4})$/;

/** An occasion in a URL, as "christmas-2026" or "birthday-2027". */
export const OccasionFromKey = Schema.String.check(Schema.isPattern(keyPattern)).pipe(
  Schema.decodeTo(Occasion, {
    // The pattern was checked first, so the key is a kind, a dash and four digits.
    decode: SchemaGetter.transform((key: string) => ({
      kind: key.startsWith("christmas") ? "christmas" : "birthday",
      year: Number(key.slice(-4)),
    })),
    encode: SchemaGetter.transform(({ kind, year }: Occasion) => `${kind}-${year}`),
  }),
);

const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** A month and day, "MM-DD", without the year of birth. 29 February is a birthday too. */
export const Birthday = Schema.String.check(
  Schema.isPattern(/^\d{2}-\d{2}$/),
  Schema.makeFilter((text: string) => {
    const [month, day] = text.split("-").map(Number) as [number, number];
    return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth[month - 1]! ? true : "Not a day of the year";
  }),
).pipe(Schema.brand("Birthday"));
export type Birthday = typeof Birthday.Type;

export const birthdayOf = (month: number, day: number): Birthday | null => {
  const text = `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return Schema.is(Birthday)(text) ? text : null;
};

export const birthdayParts = (birthday: Birthday): { readonly month: number; readonly day: number } => {
  const [month, day] = birthday.split("-").map(Number) as [number, number];
  return { month, day };
};

const DAY = 24 * 60 * 60 * 1000;

// Days are counted in UTC, so the server's render and the browser's hydration agree on them.
const startOfDay = (now: number): number => {
  const today = new Date(now);
  return Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
};

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const christmasDay = (year: number) => Date.UTC(year, 11, 25);

/** The day of `birthday` in `year`. In other years than leap years, 29 February is celebrated on the 28th. */
const birthdayIn = (year: number, birthday: Birthday) => {
  const { month, day } = birthdayParts(birthday);
  return Date.UTC(year, month - 1, month === 2 && day === 29 && !isLeapYear(year) ? 28 : day);
};

/** The day an occasion falls on. A birthday's is unknown while the person's birthday is. */
export const occasionDay = (occasion: Occasion, birthday: Birthday | null): number | null =>
  occasion.kind === "christmas" ? christmasDay(occasion.year) : birthday === null ? null : birthdayIn(occasion.year, birthday);

/** The Christmas being planned: this year's until Christmas Day is over, then next year's. */
export const currentChristmas = (now: number): Occasion => {
  const year = new Date(now).getUTCFullYear();
  return { kind: "christmas", year: startOfDay(now) > christmasDay(year) ? year + 1 : year };
};

/** The person's next birthday, today's included. */
export const nextBirthday = (birthday: Birthday, now: number): Occasion => {
  const year = new Date(now).getUTCFullYear();
  return { kind: "birthday", year: startOfDay(now) > birthdayIn(year, birthday) ? year + 1 : year };
};

/** Whole days from `now` to `day`. Today is 0. */
export const daysUntil = (day: number, now: number): number => Math.round((day - startOfDay(now)) / DAY);

/** Whole days from `now` until the next 25 December, in UTC. Christmas Day itself is 0. */
export const daysUntilChristmas = (now: number): number => daysUntil(christmasDay(currentChristmas(now).year), now);

/** Over: its day was before today. A birthday whose day isn't known is over once its year is. */
export const isPast = (occasion: Occasion, birthday: Birthday | null, now: number): boolean => {
  const day = occasionDay(occasion, birthday);
  return day === null ? occasion.year < new Date(now).getUTCFullYear() : day < startOfDay(now);
};

/** What a person's gifts are being planned for: this Christmas and, when it's known, their next birthday. Soonest first. */
export const upcomingOccasions = (birthday: Birthday | null, now: number): readonly [Occasion, ...Array<Occasion>] => {
  const christmas = currentChristmas(now);
  if (birthday === null) return [christmas];
  const next = nextBirthday(birthday, now);
  return birthdayIn(next.year, birthday) < christmasDay(christmas.year) ? [next, christmas] : [christmas, next];
};

export const sameOccasion = (a: Occasion, b: Occasion): boolean => a.kind === b.kind && a.year === b.year;

/** Newest first; on the same year, Christmas after the birthday, as it's the later of the two in most years. */
export const byRecency = (a: Occasion, b: Occasion): number => b.year - a.year || (a.kind === b.kind ? 0 : a.kind === "christmas" ? -1 : 1);

/** "Christmas 2026", "Birthday 2027". */
export const occasionLabel = ({ kind, year }: Occasion): string => `${kind === "christmas" ? "Christmas" : "Birthday"} ${year}`;

/** A day as it reads in a sentence: "12 Jan". */
export const formatDay = (day: number): string =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(day);

/** "today", "tomorrow", "in 12 days". */
export const formatCountdown = (days: number): string => (days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);
