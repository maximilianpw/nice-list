import { assert, layer } from "@effect/vitest";
import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpTest from "effect/ai/McpTest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { TestClock } from "effect/testing";
import { Gift } from "#domain/Gift";
import { Person } from "#domain/Person";
import { ImageStore } from "../src/server/images/ImageStore.ts";
import { LinkPreview, PageUnreadable } from "../src/server/links/LinkPreview.ts";
import { Lists } from "../src/server/lists/Lists.ts";
import { NiceListMcpToolsNoDeps } from "../src/server/mcp/http.ts";
import { GiftList, Overview } from "../src/server/mcp/tools.ts";
import { Store } from "../src/server/persistence/Store.ts";

// Every shop page is unreadable, so gifts come from what was pasted.
const NoShops = Layer.succeed(LinkPreview, LinkPreview.of({
  read: (address) => Effect.fail(new PageUnreadable({ address, reason: "offline" })),
  download: (address) => Effect.fail(new PageUnreadable({ address, reason: "offline" })),
}));

const Tools = NiceListMcpToolsNoDeps.pipe(
  Layer.provide(Lists.layerNoDeps({ currency: "EUR" })),
  Layer.provide(Layer.mergeAll(Store.layerMemory, ImageStore.layerMemory, NoShops)),
);

const connect = McpTest.makeClient(Tools, { protocols: [McpProtocol.v2026_07_28] });

/** Calls a tool and decodes its structured result as `schema`, failing the test on an error result. */
const call = <S extends Schema.Decoder<unknown>>(client: McpTest.Client, name: string, schema: S, args: Record<string, unknown> = {}) =>
  Effect.gen(function* () {
    const result = yield* client.callTool({ name, arguments: args });
    assert.isFalse(result.isError ?? false, JSON.stringify(result.content));
    return yield* Schema.decodeUnknownEffect(schema)(result.structuredContent);
  });

const Removed = Schema.Struct({ removed: Schema.Boolean });

const christmas = { kind: "christmas", year: 2026 } as const;

layer(Layer.empty)("Nice List MCP", (it) => {
  it.effect("lists every tool, with the deletes marked destructive and the reads read-only", () =>
    Effect.gen(function* () {
      const client = yield* connect;
      const { tools } = yield* client.listTools();
      const byName = new Map(tools.map((tool) => [tool.name, tool]));
      assert.deepStrictEqual([...byName.keys()].sort(), [
        "add_gift", "create_person", "list_gifts", "list_people", "overview", "refresh_gift", "remove_gift", "remove_person",
        "update_gift", "update_person",
      ]);
      for (const name of ["overview", "list_people", "list_gifts"]) assert.isTrue(byName.get(name)?.annotations?.readOnlyHint, name);
      for (const name of ["remove_gift", "remove_person"]) assert.isTrue(byName.get(name)?.annotations?.destructiveHint, name);
      for (const name of ["add_gift", "update_gift", "update_person"]) assert.isFalse(byName.get(name)?.annotations?.destructiveHint, name);
    }).pipe(Effect.scoped));

  it.effect("plans a person's Christmas: adds a gift, moves it to pickup and finds it on the pickup run", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.UTC(2026, 10, 29));
      const client = yield* connect;
      const mum = yield* call(client, "create_person", Person, { name: "Mum", birthday: "12-01", christmasBudgetCents: 12000, birthdayBudgetCents: null, note: "" });
      const gift = yield* call(client, "add_gift", Gift, { personId: mum.id, occasion: christmas, pasted: "Wool scarf, green" });
      assert.strictEqual(gift.title, "Wool scarf, green");
      assert.strictEqual(gift.status, "to-buy");

      yield* call(client, "update_gift", Gift, { giftId: gift.id, status: "pickup", priceCents: 3990 });
      const { gifts } = yield* call(client, "list_gifts", GiftList, { status: "pickup" });
      assert.deepStrictEqual(gifts.map(({ id }) => id), [gift.id]);

      const overview = yield* call(client, "overview", Overview);
      assert.strictEqual(overview.today, "2026-11-29");
      const plan = overview.people.find(({ personId }) => personId === mum.id);
      // Her birthday on 1 December comes before Christmas, so it's listed first.
      assert.deepStrictEqual(plan?.upcoming.map(({ label }) => label), ["Birthday 2026", "Christmas 2026"]);
      assert.strictEqual(plan?.upcoming[0]?.daysUntil, 2);
      assert.strictEqual(plan?.upcoming[1]?.status, "1 to pick up");
      assert.strictEqual(plan?.upcoming[1]?.money, "€39.90 of €120");
    }).pipe(Effect.scoped));

  it.effect("changes only the fields given to update_person", () =>
    Effect.gen(function* () {
      const client = yield* connect;
      const dad = yield* call(client, "create_person", Person, { name: "Dad", birthday: "03-14", christmasBudgetCents: 5000, birthdayBudgetCents: 3000, note: "Likes jazz" });
      const updated = yield* call(client, "update_person", Person, { personId: dad.id, christmasBudgetCents: null });
      assert.strictEqual(updated.christmasBudgetCents, null);
      assert.strictEqual(updated.birthday, "03-14");
      assert.strictEqual(updated.birthdayBudgetCents, 3000);
      assert.strictEqual(updated.note, "Likes jazz");
    }).pipe(Effect.scoped));

  it.effect("answers an unknown person with an error result, and removes people with their gifts", () =>
    Effect.gen(function* () {
      const client = yield* connect;
      const missing = yield* client.callTool({ name: "add_gift", arguments: { personId: "nobody", occasion: christmas, pasted: "Socks" } });
      assert.isTrue(missing.isError);
      assert.include(JSON.stringify(missing.content), "PersonNotFound");

      const sam = yield* call(client, "create_person", Person, { name: "Sam", birthday: null, christmasBudgetCents: null, birthdayBudgetCents: null, note: "" });
      const gift = yield* call(client, "add_gift", Gift, { personId: sam.id, occasion: christmas, pasted: "Puzzle" });
      assert.deepStrictEqual(yield* call(client, "remove_person", Removed, { personId: sam.id }), { removed: true });
      const { gifts } = yield* call(client, "list_gifts", GiftList, { personId: sam.id });
      assert.deepStrictEqual(gifts, []);
      const gone = yield* client.callTool({ name: "remove_gift", arguments: { giftId: gift.id } });
      assert.isTrue(gone.isError);
    }).pipe(Effect.scoped));
});
