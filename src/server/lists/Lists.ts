import { findWebAddress, GiftId, GiftNotFound, type AddGift, type Gift, type UpdateGift } from "#domain/Gift";
import { PersonId, PersonNotFound, type PeopleList, type Person, type PersonInput } from "#domain/Person";
import type { StorageUnavailable } from "#domain/Storage";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { ImageStore } from "../images/ImageStore.ts";
import { LinkPreview } from "../links/LinkPreview.ts";
import type { ProductDetails } from "../links/product-page.ts";
import { Store, type GiftChanges, type StoredGift } from "../persistence/Store.ts";

/** The address pages load a stored picture from. The Worker serves it from R2 at `/images/<key>`. */
export const imageAddress = (key: string): string => `/images/${key}`;

/** The R2 key in an image address, or nothing for any other path. */
export const imageKeyOf = (path: string): string | null => {
  const match = /^\/images\/(gifts\/[\w-]{1,64})$/.exec(path);
  return match === null ? null : match[1]!;
};

const toGift = ({ imageKey, ...gift }: StoredGift): Gift => ({ ...gift, imageUrl: imageKey === null ? null : imageAddress(imageKey) });

const siteOf = (address: string): string | null => {
  try {
    return new URL(address).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

/** People's lists and the gifts on them: what the API does, over storage and the shops' pages. */
export class Lists extends Context.Service<Lists, {
  readonly listPeople: Effect.Effect<PeopleList, StorageUnavailable>;
  createPerson(input: PersonInput): Effect.Effect<Person, StorageUnavailable>;
  updatePerson(id: PersonId, input: PersonInput): Effect.Effect<Person, PersonNotFound | StorageUnavailable>;
  removePerson(id: PersonId): Effect.Effect<void, PersonNotFound | StorageUnavailable>;
  readonly listGifts: Effect.Effect<ReadonlyArray<Gift>, StorageUnavailable>;
  addGift(input: AddGift): Effect.Effect<Gift, PersonNotFound | StorageUnavailable>;
  updateGift(id: GiftId, input: UpdateGift): Effect.Effect<Gift, GiftNotFound | PersonNotFound | StorageUnavailable>;
  refreshGift(id: GiftId): Effect.Effect<Gift, GiftNotFound | StorageUnavailable>;
  removeGift(id: GiftId): Effect.Effect<void, GiftNotFound | StorageUnavailable>;
}>()("christmas/Lists") {
  /** Budgets and unpriced gifts are in `currency`, an ISO 4217 code. */
  static readonly layerNoDeps = (options: { readonly currency: string }) =>
    Layer.effect(Lists, makeLists(options.currency));
}

const makeLists = (currency: string) =>
  Effect.gen(function* () {
    const store = yield* Store;
    const images = yield* ImageStore;
    const links = yield* LinkPreview;

    const newId = Effect.sync(() => crypto.randomUUID());

    const existingPerson = (id: PersonId) =>
      store.getPerson(id).pipe(
        Effect.flatMap(Option.match({ onNone: () => Effect.fail(new PersonNotFound({ personId: id })), onSome: Effect.succeed })),
      );

    const existingGift = (id: GiftId) =>
      store.getGift(id).pipe(
        Effect.flatMap(Option.match({ onNone: () => Effect.fail(new GiftNotFound({ giftId: id })), onSome: Effect.succeed })),
      );

    const getGift = (id: GiftId) => existingGift(id).pipe(Effect.map(toGift));

    // A product page that can't be read still makes a gift, from what was pasted.
    const readPage = (address: string) =>
      links.read(address).pipe(
        Effect.tapError((error) => Effect.logWarning("Product page unreadable", error)),
        Effect.option,
      );

    // A copy of the picture at `address`, stored under a new key, or nothing when it can't be fetched.
    const storePicture = Effect.fn("Lists.storePicture")(function* (address: string | null) {
      if (address === null) return null;
      const picture = yield* links.download(address).pipe(
        Effect.tapError((error) => Effect.logWarning("Product picture unreadable", error)),
        Effect.option,
      );
      if (Option.isNone(picture)) return null;
      const key = `gifts/${yield* newId}`;
      yield* images.put(key, picture.value);
      return key;
    });

    // Deleting a picture that's no longer used can fail without failing the change that dropped it.
    const discardPictures = (keys: ReadonlyArray<string | null>) =>
      images.remove(keys.filter((key): key is string => key !== null)).pipe(Effect.ignore);

    const listPeople = store.listPeople.pipe(
      Effect.map((people): PeopleList => ({ currency, people })),
      Effect.withSpan("Lists.listPeople"),
    );

    const createPerson = Effect.fn("Lists.createPerson")(function* (input: PersonInput) {
      const person: Person = { id: PersonId.make(yield* newId), ...input, createdAt: yield* Clock.currentTimeMillis };
      yield* store.insertPerson(person);
      return person;
    });

    const updatePerson = Effect.fn("Lists.updatePerson")(function* (id: PersonId, input: PersonInput) {
      const person: Person = { ...(yield* existingPerson(id)), ...input };
      yield* store.updatePerson(person);
      return person;
    });

    const removePerson = Effect.fn("Lists.removePerson")(function* (id: PersonId) {
      yield* existingPerson(id);
      yield* discardPictures(yield* store.deletePerson(id));
    });

    const listGifts = store.listGifts.pipe(Effect.map((gifts) => gifts.map(toGift)), Effect.withSpan("Lists.listGifts"));

    const addGift = Effect.fn("Lists.addGift")(function* ({ personId, occasion, pasted }: AddGift) {
      yield* existingPerson(personId);
      const address = findWebAddress(pasted);
      // Share sheets put the product's name beside its link; without a link, the text is the gift.
      const described = (address === null ? pasted : pasted.replace(address, "")).replace(/\s+/g, " ").trim();
      const details: Option.Option<ProductDetails> = address === null ? Option.none() : yield* readPage(address);
      const found = Option.getOrNull(details);
      const now = yield* Clock.currentTimeMillis;
      const gift: StoredGift = {
        id: GiftId.make(yield* newId),
        personId,
        occasion,
        title: (found?.title ?? (described || null) ?? siteOf(address ?? "") ?? pasted).slice(0, 300),
        url: address,
        siteName: found?.siteName ?? (address === null ? null : siteOf(address)),
        imageKey: yield* storePicture(found?.imageUrl ?? null),
        priceCents: found?.priceCents ?? null,
        currency: found?.currency ?? currency,
        status: "to-buy",
        notes: address !== null && found?.title != null && described !== "" && described !== found.title ? described : "",
        createdAt: now,
        updatedAt: now,
      };
      yield* store.insertGift(gift);
      return toGift(gift);
    });

    const updateGift = Effect.fn("Lists.updateGift")(function* (id: GiftId, { imageSource, removeImage, ...fields }: UpdateGift) {
      const gift = yield* existingGift(id);
      if (fields.personId !== undefined && fields.personId !== gift.personId) yield* existingPerson(fields.personId);
      const changes: { -readonly [K in keyof GiftChanges]: GiftChanges[K] } = { ...fields };
      if (fields.url !== undefined && fields.url !== gift.url) changes.siteName = fields.url === null ? null : siteOf(fields.url);
      if (imageSource !== undefined) {
        const key = yield* storePicture(imageSource);
        if (key !== null) changes.imageKey = key;
      } else if (removeImage === true) {
        changes.imageKey = null;
      }
      yield* store.updateGift(id, changes, yield* Clock.currentTimeMillis);
      if (changes.imageKey !== undefined) yield* discardPictures([gift.imageKey]);
      return yield* getGift(id);
    });

    const refreshGift = Effect.fn("Lists.refreshGift")(function* (id: GiftId) {
      const gift = yield* existingGift(id);
      if (gift.url === null) return toGift(gift);
      const details = yield* readPage(gift.url);
      if (Option.isNone(details)) return toGift(gift);
      const { title, imageUrl, priceCents, currency: pageCurrency, siteName } = details.value;
      const imageKey = yield* storePicture(imageUrl);
      const changes: GiftChanges = {
        siteName,
        ...(title === null ? {} : { title: title.slice(0, 300) }),
        ...(priceCents === null ? {} : { priceCents, currency: pageCurrency ?? gift.currency }),
        ...(imageKey === null ? {} : { imageKey }),
      };
      yield* store.updateGift(id, changes, yield* Clock.currentTimeMillis);
      if (imageKey !== null) yield* discardPictures([gift.imageKey]);
      return yield* getGift(id);
    });

    const removeGift = Effect.fn("Lists.removeGift")(function* (id: GiftId) {
      const gift = yield* existingGift(id);
      yield* store.deleteGift(id);
      yield* discardPictures([gift.imageKey]);
    });

    return Lists.of({ listPeople, createPerson, updatePerson, removePerson, listGifts, addGift, updateGift, refreshGift, removeGift });
  });
