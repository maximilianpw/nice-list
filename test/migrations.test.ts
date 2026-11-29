import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

// Applies the migrations after `after` up to `until`, in file order as Alchemy does, over SQLite as D1 runs it.
const migrate = (database: DatabaseSync, after: string, until: string) => {
  for (const file of readdirSync("migrations").toSorted()) {
    if (file > after && file <= until) database.exec(readFileSync(`migrations/${file}`, "utf8"));
  }
};

describe("0001_occasions", () => {
  it("keeps the budget as the Christmas budget and puts each gift on the Christmas it was added for", () => {
    const database = new DatabaseSync(":memory:");
    migrate(database, "", "0000_initial.sql");
    database.exec("INSERT INTO people (id, name, budget_cents, created_at) VALUES ('p', 'Mum', 12000, 0)");
    const insertGift = database.prepare("INSERT INTO gifts (id, person_id, title, currency, created_at, updated_at) VALUES (?, 'p', 'x', 'EUR', ?, ?)");
    for (const [id, at] of [["november", Date.UTC(2026, 10, 2)], ["christmas day", Date.UTC(2026, 11, 25, 22)], ["boxing day", Date.UTC(2026, 11, 26, 1)]] as const) {
      insertGift.run(id, at, at);
    }

    migrate(database, "0000_initial.sql", "0001_occasions.sql");

    expect(database.prepare("SELECT christmas_budget_cents, birthday_budget_cents, birthday FROM people").get()).toEqual({
      christmas_budget_cents: 12000,
      birthday_budget_cents: null,
      birthday: null,
    });
    expect(database.prepare("SELECT id, occasion_kind, occasion_year FROM gifts ORDER BY created_at").all()).toEqual([
      { id: "november", occasion_kind: "christmas", occasion_year: 2026 },
      { id: "christmas day", occasion_kind: "christmas", occasion_year: 2026 },
      { id: "boxing day", occasion_kind: "christmas", occasion_year: 2027 },
    ]);
  });
});
