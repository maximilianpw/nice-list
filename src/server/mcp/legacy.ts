import * as Effect from "effect/Effect";

// Clients that speak only the session-based MCP revisions (2025-11-25 and earlier), such as Executor's apps client
// (UsefulSoftwareCo/executor#2187), open with `initialize` and send no request metadata. The endpoint serves only the
// stateless revision, as a Worker can't keep their sessions. Those revisions let a server issue no session id, so
// this answers `initialize` from `server/discover` and passes every later request on in the stateless form. Remove
// it once the clients that need it speak 2026-07-28.

const MODERN_VERSION = "2026-07-28";

/** The session-based revisions served this way, newest first. Their requests and results are the same as modern ones. */
const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

const PROTOCOL_VERSION_KEY = "io.modelcontextprotocol/protocolVersion";
const CLIENT_CAPABILITIES_KEY = "io.modelcontextprotocol/clientCapabilities";
const SERVER_INFO_KEY = "io.modelcontextprotocol/serverInfo";

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A modern request on the same address: the method and name in their headers, the version in the metadata. */
const modernRequest = (original: Request, method: string, params: Json, id: unknown): Request => {
  const headers = new Headers(original.headers);
  headers.set("MCP-Protocol-Version", MODERN_VERSION);
  headers.set("Mcp-Method", method);
  headers.delete("Mcp-Session-Id");
  const name = method === "resources/read" ? params.uri : method === "tools/call" || method === "prompts/get" ? params.name : undefined;
  if (typeof name === "string") headers.set("Mcp-Name", name);
  const meta = { ...(isRecord(params._meta) ? params._meta : {}), [PROTOCOL_VERSION_KEY]: MODERN_VERSION, [CLIENT_CAPABILITIES_KEY]: {} };
  return new Request(original.url, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params: { ...params, _meta: meta } }),
  });
};

/** The result's own fields, without the stateless revision's caching and completion fields. */
const legacyResult = ({ resultType: _resultType, ttlMs: _ttlMs, cacheScope: _cacheScope, ...result }: Json): Json => result;

const readJson = (response: Response) => Effect.promise(() => response.json().catch(() => undefined));

/**
 * Serves one MCP request through `serve`, the stateless endpoint. Modern requests pass straight through; requests
 * from a session-based client are answered or translated.
 */
export const serveMcp = (request: Request, serve: (request: Request) => Effect.Effect<Response>): Effect.Effect<Response> =>
  Effect.gen(function* () {
    // Every modern request names its revision in this header; session-based clients omit it on `initialize` and send
    // their own revision afterwards.
    if (request.method !== "POST" || request.headers.get("MCP-Protocol-Version") === MODERN_VERSION) return yield* serve(request);
    const message: unknown = yield* Effect.promise(() => request.clone().json().catch(() => undefined));
    if (!isRecord(message) || typeof message.method !== "string") return yield* serve(request);
    const { id, method } = message;
    const params = isRecord(message.params) ? message.params : {};

    // Notifications such as `notifications/initialized` need no answer, and there's no session for them to change.
    if (id === undefined) return new Response(null, { status: 202 });
    if (method === "ping") return json({ jsonrpc: "2.0", id, result: {} });

    if (method === "initialize") {
      const discovered = yield* serve(modernRequest(request, "server/discover", {}, id));
      const reply = yield* readJson(discovered);
      if (!isRecord(reply) || !isRecord(reply.result)) return json(reply ?? { jsonrpc: "2.0", id, error: { code: -32603, message: "Discovery failed" } }, discovered.status);
      const { capabilities, instructions, _meta } = reply.result;
      const requested = params.protocolVersion;
      return json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: typeof requested === "string" && LEGACY_VERSIONS.includes(requested) ? requested : LEGACY_VERSIONS[0],
          capabilities,
          serverInfo: isRecord(_meta) ? _meta[SERVER_INFO_KEY] : undefined,
          ...(typeof instructions === "string" ? { instructions } : {}),
        },
      });
    }

    const response = yield* serve(modernRequest(request, method, params, id));
    const reply = yield* readJson(response);
    if (!isRecord(reply) || !isRecord(reply.result)) return reply === undefined ? response : json(reply, response.status);
    return json({ ...reply, result: legacyResult(reply.result) }, response.status);
  });
