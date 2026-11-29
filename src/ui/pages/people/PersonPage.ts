import { giftStatuses, giftStatusLabel, type Gift, type GiftStatus } from "#domain/Gift";
import { ListsTag } from "#domain/Lists";
import {
  byRecency,
  daysUntil,
  formatCountdown,
  formatDay,
  isPast,
  occasionDay,
  occasionLabel,
  sameOccasion,
  upcomingOccasions,
  type Occasion,
} from "#domain/Occasion";
import { budgetFor, PersonId, type Person } from "#domain/Person";
import { budgetUse, giftsFor, giftsForOccasion, leftovers, moneyLine, statusCounts, statusLine, tally } from "#domain/Summary";
import { Dialog } from "@effect/ui-kit";
import * as Command from "@effect/ui/Command";
import * as Component from "@effect/ui/Component";
import * as Head from "@effect/ui/Head";
import * as Html from "@effect/ui/html/Html";
import * as Router from "@effect/ui/Router";
import * as UiSchema from "@effect/ui/UiSchema";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import { button, dangerButton, dialogBackdrop, dialogPopup, dialogViewport, display, errorText, muted, quietAction, textAction } from "#components/styles";
import { CurrentTime } from "#queries/CurrentTime";
import { ListGifts } from "#queries/ListGifts";
import { ListPeople } from "#queries/ListPeople";
import { AddGiftForm } from "../../lists/components/AddGiftForm.ts";
import { GiftTile } from "../../lists/components/GiftTile.ts";
import { PersonForm } from "../../lists/components/PersonForm.ts";
import { failureText, ListsClient } from "../../lists/services/ListsClient.ts";
import { AppRoute, PersonRoute } from "../../routes.ts";

export const PersonPageMessage = UiSchema.TaggedEnum({
  ToggledRevealAll: {},
  ClickedEditPerson: {},
  ClosedPersonForm: {},
  ClickedDeletePerson: {},
  RequestedCloseDelete: {},
  ClickedConfirmDelete: {},
  SucceededRemovePerson: {},
  FailedRemovePerson: { reason: Schema.String },
});
export type PersonPageMessage = typeof PersonPageMessage.Type;

/** Removes the person with every gift on their list. */
export class RemovePerson extends Command.Service<RemovePerson>()("christmas/RemovePerson", {
  args: { personId: PersonId },
  success: PersonPageMessage,
  mode: "queue",
  invalidates: () => [ListsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(ListsClient, (client) => ({ personId }) =>
      client.people.remove({ params: { personId } }).pipe(
        Effect.match({
          onSuccess: () => PersonPageMessage.SucceededRemovePerson(),
          onFailure: (error) => PersonPageMessage.FailedRemovePerson({ reason: failureText(error) }),
        }),
      )),
  );
}

const overview = AppRoute.print(AppRoute.Overview());

/** The list's name in a sentence: "Alice's Christmas 2026", "Alice's birthday 2027". */
const listName = (person: Person, { kind, year }: Occasion) => `${person.name}'s ${kind === "christmas" ? "Christmas" : "birthday"} ${year}`;

const giftCount = (count: number) => (count === 1 ? "1 gift" : `${count} gifts`);

/** Every occasion the person's page offers: the upcoming ones, then those over that have gifts, newest first. */
const occasionsOf = (upcoming: ReadonlyArray<Occasion>, gifts: ReadonlyArray<Gift>, viewed: Occasion): ReadonlyArray<Occasion> => {
  const others: Array<Occasion> = [];
  for (const occasion of [viewed, ...gifts.map((gift) => gift.occasion)]) {
    if (![...upcoming, ...others].some((known) => sameOccasion(known, occasion))) others.push(occasion);
  }
  return [...upcoming, ...others.toSorted(byRecency)];
};

export const PersonPageNoDeps = Html.component({
  name: "PersonPage",
  props: Schema.Struct({ route: PersonRoute }),
  model: Schema.Struct({
    // Pictures stay blurred until asked for, on every visit.
    revealAll: Schema.Boolean,
    editing: Schema.Boolean,
    confirmingDelete: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: PersonPageMessage,
  queries: {
    people: { query: ListPeople, args: () => ({}) },
    gifts: { query: ListGifts, args: () => ({}) },
    now: { query: CurrentTime, args: () => ({}) },
  },
}).make({
  init: () => ({ revealAll: false, editing: false, confirmingDelete: false, error: null }),
  update: {
    ToggledRevealAll: ($) => $.evolve({ revealAll: (revealAll) => !revealAll }),
    ClickedEditPerson: ($) => $.evolve({ editing: true, confirmingDelete: false }),
    ClosedPersonForm: ($) => $.evolve({ editing: false }),
    ClickedDeletePerson: ($) => $.evolve({ confirmingDelete: true, editing: false }),
    RequestedCloseDelete: ($) => $.evolve({ confirmingDelete: false }),
    ClickedConfirmDelete: ($) => $.evolve({ error: null }).run(RemovePerson.make({ personId: $.props.route.params.personId })),
    SucceededRemovePerson: ($) => $.run(Router.replace(AppRoute, AppRoute.Overview()).pipe(Command.asNoop)),
    FailedRemovePerson: ($, { reason }) => $.evolve({ error: reason }),
  },
  head: ({ props, queries }) => {
    const person = Option.flatMap(AsyncResult.value(queries.people), ({ people }) =>
      Option.fromNullishOr(people.find(({ id }) => id === props.route.params.personId)));
    return [Head.title(Option.match(person, { onNone: () => "Person", onSome: ({ name }) => name }))];
  },
  view: (h, model) => {
    const { params, search } = h.props.route;
    const lists = AsyncResult.value(h.queries.people);
    const person = Option.flatMap(lists, ({ people }) => Option.fromNullishOr(people.find(({ id }) => id === params.personId)));
    const allGifts = Option.getOrElse(AsyncResult.value(h.queries.gifts), (): ReadonlyArray<Gift> => []);
    const now = AsyncResult.value(h.queries.now);

    if (Option.isNone(lists)) {
      return AsyncResult.isFailure(h.queries.people)
        ? h.p.attr("role", "alert").class(`${muted} pt-6`).children("The list couldn't be loaded. Reload the page to try again.")
        : h.p.attr("role", "status").class(`${muted} pt-6`).children("Loading the list…");
    }
    if (Option.isNone(person)) {
      return h.section.class("mx-auto mt-[12vh] grid max-w-md justify-items-center gap-3 text-center").children(
        h.h1.class(`${display} text-4xl`).children("Nobody here"),
        h.p.class(muted).children("This person isn't on the list any more."),
        h.a.attr("href", overview).class(textAction).children("Back to everyone"),
      );
    }

    if (Option.isNone(now)) return h.p.attr("role", "status").class(`${muted} pt-6`).children("Loading the list…");

    const { currency } = lists.value;
    const them = person.value;
    const today = now.value;
    const personGifts = giftsFor(allGifts, them.id);
    const upcoming = upcomingOccasions(them.birthday, today);
    const occasion = search.occasion ?? upcoming[0];
    const over = isPast(occasion, them.birthday, today);
    const gifts = giftsForOccasion(personGifts, occasion);
    const summary = tally(gifts);
    const budgetCents = budgetFor(them, occasion.kind);
    const budget = budgetUse(budgetCents, summary.planned, currency);
    const money = moneyLine(summary, budgetCents, currency);
    const shown = search.status === undefined ? gifts : gifts.filter(({ status }) => status === search.status);
    const counts = statusCounts(gifts);
    // Ideas left from occasions that are over wait on the upcoming ones, until they're moved or removed.
    const waiting = over ? [] : leftovers(personGifts, them.birthday, today);
    const movesFor = (gift: Gift) => upcoming.filter((next) => !sameOccasion(next, gift.occasion));

    const filterLink = (status: GiftStatus | undefined, text: string, count: number) =>
      h.a
        .attrs({
          href: AppRoute.print(AppRoute.Person({ params, search: { ...(search.occasion === undefined ? {} : { occasion }), ...(status === undefined ? {} : { status }) } })),
          "aria-current": search.status === status ? "page" : "false",
        })
        .class("shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium text-muted hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-page")
        .children(text, h.span.class("ml-1.5 tabular-nums opacity-60").children(String(count)));

    const occasionTab = (tab: Occasion) => {
      const day = occasionDay(tab, them.birthday);
      const soon = day !== null && !isPast(tab, them.birthday, today);
      return h.a
        .attrs({
          href: AppRoute.print(AppRoute.Person({ params, search: { occasion: tab } })),
          "aria-current": sameOccasion(tab, occasion) ? "page" : "false",
        })
        .class("grid shrink-0 gap-0.5 rounded-2xl border border-line px-4 py-2.5 text-sm hover:border-faint aria-[current=page]:border-ink")
        .children(
          h.span.class("font-semibold text-ink").children(occasionLabel(tab)),
          h.span.class("text-xs text-muted tabular-nums").children(
            soon ? `${formatDay(day)}, ${formatCountdown(daysUntil(day, today))}` : giftCount(giftsForOccasion(personGifts, tab).length),
          ),
        );
    };

    const tile = (gift: Gift) =>
      h.li.key(gift.id).children(GiftTile(h, { key: gift.id, props: { gift, revealAll: model.revealAll, moves: movesFor(gift) } }));
    const tileGrid = "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4";

    const removing = h.isRunning(RemovePerson);
    const confirmDelete = Dialog(h, {
      props: { open: model.confirmingDelete },
      onEmit: { RequestedOpen: () => undefined, Settled: () => undefined, RequestedClose: () => PersonPageMessage.RequestedCloseDelete() },
      view: (parts) => h.div.class("contents").children(
        parts.portal(h.dialog)?.children(
          parts.backdrop(h.div.class(dialogBackdrop)),
          parts.viewport(h.div.class(dialogViewport)).children(
            parts.popup(h.div.class(dialogPopup)).children(
              parts.title(h.h2.class(`${display} text-2xl`)).children(`Delete ${them.name}?`),
              parts.description(h.p.class(muted)).children(
                personGifts.length === 0
                  ? "They come off the plan. This can't be undone."
                  : `They come off the plan with ${personGifts.length === 1 ? "their gift" : `all ${personGifts.length} of their gifts`}, from every occasion. This can't be undone.`,
              ),
              model.error !== null && h.p.attr("role", "alert").class(errorText).children(model.error),
              h.div.class("flex justify-end gap-2 pt-1").children(
                parts.close(h.button.class(button)).disabled(removing).children("Keep"),
                h.button.attr("type", "button").class(dangerButton).disabled(removing).on("click", PersonPageMessage.ClickedConfirmDelete())
                  .children(removing ? "Deleting…" : "Delete"),
              ),
            ),
          ),
        ),
      ),
    });

    return h.div.class("grid grid-cols-[minmax(0,1fr)] gap-10 pt-2").children(
      h.header.class("grid max-w-2xl gap-4").children(
        h.a.attr("href", overview).class(`${quietAction} justify-self-start`).children("← Everyone"),
        h.div.class("grid gap-2").children(
          h.h1.class(`${display} text-3xl sm:text-4xl`).children(them.name),
          them.note !== "" && h.p.class("text-[15px] whitespace-pre-line text-muted").children(them.note),
        ),
        !model.editing && h.div.class("flex gap-5").children(
          h.button.attr("type", "button").class(textAction).on("click", PersonPageMessage.ClickedEditPerson()).children(
            them.birthday === null ? "Edit details or add their birthday" : "Edit details",
          ),
          h.button.attr("type", "button").class(`${quietAction} hover:text-over`).on("click", PersonPageMessage.ClickedDeletePerson()).children("Delete"),
        ),
        model.editing && h.div.class("rounded-3xl border border-line p-5 sm:p-6").children(
          PersonForm(h, {
            key: `edit-${them.id}`,
            props: { person: them, currency },
            onEmit: { Saved: () => PersonPageMessage.ClosedPersonForm(), Cancelled: () => PersonPageMessage.ClosedPersonForm() },
          }),
        ),
        !model.confirmingDelete && model.error !== null && h.p.attr("role", "alert").class(errorText).children(model.error),
        confirmDelete,
      ),
      h.nav.attr("aria-label", "Occasions").class("-mx-1 flex max-w-full min-w-0 gap-2 overflow-x-auto px-1 pb-1").children(
        occasionsOf(upcoming, personGifts, occasion).map(occasionTab),
      ),
      h.div.class("grid max-w-2xl gap-4").children(
        h.div.class("grid gap-1").children(
          h.h2.class("text-lg font-bold text-ink").children(occasionLabel(occasion), over && h.span.class("ml-2 text-sm font-normal text-muted").children("· over")),
          h.p.class("text-[15px] text-ink").children(summary.gifts === 0 ? "No gifts yet" : statusLine(gifts)),
          money !== "" && h.p.class(`text-sm tabular-nums ${budget?.over === true ? "text-over" : "text-faint"}`).children(
            budget?.over === true ? `${money}, over budget` : money,
          ),
        ),
        !over && h.section.attr("aria-label", "Add a gift").children(
          AddGiftForm(h, { key: `add-${them.id}-${occasion.kind}-${occasion.year}`, props: { personId: them.id, occasion, label: listName(them, occasion) } }),
        ),
      ),
      h.section.attr("aria-labelledby", "gifts-heading").class("grid grid-cols-[minmax(0,1fr)] gap-6").children(
        h.h2.attr("id", "gifts-heading").class("sr-only").children(`Gifts for ${occasionLabel(occasion)}`),
        (gifts.length > 0 || waiting.length > 0) && h.div.class("flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4").children(
          h.nav.attr("aria-label", "Filter by status").class("-ml-1 flex max-w-full min-w-0 gap-1 overflow-x-auto").children(
            gifts.length > 0 && filterLink(undefined, "All", gifts.length),
            // Only the statuses some gift is at, and the one being shown.
            ...(gifts.length === 0 ? [] : giftStatuses
              .filter((status) => (counts.get(status) ?? 0) > 0 || status === search.status)
              .map((status) => filterLink(status, giftStatusLabel[status], counts.get(status) ?? 0))),
          ),
          h.button.attrs({ type: "button", "aria-pressed": model.revealAll ? "true" : "false" }).class(button)
            .on("click", PersonPageMessage.ToggledRevealAll())
            .children(model.revealAll ? "Wrap all" : "Unwrap all"),
        ),
        shown.length === 0
          ? h.p.class("py-10 text-[15px] text-muted").children(
            gifts.length === 0 ? (over ? "No gifts were planned for this one." : "No gifts yet.") : "No gifts with this status."
          )
          : h.ul.class(tileGrid).children(shown.map(tile)),
      ),
      waiting.length > 0 && h.section.attr("aria-labelledby", "leftovers-heading").class("grid grid-cols-[minmax(0,1fr)] gap-6 border-t border-line pt-8").children(
        h.div.class("grid gap-1").children(
          h.h2.attr("id", "leftovers-heading").class("text-lg font-bold text-ink").children("Still to buy from earlier"),
          h.p.class(muted).children("Ideas from occasions that are over. Move them to one coming up from their ⋯ menu, or remove them."),
        ),
        h.ul.class(tileGrid).children(waiting.map(tile)),
      ),
    );
  },
});

export const PersonPage = PersonPageNoDeps.pipe(
  Component.provide(Layer.mergeAll(ListPeople.layer, ListGifts.layer, CurrentTime.layer, RemovePerson.layer).pipe(Layer.provide(ListsClient.layerHttp))),
);
