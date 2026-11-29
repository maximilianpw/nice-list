import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { serveMcp } from "../src/server/mcp/legacy.ts";

const address = "https://christmas.example.com/mcp";

/** The parts of a JSON-RPC message these tests read. */
type Message = { jsonrpc?: string; id?: number; method?: string; params?: { _meta?: Record<string, unknown> }; result?: Record<string, unknown> };

/** Stands in for the stateless endpoint: records what it receives and answers like it. */
const makeEndpoint = () => {
  const received: Array<{ headers: Headers; body: Message }> = [];
  const serve = (request: Request) =>
    Effect.promise(async () => {
      const body = (await request.json()) as Message;
      received.push({ headers: request.headers, body });
      const result = body.method === "server/discover"
        ? {
          _meta: { "io.modelcontextprotocol/serverInfo": { name: "nice-list", version: "1.0.0" } },
          resultType: "complete", ttlMs: 0, cacheScope: "private", supportedVersions: ["2026-07-28"],
          capabilities: { tools: { listChanged: false } }, instructions: "Call overview first.",
        }
        : { resultType: "complete", content: [{ type: "text", text: "ok" }], isError: false };
      return Response.json({ jsonrpc: "2.0", id: body.id, result });
    });
  return { received, serve };
};

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(address, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

const reply = (response: Response) => Effect.promise(() => response.json() as Promise<Message>);

describe("serveMcp", () => {
  it.effect("answers a session-based initialize from server/discover, in the client's revision, with no session", () =>
    Effect.gen(function* () {
      const { received, serve } = makeEndpoint();
      const response = yield* serveMcp(post({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "c", version: "1" } } }), serve);
      assert.isNull(response.headers.get("Mcp-Session-Id"));
      assert.deepStrictEqual((yield* reply(response)).result, {
        protocolVersion: "2025-06-18",
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "nice-list", version: "1.0.0" },
        instructions: "Call overview first.",
      });
      assert.strictEqual(received[0]?.body.method, "server/discover");
      assert.strictEqual(received[0]?.headers.get("MCP-Protocol-Version"), "2026-07-28");
    }));

  it.effect("offers its newest session-based revision to a client proposing one it doesn't know", () =>
    Effect.gen(function* () {
      const { serve } = makeEndpoint();
      const response = yield* serveMcp(post({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2024-01-01" } }), serve);
      assert.strictEqual((yield* reply(response)).result?.protocolVersion, "2025-11-25");
    }));

  it.effect("accepts notifications without passing them on", () =>
    Effect.gen(function* () {
      const { received, serve } = makeEndpoint();
      const response = yield* serveMcp(post({ jsonrpc: "2.0", method: "notifications/initialized" }, { "MCP-Protocol-Version": "2025-06-18" }), serve);
      assert.strictEqual(response.status, 202);
      assert.lengthOf(received, 0);
    }));

  it.effect("passes later requests on in the stateless form and returns plain results", () =>
    Effect.gen(function* () {
      const { received, serve } = makeEndpoint();
      const response = yield* serveMcp(
        post({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "overview", arguments: {} } }, { "MCP-Protocol-Version": "2025-06-18", "Mcp-Session-Id": "stale" }),
        serve,
      );
      assert.deepStrictEqual(yield* reply(response), { jsonrpc: "2.0", id: 3, result: { content: [{ type: "text", text: "ok" }], isError: false } });
      const [first] = received;
      assert.isDefined(first);
      const { headers, body } = first;
      assert.strictEqual(headers.get("MCP-Protocol-Version"), "2026-07-28");
      assert.strictEqual(headers.get("Mcp-Method"), "tools/call");
      assert.strictEqual(headers.get("Mcp-Name"), "overview");
      assert.isNull(headers.get("Mcp-Session-Id"));
      assert.strictEqual(body.params?._meta?.["io.modelcontextprotocol/protocolVersion"], "2026-07-28");
    }));

  it.effect("passes modern requests through untouched", () =>
    Effect.gen(function* () {
      const { received, serve } = makeEndpoint();
      const body = { jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } } };
      const response = yield* serveMcp(post(body, { "MCP-Protocol-Version": "2026-07-28" }), serve);
      assert.strictEqual((yield* reply(response)).result?.resultType, "complete");
      assert.deepStrictEqual(received[0]?.body, body);
    }));
});
