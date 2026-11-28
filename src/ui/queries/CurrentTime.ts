import * as Query from "@effect/ui/Query";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/**
 * The time the countdown counts from, refreshed every hour. A query rather than a Model field, so the server's
 * reading ships with the page and the browser hydrates the same count.
 */
export class CurrentTime extends Query.Service<CurrentTime>()("christmas/CurrentTime", {
  args: {},
  success: Schema.Number,
  error: Schema.Never,
  staleTime: "1 hour",
  refetchInterval: () => "1 hour",
}) {
  static readonly layer = this.toLayer(Effect.succeed(() => Clock.currentTimeMillis));
}
