import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpApiTest from "effect/http-api/HttpApiTest";
import { Birthday } from "#domain/Occasion";
import { ChristmasApi } from "../src/api/ChristmasApi.ts";
import { ImageStore } from "../src/server/images/ImageStore.ts";
import { LinkPreview, PageUnreadable } from "../src/server/links/LinkPreview.ts";
import { imageKeyOf, Lists } from "../src/server/lists/Lists.ts";
import { ListsApiHandlersNoDeps } from "../src/server/lists/http.ts";
import { Store } from "../src/server/persistence/Store.ts";

// The shops, as one product page with a picture; any other address can't be read.
const Shops = Layer.succeed(LinkPreview, LinkPreview.of({
  read: (address) =>
    address.startsWith("https://shop.example.com/")
      ? Effect.succeed({ title: "Wool scarf", imageUrl: "https://shop.example.com/scarf.jpg", priceCents: 3990, currency: "EUR", siteName: "Shop" })
      : Effect.fail(new PageUnreadable({ address, reason: "blocked" })),
  download: (address) =>
    address.endsWith(".jpg")
      ? Effect.succeed({ bytes: new Uint8Array([1, 2, 3]), contentType: "image/jpeg" })
      : Effect.fail(new PageUnreadable({ address, reason: "not a picture" })),
}));

const Handlers = ListsApiHandlersNoDeps.pipe(
  Layer.provide(Lists.layerNoDeps({ currency: "EUR" })),
  Layer.provideMerge(Layer.mergeAll(Store.layerMemory, ImageStore.layerMemory, Shops)),
);

const makeClient = HttpApiTest.groups(ChristmasApi, ["people", "gifts"]);

const christmas = { kind: "christmas", year: 2026 } as const;

layer(Layer.mergeAll(Handlers, HttpServer.layerServices))("ChristmasApi", (it) => {
  it.effect("adds a gift from a pasted product link, with a stored picture", () =>
    Effect.gen(function* () {
      const client = yield* makeClient;
      const images = yield* ImageStore;
      const person = yield* client.people.create({ payload: { name: "Mum", birthday: null, christmasBudgetCents: 10000, birthdayBudgetCents: null, note: "" } });
      const gift = yield* client.gifts.add({ payload: { personId: person.id, occasion: christmas, pasted: "Look! https://shop.example.com/scarf" } });
      assert.strictEqual(gift.title, "Wool scarf");
      assert.strictEqual(gift.priceCents, 3990);
      assert.strictEqual(gift.status, "to-buy");
      assert.strictEqual(gift.notes, "Look!");
      const key = imageKeyOf(gift.imageUrl ?? "");
      assert.isNotNull(key);
      const stored = yield* images.get(key!);
      assert.strictEqual(stored._tag, "Some");

      const people = yield* client.people.list();
      assert.strictEqual(people.currency, "EUR");
      assert.isTrue(people.people.some(({ id }) => id === person.id));
    }));

  it.effect("keeps a gift whose page can't be read, titled from what was pasted", () =>
    Effect.gen(function* () {
      const client = yield* makeClient;
      const person = yield* client.people.create({ payload: { name: "Dad", birthday: null, christmasBudgetCents: null, birthdayBudgetCents: null, note: "" } });
      const linked = yield* client.gifts.add({ payload: { personId: person.id, occasion: christmas, pasted: "https://blocked.example.org/item" } });
      assert.strictEqual(linked.title, "blocked.example.org");
      assert.isNull(linked.imageUrl);
      const plain = yield* client.gifts.add({ payload: { personId: person.id, occasion: christmas, pasted: "Socks, size 43" } });
      assert.strictEqual(plain.title, "Socks, size 43");
      assert.isNull(plain.url);
    }));

  it.effect("moves a gift along and removes its person with their gifts and pictures", () =>
    Effect.gen(function* () {
      const client = yield* makeClient;
      const images = yield* ImageStore;
      const person = yield* client.people.create({ payload: { name: "Sam", birthday: null, christmasBudgetCents: 5000, birthdayBudgetCents: null, note: "" } });
      const gift = yield* client.gifts.add({ payload: { personId: person.id, occasion: christmas, pasted: "https://shop.example.com/a" } });
      const wrapped = yield* client.gifts.update({ params: { giftId: gift.id }, payload: { status: "wrapped" } });
      assert.strictEqual(wrapped.status, "wrapped");

      yield* client.people.remove({ params: { personId: person.id } });
      const gifts = yield* client.gifts.list();
      assert.isFalse(gifts.some(({ id }) => id === gift.id));
      const picture = yield* images.get(imageKeyOf(gift.imageUrl!)!);
      assert.strictEqual(picture._tag, "None");
    }));

  it.effect("keeps a person's birthday and moves a gift from Christmas to it", () =>
    Effect.gen(function* () {
      const client = yield* makeClient;
      const person = yield* client.people.create({
        payload: { name: "Alice", birthday: Birthday.make("02-29"), christmasBudgetCents: 12000, birthdayBudgetCents: 4000, note: "" },
      });
      assert.strictEqual(person.birthday, "02-29");
      assert.strictEqual(person.birthdayBudgetCents, 4000);
      const gift = yield* client.gifts.add({ payload: { personId: person.id, occasion: christmas, pasted: "Puzzle" } });
      assert.deepStrictEqual(gift.occasion, christmas);
      const birthday = { kind: "birthday", year: 2027 } as const;
      const moved = yield* client.gifts.update({ params: { giftId: gift.id }, payload: { occasion: birthday } });
      assert.deepStrictEqual(moved.occasion, birthday);
      const listed = (yield* client.gifts.list()).find(({ id }) => id === gift.id);
      assert.deepStrictEqual(listed?.occasion, birthday);
    }));

  it.effect("answers a missing person or gift with its not-found error", () =>
    Effect.gen(function* () {
      const client = yield* makeClient;
      const person = yield* client.gifts.add({ payload: { personId: "nobody" as never, occasion: christmas, pasted: "x" } }).pipe(Effect.flip);
      assert.strictEqual(person._tag, "PersonNotFound");
      const gift = yield* client.gifts.remove({ params: { giftId: "nothing" as never } }).pipe(Effect.flip);
      assert.strictEqual(gift._tag, "GiftNotFound");
    }));
});
