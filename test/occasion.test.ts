import {
  Birthday,
  birthdayOf,
  byRecency,
  currentChristmas,
  daysUntilChristmas,
  isPast,
  nextBirthday,
  OccasionFromKey,
  occasionDay,
  upcomingOccasions,
} from "#domain/Occasion";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vitest";

const birthday = (text: string) => Birthday.make(text);

describe("daysUntilChristmas", () => {
  it("counts to this year's Christmas", () => expect(daysUntilChristmas(Date.UTC(2026, 10, 28, 18))).toBe(27));
  it("is 0 on Christmas Day", () => expect(daysUntilChristmas(Date.UTC(2026, 11, 25, 23))).toBe(0));
  it("counts to next year's after Christmas", () => expect(daysUntilChristmas(Date.UTC(2026, 11, 26))).toBe(364));
});

describe("currentChristmas", () => {
  it("is this year's through Christmas Day", () => expect(currentChristmas(Date.UTC(2026, 11, 25, 23)).year).toBe(2026));
  it("is next year's from Boxing Day", () => expect(currentChristmas(Date.UTC(2026, 11, 26)).year).toBe(2027));
});

describe("Birthday", () => {
  it.each([["01-31", true], ["02-29", true], ["02-30", false], ["04-31", false], ["13-01", false], ["1-5", false]])(
    "%s is a birthday: %s",
    (text, valid) => expect(Schema.is(Birthday)(text)).toBe(valid),
  );
  it("is made from a month and a day", () => {
    expect(birthdayOf(3, 7)).toBe("03-07");
    expect(birthdayOf(2, 30)).toBeNull();
  });
});

describe("nextBirthday", () => {
  const now = Date.UTC(2026, 10, 29, 12);
  it("is today's when it's today", () => expect(nextBirthday(birthday("11-29"), now).year).toBe(2026));
  it("is next year's once this year's is over", () => expect(nextBirthday(birthday("11-28"), now).year).toBe(2027));
  it("falls on 28 February outside leap years", () => {
    expect(occasionDay({ kind: "birthday", year: 2027 }, birthday("02-29"))).toBe(Date.UTC(2027, 1, 28));
    expect(occasionDay({ kind: "birthday", year: 2028 }, birthday("02-29"))).toBe(Date.UTC(2028, 1, 29));
  });
});

describe("upcomingOccasions", () => {
  const now = Date.UTC(2026, 10, 29);
  it("is this Christmas alone without a birthday", () => expect(upcomingOccasions(null, now)).toEqual([{ kind: "christmas", year: 2026 }]));
  it("puts the sooner of the birthday and Christmas first", () => {
    expect(upcomingOccasions(birthday("12-03"), now)).toEqual([{ kind: "birthday", year: 2026 }, { kind: "christmas", year: 2026 }]);
    expect(upcomingOccasions(birthday("01-10"), now)).toEqual([{ kind: "christmas", year: 2026 }, { kind: "birthday", year: 2027 }]);
  });
});

describe("isPast", () => {
  const now = Date.UTC(2026, 10, 29, 9);
  it("is over from the day after", () => {
    expect(isPast({ kind: "birthday", year: 2026 }, birthday("11-29"), now)).toBe(false);
    expect(isPast({ kind: "birthday", year: 2026 }, birthday("11-28"), now)).toBe(true);
    expect(isPast({ kind: "christmas", year: 2025 }, null, now)).toBe(true);
  });
  it("judges a birthday whose day isn't known by its year", () => {
    expect(isPast({ kind: "birthday", year: 2026 }, null, now)).toBe(false);
    expect(isPast({ kind: "birthday", year: 2025 }, null, now)).toBe(true);
  });
});

describe("OccasionFromKey", () => {
  it("reads and writes an occasion in a URL", () => {
    expect(Schema.decodeUnknownSync(OccasionFromKey)("birthday-2027")).toEqual({ kind: "birthday", year: 2027 });
    expect(Schema.encodeSync(OccasionFromKey)({ kind: "christmas", year: 2026 })).toBe("christmas-2026");
  });
  it.each(["easter-2026", "christmas-26", "christmas-1999"])("refuses %s", (key) =>
    expect(Schema.decodeUnknownOption(OccasionFromKey)(key)._tag).toBe("None"));
});

describe("byRecency", () => {
  it("puts the newest first, Christmas after the birthday of its year", () =>
    expect([
      { kind: "birthday", year: 2025 },
      { kind: "christmas", year: 2025 },
      { kind: "christmas", year: 2026 },
    ].toSorted(byRecency as never)).toEqual([
      { kind: "christmas", year: 2026 },
      { kind: "christmas", year: 2025 },
      { kind: "birthday", year: 2025 },
    ]));
});
