import * as Context from "effect/Context";
import * as Layer from "effect/Layer";
import * as HttpApiClient from "effect/http-api/HttpApiClient";
import { ChristmasApi } from "../../../api/ChristmasApi.ts";

/**
 * The Worker's JSON API, typed by its contract. Queries and Commands capture it; components never name it. It
 * requires an `HttpClient`, which the entry module provides: `fetch` in the browser, the Worker's own handler on
 * the server.
 */
export class ListsClient extends Context.Service<ListsClient, HttpApiClient.ForApi<typeof ChristmasApi>>()("christmas/ListsClient") {
  static readonly layerHttp = Layer.effect(ListsClient, HttpApiClient.make(ChristmasApi));
}

/** What to tell the user when a change failed, by the error the API answered. */
export const failureText = (error: { readonly _tag: string }): string => {
  switch (error._tag) {
    case "PersonNotFound":
      return "That person isn't on the list any more.";
    case "GiftNotFound":
      return "That gift was already removed.";
    case "StorageUnavailable":
      return "The change couldn't be saved. Try again in a moment.";
    default:
      return "The server couldn't be reached. Check your connection and try again.";
  }
};
