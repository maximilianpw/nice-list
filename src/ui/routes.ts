import { GiftStatus } from "#domain/Gift";
import { PersonId } from "#domain/Person";
import * as Route from "@effect/ui/Route";
import * as Schema from "effect/Schema";

// The Worker renders these pages behind Access, beside the JSON API under `/api/v1/` and stored pictures under
// `/images/`. The folders under `pages/` follow these paths.
export const AppRoute = Route.union({
  // Everyone's lists, optionally showing only the gifts at one status: "?status=pickup" is what to collect.
  Overview: Route.make("/", { search: { status: Schema.optional(GiftStatus) } }),
  // One person's list, optionally showing only the gifts at one status.
  Person: Route.make("/people/:personId", { params: { personId: PersonId }, search: { status: Schema.optional(GiftStatus) } }),
  NotFound: Route.make("/*"),
});
export type AppRoute = typeof AppRoute.Type;

export const OverviewRoute = AppRoute.subset(["Overview"]);
export type OverviewRoute = typeof OverviewRoute.Type;

export const PersonRoute = AppRoute.subset(["Person"]);
export type PersonRoute = typeof PersonRoute.Type;
