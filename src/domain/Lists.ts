import * as Query from "@effect/ui/Query";
import * as Schema from "effect/Schema";

/** Invalidated by every change, as each page shows people and gifts together. */
export const ListsTag = Query.Tag("lists");

/** The lists couldn't be read from the Worker. Pages show what loaded last, if anything did. */
export class ListsUnavailable extends Schema.TaggedError<ListsUnavailable>()("ListsUnavailable", {}) {}
