import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";
import type { StoredImage } from "../images/ImageStore.ts";
import { readPageTags } from "./page-tags.ts";
import { productDetails, type ProductDetails } from "./product-page.ts";

/** A product page or picture couldn't be read. Previews are best effort, so callers fall back to what they have. */
export class PageUnreadable extends Schema.TaggedError<PageUnreadable>()("PageUnreadable", {
  address: Schema.String,
  reason: Schema.String,
}) {}

const pageLimit = 2 * 1024 * 1024;
const imageLimit = 5 * 1024 * 1024;
const imageTypes = /^image\/(avif|gif|jpeg|png|webp)$/;

const privateIpv4 = /^(0|10|127)\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^192\.168\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;

/**
 * `text` as an address the Worker may fetch: http or https on the default port, with no credentials, and not a
 * local or private host. The Worker can't reach private networks anyway; this keeps it from even trying.
 */
export const fetchableAddress = (text: string): URL | null => {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username !== "" || url.password !== "" || url.port !== "") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return null;
  if (host.startsWith("[") || privateIpv4.test(host) || !host.includes(".")) return null;
  return url;
};

// Many shops answer bots with a block page, so the request looks like the browser that pasted the link.
const browserHeaders = {
  accept: "text/html,application/xhtml+xml,image/avif,image/webp,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9,fr;q=0.8",
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
};

/** Reads product pages and their pictures from the shops. */
export class LinkPreview extends Context.Service<LinkPreview, {
  read(address: string): Effect.Effect<ProductDetails, PageUnreadable>;
  download(address: string): Effect.Effect<StoredImage, PageUnreadable>;
}>()("christmas/LinkPreview") {
  /** Over the platform's `HttpClient`. */
  static readonly layer = Layer.effect(
    LinkPreview,
    Effect.gen(function* () {
      const client = (yield* HttpClient.HttpClient).pipe(
        HttpClient.mapRequest(HttpClientRequest.setHeaders(browserHeaders)),
        HttpClient.filterStatusOk,
      );

      const fetch = Effect.fnUntraced(function* (address: string, limit: number) {
        const url = fetchableAddress(address);
        if (url === null) return yield* new PageUnreadable({ address, reason: "not a public web address" });
        const response = yield* client.get(url).pipe(
          Effect.timeout("8 seconds"),
          Effect.mapError((cause) => new PageUnreadable({ address, reason: cause._tag })),
        );
        const bytes = yield* readBounded(response, limit).pipe(
          Effect.mapError((cause) => new PageUnreadable({ address, reason: cause._tag })),
        );
        return { response, bytes, url: new URL(response.request.url) };
      });

      const read = Effect.fn("LinkPreview.read")(function* (address: string) {
        yield* Effect.annotateCurrentSpan({ address });
        const { bytes, url } = yield* fetch(address, pageLimit);
        return productDetails(readPageTags(new TextDecoder().decode(bytes)), url);
      });

      const download = Effect.fn("LinkPreview.download")(function* (address: string) {
        yield* Effect.annotateCurrentSpan({ address });
        const { bytes, response } = yield* fetch(address, imageLimit);
        const contentType = (response.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
        if (!imageTypes.test(contentType)) return yield* new PageUnreadable({ address, reason: `not a picture: ${contentType}` });
        return { bytes, contentType };
      });

      return LinkPreview.of({ read, download });
    }),
  );
}

class TooLarge extends Schema.TaggedError<TooLarge>()("TooLarge", {}) {}

/** The response's body, failing once it grows past `limit` bytes rather than holding all of it. */
const readBounded = (response: HttpClientResponse.HttpClientResponse, limit: number) =>
  response.stream.pipe(
    Stream.runFoldEffect(
      () => ({ size: 0, chunks: [] as Array<Uint8Array> }),
      (acc, chunk) => {
        const size = acc.size + chunk.byteLength;
        if (size > limit) return Effect.fail(new TooLarge());
        acc.chunks.push(chunk);
        return Effect.succeed({ size, chunks: acc.chunks });
      },
    ),
    Effect.map(({ size, chunks }) => {
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return bytes;
    }),
  );
