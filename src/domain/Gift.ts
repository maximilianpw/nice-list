import * as Schema from "effect/Schema";
import { Occasion } from "./Occasion.ts";
import { Cents, PersonId } from "./Person.ts";

export const GiftId = Schema.String.pipe(Schema.brand("GiftId"));
export type GiftId = typeof GiftId.Type;

/**
 * Where a gift is on its way from someone's list to under the tree. A parcel goes ordered, shipped, then either
 * to a pickup point or straight home; a gift bought in a shop goes straight to "arrived", shown as "At home".
 */
export const GiftStatus = Schema.Literals(["to-buy", "ordered", "shipped", "pickup", "arrived", "wrapped"]);
export type GiftStatus = typeof GiftStatus.Type;

export const giftStatuses: ReadonlyArray<GiftStatus> = GiftStatus.literals;

export const giftStatusLabel = {
  "to-buy": "To buy",
  ordered: "Ordered",
  shipped: "Shipped",
  pickup: "Ready for pickup",
  arrived: "At home",
  wrapped: "Wrapped",
} satisfies Record<GiftStatus, string>;

/** A status as it reads in a count: "2 to buy · 1 to pick up". */
export const giftStatusPhrase = {
  "to-buy": "to buy",
  ordered: "ordered",
  shipped: "shipped",
  pickup: "to pick up",
  arrived: "at home",
  wrapped: "wrapped",
} satisfies Record<GiftStatus, string>;

/** A bought gift is any that's past "to buy": its money is spent. */
export const isBought = (status: GiftStatus): boolean => status !== "to-buy";

/** ISO 4217 code, as product pages and `Intl.NumberFormat` write them. */
export const CurrencyCode = Schema.String.check(Schema.isPattern(/^[A-Z]{3}$/));

export const Gift = Schema.Struct({
  id: GiftId,
  personId: PersonId,
  occasion: Occasion,
  title: Schema.String,
  // The product page it came from, when it came from one.
  url: Schema.NullOr(Schema.String),
  siteName: Schema.NullOr(Schema.String),
  // Same-origin address of the stored copy of the product image.
  imageUrl: Schema.NullOr(Schema.String),
  priceCents: Schema.NullOr(Cents),
  currency: CurrencyCode,
  status: GiftStatus,
  notes: Schema.String,
  createdAt: Schema.Number,
  updatedAt: Schema.Number,
});
export type Gift = typeof Gift.Type;

const Title = Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(300));
const Notes = Schema.String.check(Schema.isMaxLength(2000));
const WebAddress = Schema.Trim.check(Schema.isMaxLength(2000), Schema.isPattern(/^https?:\/\/\S+$/i));

/**
 * A new gift from what was pasted: a product link, whose page fills in the title, image and price, or a plain
 * description for something with no link.
 */
export const AddGift = Schema.Struct({
  personId: PersonId,
  occasion: Occasion,
  pasted: Schema.Trim.check(Schema.isMinLength(1), Schema.isMaxLength(2000)),
});
export type AddGift = typeof AddGift.Type;

/**
 * The fields an edit replaces. `imageSource` fetches a new picture from that address. A new `occasion` moves the
 * gift to another Christmas or birthday of its person.
 */
export const UpdateGift = Schema.Struct({
  personId: Schema.optionalKey(PersonId),
  occasion: Schema.optionalKey(Occasion),
  title: Schema.optionalKey(Title),
  url: Schema.optionalKey(Schema.NullOr(WebAddress)),
  priceCents: Schema.optionalKey(Schema.NullOr(Cents)),
  currency: Schema.optionalKey(CurrencyCode),
  status: Schema.optionalKey(GiftStatus),
  notes: Schema.optionalKey(Notes),
  imageSource: Schema.optionalKey(WebAddress),
  removeImage: Schema.optionalKey(Schema.Boolean),
});
export type UpdateGift = typeof UpdateGift.Type;

/** The first web address in pasted text, as share sheets often add a title before the link. */
export const findWebAddress = (text: string): string | null => {
  const match = /https?:\/\/[^\s<>"']+/i.exec(text);
  if (match === null) return null;
  // Trailing punctuation from a sentence isn't part of the link.
  return match[0].replace(/[),.;:!?]+$/, "");
};

export class GiftNotFound extends Schema.TaggedError<GiftNotFound>()(
  "GiftNotFound",
  { giftId: GiftId },
  { httpApiStatus: 404 },
) {}
