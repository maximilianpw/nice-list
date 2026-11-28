import { daysUntilChristmas } from "#domain/Summary";
import * as Command from "@effect/ui/Command";
import * as Component from "@effect/ui/Component";
import * as Head from "@effect/ui/Head";
import * as Html from "@effect/ui/html/Html";
import * as HtmlHead from "@effect/ui/html/HtmlHead";
import * as Router from "@effect/ui/Router";
import * as UiSchema from "@effect/ui/UiSchema";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { display, muted, textAction } from "#components/styles";
import { CurrentTime } from "#queries/CurrentTime";
import { OverviewPage } from "./pages/OverviewPage.ts";
import { PersonPage } from "./pages/people/PersonPage.ts";
import { AppRoute } from "./routes.ts";

export const AppMessage = UiSchema.TaggedEnum({ ChangedRoute: { route: AppRoute }, ClickedBackHome: {} });
export type AppMessage = typeof AppMessage.Type;

const overview = AppRoute.Overview();

export const AppNoDeps = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: AppMessage,
  queries: { now: { query: CurrentTime, args: () => ({}) } },
}).make({
  init: ($) => ({ route: $.props.route }),
  update: {
    ChangedRoute: ($, { route }) => $.evolve({ route }),
    ClickedBackHome: ($) => $.run(Router.push(AppRoute, overview).pipe(Command.asNoop)),
  },
  subscriptions: ({ model }) => [Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route }))],
  // The template wraps the pages' titles; the root's own title is the fallback, written in full.
  head: () => [Head.titleTemplate((title) => `${title} · Christmas list`), Head.title("Christmas list"), HtmlHead.lang("en")],
  view: (h, { route }) => {
    const days = Option.map(AsyncResult.value(h.queries.now), daysUntilChristmas);
    return h.div.class("min-h-dvh").children(
      h.header.class("mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 md:px-8").children(
        h.a.attr("href", AppRoute.print(overview)).class("text-[15px] font-bold whitespace-nowrap text-ink").children("Christmas list"),
        Option.match(days, {
          onNone: () => null,
          onSome: (days) =>
            h.p.class(`${muted} whitespace-nowrap tabular-nums`).children(
              days === 0 ? "It's Christmas" : days === 1 ? "1 day" : `${days} days`,
              // Phones have room for the number alone.
              days > 0 && h.span.class("hidden sm:inline").children(" to Christmas"),
            ),
        }),
      ),
      h.main.class("mx-auto max-w-6xl px-5 pb-24 md:px-8").children(
        // Each page is keyed by its path, so another person's page starts fresh; a status filter keeps the page.
        AppRoute.match(route, {
          Overview: (route) => OverviewPage(h, { key: AppRoute.printPath(route), props: { route } }),
          Person: (route) => PersonPage(h, { key: AppRoute.printPath(route), props: { route } }),
          NotFound: () =>
            h.section.class("mx-auto mt-[12vh] grid max-w-md justify-items-center gap-3 text-center").children(
              h.h1.class(`${display} text-4xl`).children("Nothing here"),
              h.p.class(muted).children("The address doesn't match a page."),
              h.button.attr("type", "button").class(textAction).on("click", AppMessage.ClickedBackHome()).children("Go to the overview"),
            ),
        }),
      ),
    );
  },
});

/** The app's root, rendered by the Worker and hydrated in the browser. It needs the Router and an `HttpClient`. */
export const App = AppNoDeps.pipe(Component.provide(CurrentTime.layer));
