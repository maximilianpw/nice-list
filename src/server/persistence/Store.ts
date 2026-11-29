import { GiftId, type Gift, type GiftStatus } from "#domain/Gift";
import { Birthday, type Occasion } from "#domain/Occasion";
import { PersonId, type Person } from "#domain/Person";
import { StorageUnavailable } from "#domain/Storage";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { gifts, people, type GiftRow, type PersonRow } from "./schema.ts";

/** A gift as stored, with its image as an R2 key rather than an address. */
export interface StoredGift extends Omit<Gift, "imageUrl"> {
  readonly imageKey: string | null;
}

export interface GiftChanges {
  readonly personId?: PersonId;
  readonly occasion?: Occasion;
  readonly title?: string;
  readonly url?: string | null;
  readonly siteName?: string | null;
  readonly imageKey?: string | null;
  readonly priceCents?: number | null;
  readonly currency?: string;
  readonly status?: GiftStatus;
  readonly notes?: string;
}

/** People and their gifts. Absence is `Option.none`; failures are `StorageUnavailable`. */
export class Store extends Context.Service<Store, {
  readonly listPeople: Effect.Effect<ReadonlyArray<Person>, StorageUnavailable>;
  getPerson(id: PersonId): Effect.Effect<Option.Option<Person>, StorageUnavailable>;
  insertPerson(person: Person): Effect.Effect<void, StorageUnavailable>;
  updatePerson(person: Person): Effect.Effect<void, StorageUnavailable>;
  /** Removes the person and their gifts, answering the image keys left to delete. */
  deletePerson(id: PersonId): Effect.Effect<ReadonlyArray<string>, StorageUnavailable>;
  readonly listGifts: Effect.Effect<ReadonlyArray<StoredGift>, StorageUnavailable>;
  getGift(id: GiftId): Effect.Effect<Option.Option<StoredGift>, StorageUnavailable>;
  insertGift(gift: StoredGift): Effect.Effect<void, StorageUnavailable>;
  updateGift(id: GiftId, changes: GiftChanges, now: number): Effect.Effect<void, StorageUnavailable>;
  deleteGift(id: GiftId): Effect.Effect<void, StorageUnavailable>;
}>()("christmas/Store") {
  /** Over the D1 binding that `database` reads, which is only readable while a request runs. */
  static readonly layerD1 = (database: Effect.Effect<D1Database>) => Layer.succeed(Store, makeD1Store(database));

  /** Held in memory, for tests of the handlers. */
  static readonly layerMemory = Layer.sync(Store, () => makeMemoryStore());
}

const toPerson = (row: PersonRow): Person => ({
  id: PersonId.make(row.id),
  name: row.name,
  birthday: row.birthday === null ? null : Birthday.make(row.birthday),
  christmasBudgetCents: row.christmasBudgetCents,
  birthdayBudgetCents: row.birthdayBudgetCents,
  note: row.note,
  createdAt: row.createdAt,
});

const toGift = (row: GiftRow): StoredGift => ({
  id: GiftId.make(row.id),
  personId: PersonId.make(row.personId),
  occasion: { kind: row.occasionKind, year: row.occasionYear },
  title: row.title,
  url: row.url,
  siteName: row.siteName,
  imageKey: row.imageKey,
  priceCents: row.priceCents,
  currency: row.currency,
  status: row.status,
  notes: row.notes,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const giftRow = ({ occasion, ...gift }: StoredGift): GiftRow => ({ ...gift, occasionKind: occasion.kind, occasionYear: occasion.year });

const giftColumns = ({ occasion, ...changes }: GiftChanges): Partial<GiftRow> => ({
  ...changes,
  ...(occasion === undefined ? {} : { occasionKind: occasion.kind, occasionYear: occasion.year }),
});

const makeD1Store = (database: Effect.Effect<D1Database>): Store["Service"] => {
  type Db = ReturnType<typeof drizzle>;
  // Every operation is one span, named after it, that logs the cause and fails with the operation alone.
  const query = <A>(operation: string, run: (db: Db) => Promise<A>) =>
    Effect.flatMap(database, (binding) => Effect.tryPromise({ try: () => run(drizzle(binding)), catch: (cause) => cause })).pipe(
      Effect.tapError((cause) => Effect.logError(`Store.${operation} failed`, cause)),
      Effect.mapError(() => new StorageUnavailable({ operation })),
      Effect.withSpan(`Store.${operation}`),
    );

  return Store.of({
    listPeople: query("listPeople", (db) => db.select().from(people).orderBy(asc(people.createdAt)).all()).pipe(
      Effect.map((rows) => rows.map(toPerson)),
    ),
    getPerson: (id) =>
      query("getPerson", (db) => db.select().from(people).where(eq(people.id, id)).get()).pipe(
        Effect.map((row) => Option.map(Option.fromNullishOr(row), toPerson)),
      ),
    insertPerson: (person) => query("insertPerson", (db) => db.insert(people).values(person).run()).pipe(Effect.asVoid),
    updatePerson: (person) =>
      query("updatePerson", (db) =>
        db.update(people)
          .set({
            name: person.name,
            birthday: person.birthday,
            christmasBudgetCents: person.christmasBudgetCents,
            birthdayBudgetCents: person.birthdayBudgetCents,
            note: person.note,
          })
          .where(eq(people.id, person.id))
          .run()).pipe(
        Effect.asVoid,
      ),
    deletePerson: (id) =>
      query("deletePerson", async (db) => {
        const keys = await db.select({ imageKey: gifts.imageKey }).from(gifts).where(eq(gifts.personId, id)).all();
        // D1 doesn't enforce foreign keys unless asked, so the gifts go explicitly, in the same batch.
        await db.batch([db.delete(gifts).where(eq(gifts.personId, id)), db.delete(people).where(eq(people.id, id))]);
        return keys.flatMap(({ imageKey }) => (imageKey === null ? [] : [imageKey]));
      }),
    listGifts: query("listGifts", (db) => db.select().from(gifts).orderBy(asc(gifts.createdAt)).all()).pipe(
      Effect.map((rows) => rows.map(toGift)),
    ),
    getGift: (id) =>
      query("getGift", (db) => db.select().from(gifts).where(eq(gifts.id, id)).get()).pipe(
        Effect.map((row) => Option.map(Option.fromNullishOr(row), toGift)),
      ),
    insertGift: (gift) => query("insertGift", (db) => db.insert(gifts).values(giftRow(gift)).run()).pipe(Effect.asVoid),
    updateGift: (id, changes, now) =>
      query("updateGift", (db) => db.update(gifts).set({ ...giftColumns(changes), updatedAt: now }).where(eq(gifts.id, id)).run()).pipe(Effect.asVoid),
    deleteGift: (id) => query("deleteGift", (db) => db.delete(gifts).where(eq(gifts.id, id)).run()).pipe(Effect.asVoid),
  });
};

const makeMemoryStore = (): Store["Service"] => {
  const peopleById = new Map<PersonId, Person>();
  const giftsById = new Map<GiftId, StoredGift>();
  const byCreation = <A extends { readonly createdAt: number }>(rows: Iterable<A>) =>
    [...rows].sort((a, b) => a.createdAt - b.createdAt);

  return Store.of({
    listPeople: Effect.sync(() => byCreation(peopleById.values())),
    getPerson: (id) => Effect.sync(() => Option.fromNullishOr(peopleById.get(id))),
    insertPerson: (person) => Effect.sync(() => void peopleById.set(person.id, person)),
    updatePerson: (person) => Effect.sync(() => void peopleById.set(person.id, person)),
    deletePerson: (id) =>
      Effect.sync(() => {
        const keys: Array<string> = [];
        for (const gift of giftsById.values()) {
          if (gift.personId !== id) continue;
          if (gift.imageKey !== null) keys.push(gift.imageKey);
          giftsById.delete(gift.id);
        }
        peopleById.delete(id);
        return keys;
      }),
    listGifts: Effect.sync(() => byCreation(giftsById.values())),
    getGift: (id) => Effect.sync(() => Option.fromNullishOr(giftsById.get(id))),
    insertGift: (gift) => Effect.sync(() => void giftsById.set(gift.id, gift)),
    updateGift: (id, changes, now) =>
      Effect.sync(() => {
        const gift = giftsById.get(id);
        if (gift !== undefined) giftsById.set(id, { ...gift, ...changes, updatedAt: now });
      }),
    deleteGift: (id) => Effect.sync(() => void giftsById.delete(id)),
  });
};
