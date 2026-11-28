import * as Schema from "effect/Schema";

export const PersonId = Schema.String.pipe(Schema.brand("PersonId"));
export type PersonId = typeof PersonId.Type;

/** Minor units (cents) of the app's currency. */
export const Cents = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
export type Cents = typeof Cents.Type;

const Name = Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(80));
const Note = Schema.String.check(Schema.isMaxLength(1000));

/** Someone whose Christmas list is tracked. Their budget is in the app's currency. */
export const Person = Schema.Struct({
  id: PersonId,
  name: Schema.String,
  budgetCents: Schema.NullOr(Cents),
  note: Schema.String,
  createdAt: Schema.Number,
});
export type Person = typeof Person.Type;

export const PersonInput = Schema.Struct({
  name: Name,
  budgetCents: Schema.NullOr(Cents),
  note: Note,
});
export type PersonInput = typeof PersonInput.Type;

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
