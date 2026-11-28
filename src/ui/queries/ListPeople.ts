import { ListsTag, ListsUnavailable } from "#domain/Lists";
import { PeopleList } from "#domain/Person";
import * as Query from "@effect/ui/Query";
import * as Effect from "effect/Effect";
import { ListsClient } from "../lists/services/ListsClient.ts";

/** Everyone on the list, in the order they were added, with the currency of their budgets. */
export class ListPeople extends Query.Service<ListPeople>()("christmas/ListPeople", {
  args: {},
  success: PeopleList,
  error: ListsUnavailable,
  staleTime: "30 seconds",
  tags: [ListsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(ListsClient, (client) => () => client.people.list().pipe(Effect.mapError(() => new ListsUnavailable()))),
  );
}
