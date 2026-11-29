import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const people = sqliteTable("people", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  // "MM-DD"
  birthday: text("birthday"),
  christmasBudgetCents: integer("christmas_budget_cents"),
  birthdayBudgetCents: integer("birthday_budget_cents"),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at").notNull(),
});

export const gifts = sqliteTable("gifts", {
  id: text("id").primaryKey(),
  personId: text("person_id").notNull().references(() => people.id, { onDelete: "cascade" }),
  // A Christmas, or the birthday of the gift's person, in `occasion_year`.
  occasionKind: text("occasion_kind", { enum: ["christmas", "birthday"] }).notNull(),
  occasionYear: integer("occasion_year").notNull(),
  title: text("title").notNull(),
  url: text("url"),
  siteName: text("site_name"),
  // R2 key of the stored product image.
  imageKey: text("image_key"),
  priceCents: integer("price_cents"),
  currency: text("currency").notNull(),
  status: text("status", { enum: ["to-buy", "ordered", "shipped", "pickup", "arrived", "wrapped"] }).notNull().default("to-buy"),
  notes: text("notes").notNull().default(""),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [index("gifts_person_idx").on(table.personId, table.createdAt)]);

export type PersonRow = typeof people.$inferSelect;
export type GiftRow = typeof gifts.$inferSelect;
