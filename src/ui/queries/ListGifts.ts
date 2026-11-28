import { Gift } from "#domain/Gift";
import { ListsTag, ListsUnavailable } from "#domain/Lists";
import * as Query from "@effect/ui/Query";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { ListsClient } from "../lists/services/ListsClient.ts";

/** Every gift on every list, oldest first. */
export class ListGifts extends Query.Service<ListGifts>()("christmas/ListGifts", {
  args: {},
  success: Schema.Array(Gift),
  error: ListsUnavailable,
  staleTime: "30 seconds",
  tags: [ListsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(ListsClient, (client) => () => client.gifts.list().pipe(Effect.mapError(() => new ListsUnavailable()))),
  );
}
