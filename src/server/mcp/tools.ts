import { AddGift, Gift, GiftId, GiftNotFound, GiftStatus, UpdateGift } from "#domain/Gift";
import { Birthday, Occasion } from "#domain/Occasion";
import { PeopleList, Person, PersonId, PersonInput, PersonNotFound } from "#domain/Person";
import { StorageUnavailable } from "#domain/Storage";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Schema from "effect/Schema";

// The tools an MCP client sees: the HTTP API's operations, worded for a model, plus the overview the app's front page
// shows. Handlers are in `./http.ts`.

const occasionField = Occasion.annotate({
  description: 'A Christmas or the person\'s own birthday in a year, e.g. {"kind":"christmas","year":2026}.',
});
const personIdField = PersonId.annotate({ description: "A person's id, from list_people or overview." });
const giftIdField = GiftId.annotate({ description: "A gift's id, from list_gifts." });

const OccasionPlan = Schema.Struct({
  occasion: Occasion,
  label: Schema.String,
  day: Schema.NullOr(Schema.String).annotate({ description: "The occasion's date, YYYY-MM-DD, or null while the birthday is unknown." }),
  daysUntil: Schema.NullOr(Schema.Number),
  gifts: Schema.Number,
  status: Schema.String.annotate({ description: 'Where its gifts are, e.g. "2 to buy · 1 shipped · 1 to pick up".' }),
  money: Schema.String.annotate({ description: 'Spent and planned against the budget, e.g. "€49.99 + €35 planned of €120".' }),
});

const PersonPlan = Schema.Struct({
  personId: PersonId,
  name: Schema.String,
  birthday: Schema.NullOr(Birthday),
  upcoming: Schema.Array(OccasionPlan),
  stillToBuyFromEarlier: Schema.Number.annotate({
    description: "Gifts still to buy from occasions that are over. Move them to an upcoming occasion with update_gift.",
  }),
});

/** What the app's overview shows: each person's upcoming occasions and where their gifts are. */
export const Overview = Schema.Struct({
  today: Schema.String,
  currency: Schema.String,
  people: Schema.Array(PersonPlan),
});
export type Overview = typeof Overview.Type;

export const GiftList = Schema.Struct({ gifts: Schema.Array(Gift) });

const Removed = Schema.Struct({ removed: Schema.Boolean });

const ListPeople = Tool.make("list_people", {
  description: "Everyone on the nice list, with their birthday (MM-DD) and budgets in integer cents of `currency`.",
  success: PeopleList,
  failure: StorageUnavailable,
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const GetOverview = Tool.make("overview", {
  description:
    "Each person's upcoming occasions (this Christmas, and their next birthday when it's known) with a count of their gifts " +
    "by status and their spending against the budget. Start here to find people's ids and which occasions are being planned.",
  success: Overview,
  failure: StorageUnavailable,
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const ListGifts = Tool.make("list_gifts", {
  description:
    "Gifts, optionally only one person's, one occasion's or one status's. Statuses: to-buy, ordered, shipped, " +
    'pickup (waiting at a locker or counter), arrived (at home), wrapped. Use status "pickup" for the pickup run. ' +
    "Prices are integer cents in the gift's own currency.",
  parameters: Schema.Struct({
    personId: Schema.optionalKey(personIdField),
    occasion: Schema.optionalKey(occasionField),
    status: Schema.optionalKey(GiftStatus),
  }),
  success: GiftList,
  failure: StorageUnavailable,
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const AddGiftTool = Tool.make("add_gift", {
  description:
    "Adds a gift for a person and occasion, as to-buy. Give a product link and the shop's page fills in the title, " +
    "price and picture; text beside the link becomes the notes. Without a link the text is the gift.",
  parameters: Schema.Struct({
    personId: personIdField,
    occasion: occasionField,
    pasted: AddGift.fields.pasted.annotate({ description: "A product link, a link with a description, or just a description." }),
  }),
  success: Gift,
  failure: Schema.Union([PersonNotFound, StorageUnavailable]),
})
  .annotate(Tool.Destructive, false);

const UpdateGiftTool = Tool.make("update_gift", {
  description:
    "Changes a gift: only the fields given are changed. Move it along with `status`, to another occasion with " +
    "`occasion`, or to another person with `personId`. `priceCents` is integer cents; null clears it. `imageSource` " +
    "fetches a new picture from that address; `removeImage` drops the picture.",
  parameters: Schema.Struct({ giftId: giftIdField, ...UpdateGift.fields }),
  success: Gift,
  failure: Schema.Union([GiftNotFound, PersonNotFound, StorageUnavailable]),
})
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const RefreshGift = Tool.make("refresh_gift", {
  description: "Reads the gift's product page again for its current title, price and picture.",
  parameters: Schema.Struct({ giftId: giftIdField }),
  success: Gift,
  failure: Schema.Union([GiftNotFound, StorageUnavailable]),
})
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const RemoveGift = Tool.make("remove_gift", {
  description: "Deletes a gift and its picture. This can't be undone.",
  parameters: Schema.Struct({ giftId: giftIdField }),
  success: Removed,
  failure: Schema.Union([GiftNotFound, StorageUnavailable]),
})
  .annotate(Tool.Destructive, true)
  .annotate(Tool.OpenWorld, false);

const CreatePerson = Tool.make("create_person", {
  description:
    "Adds someone to the nice list. `birthday` is MM-DD (no year) or null; budgets are integer cents of the app's " +
    "currency, or null for none, and hold for every year.",
  parameters: PersonInput,
  success: Person,
  failure: StorageUnavailable,
})
  .annotate(Tool.Destructive, false)
  .annotate(Tool.OpenWorld, false);

const UpdatePerson = Tool.make("update_person", {
  description: "Changes someone's name, birthday, budgets or note: only the fields given are changed; null clears one.",
  parameters: Schema.Struct({
    personId: personIdField,
    name: Schema.optionalKey(PersonInput.fields.name),
    birthday: Schema.optionalKey(PersonInput.fields.birthday),
    christmasBudgetCents: Schema.optionalKey(PersonInput.fields.christmasBudgetCents),
    birthdayBudgetCents: Schema.optionalKey(PersonInput.fields.birthdayBudgetCents),
    note: Schema.optionalKey(PersonInput.fields.note),
  }),
  success: Person,
  failure: Schema.Union([PersonNotFound, StorageUnavailable]),
})
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const RemovePerson = Tool.make("remove_person", {
  description: "Deletes a person with all their gifts and pictures, for every year. This can't be undone.",
  parameters: Schema.Struct({ personId: personIdField }),
  success: Removed,
  failure: Schema.Union([PersonNotFound, StorageUnavailable]),
})
  .annotate(Tool.Destructive, true)
  .annotate(Tool.OpenWorld, false);

export const NiceListToolkit = Toolkit.make(
  GetOverview,
  ListPeople,
  ListGifts,
  AddGiftTool,
  UpdateGiftTool,
  RefreshGift,
  RemoveGift,
  CreatePerson,
  UpdatePerson,
  RemovePerson,
);
