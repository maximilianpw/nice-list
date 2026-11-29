import * as Schema from "effect/Schema";
import { Birthday, type OccasionKind } from "./Occasion.ts";

export const PersonId = Schema.String.pipe(Schema.brand("PersonId"));
export type PersonId = typeof PersonId.Type;

/** The currency of budgets and of gifts without a price of their own, as ISO 4217. */
export const APP_CURRENCY = "EUR";

/** Minor units (cents) of a currency. */
export const Cents = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
export type Cents = typeof Cents.Type;

const Name = Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(80));
const Note = Schema.String.check(Schema.isMaxLength(1000));

/**
 * Someone whose lists are tracked: one for each Christmas and, once their birthday is known, one for each birthday.
 * Their budgets are in the app's currency and hold for every year.
 */
export const Person = Schema.Struct({
  id: PersonId,
  name: Schema.String,
  birthday: Schema.NullOr(Birthday),
  christmasBudgetCents: Schema.NullOr(Cents),
  birthdayBudgetCents: Schema.NullOr(Cents),
  note: Schema.String,
  createdAt: Schema.Number,
});
export type Person = typeof Person.Type;

export const PersonInput = Schema.Struct({
  name: Name,
  birthday: Schema.NullOr(Birthday),
  christmasBudgetCents: Schema.NullOr(Cents),
  birthdayBudgetCents: Schema.NullOr(Cents),
  note: Note,
});
export type PersonInput = typeof PersonInput.Type;

/** What the person's gifts for that kind of occasion may cost, if anything was set. */
export const budgetFor = (person: Person, kind: OccasionKind): number | null =>
  kind === "christmas" ? person.christmasBudgetCents : person.birthdayBudgetCents;

/** Everyone, with the currency their budgets are written in. */
export const PeopleList = Schema.Struct({
  currency: Schema.String,
  people: Schema.Array(Person),
});
export type PeopleList = typeof PeopleList.Type;

export class PersonNotFound extends Schema.TaggedError<PersonNotFound>()(
  "PersonNotFound",
  { personId: PersonId },
  { httpApiStatus: 404 },
) {}
