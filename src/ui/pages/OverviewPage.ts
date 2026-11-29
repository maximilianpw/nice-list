import { giftStatuses, giftStatusLabel, type Gift, type GiftStatus } from "#domain/Gift";
import {
  currentChristmas,
  daysUntil,
  formatCountdown,
  formatDay,
  nextBirthday,
  occasionDay,
  sameOccasion,
  type Birthday,
  type Occasion,
} from "#domain/Occasion";
import type { Person } from "#domain/Person";
import { budgetUse, formatMoney, giftsFor, giftsForOccasion, statusCounts, statusLine, tally } from "#domain/Summary";
import * as Component from "@effect/ui/Component";
import * as Head from "@effect/ui/Head";
import * as Html from "@effect/ui/html/Html";
import * as UiSchema from "@effect/ui/UiSchema";
import * as Layer from "effect/Layer";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { button, display, muted, statusTone } from "#components/styles";
import { giftWrapping } from "#components/wrapping";
import { CurrentTime } from "#queries/CurrentTime";
import { ListGifts } from "#queries/ListGifts";
import { ListPeople } from "#queries/ListPeople";
import { PersonForm } from "../lists/components/PersonForm.ts";
import { ListsClient } from "../lists/services/ListsClient.ts";
import { AppRoute, OverviewRoute } from "../routes.ts";

export const OverviewPageMessage = UiSchema.TaggedEnum({ ClickedAddPerson: {}, ClosedPersonForm: {}, ToggledRevealAll: {} });
export type OverviewPageMessage = typeof OverviewPageMessage.Type;

const OverviewPageDef = Html.component({
  name: "OverviewPage",
  props: Schema.Struct({ route: OverviewRoute }),
  model: Schema.Struct({
    adding: Schema.Boolean,
    // Names and pictures stay hidden until asked for, as on each person's page.
    revealAll: Schema.Boolean,
  }),
  message: OverviewPageMessage,
  queries: {
    people: { query: ListPeople, args: () => ({}) },
    gifts: { query: ListGifts, args: () => ({}) },
    now: { query: CurrentTime, args: () => ({}) },
  },
});

// Unfiltered, a card lists this many gifts and counts the rest.
const rowsPerCard = 5;

// Birthdays this close show above the Christmas board.
const birthdayHorizonDays = 60;

/** Whose birthday is next, within the horizon, soonest first. */
const birthdaysComing = (people: ReadonlyArray<Person>, now: number) =>
  people
    .flatMap((person) => {
      if (person.birthday === null) return [];
      const occasion = nextBirthday(person.birthday, now);
      const day = occasionDay(occasion, person.birthday) ?? now;
      return [{ person, birthday: person.birthday, occasion, day, days: daysUntil(day, now) }];
    })
    .filter(({ days }) => days <= birthdayHorizonDays)
    .toSorted((a, b) => a.days - b.days);

const personLink = (person: Person, occasion: Occasion) => AppRoute.print(AppRoute.Person({ params: { personId: person.id }, search: { occasion } }));

/** One birthday coming up: whose, when, and where its gifts are. */
const birthdayCard = OverviewPageDef.fragment(
  (h, coming: { readonly person: Person; readonly birthday: Birthday; readonly occasion: Occasion; readonly day: number; readonly days: number }, gifts: ReadonlyArray<Gift>) =>
    h.li.class("shrink-0").children(
      h.a.attr("href", personLink(coming.person, coming.occasion))
        .class("grid w-60 gap-1 rounded-2xl border border-line bg-page px-4 py-3 transition-colors hover:border-faint")
        .children(
          h.div.class("flex items-baseline justify-between gap-3").children(
            h.span.class("truncate font-bold text-ink").children(coming.person.name),
            h.span.class(`shrink-0 text-xs tabular-nums ${coming.days <= 7 ? "font-semibold text-over" : "text-faint"}`).children(formatCountdown(coming.days)),
          ),
          h.span.class(muted).children(`${formatDay(coming.day)} · ${gifts.length === 0 ? "no gifts yet" : statusLine(gifts)}`),
        ),
    ),
);

/** One gift on a person's card: a small picture, its name, and where it is. */
const giftRow = OverviewPageDef.fragment((h, gift: Gift, revealed: boolean) => {
  const secret = revealed ? {} : { "data-hidden": "" };
  const wrapping = giftWrapping(gift.id);
  const papered = !revealed && gift.imageUrl === null;
  return h.li.class("flex items-center gap-3").children(
    h.div
      .attr("aria-hidden", "true")
      .class(`relative size-9 shrink-0 overflow-hidden rounded-lg ${gift.imageUrl !== null ? "bg-photo" : papered ? wrapping.paperClass : "bg-tile"}`)
      .style(papered ? wrapping.paperStyle : {})
      .children(
        gift.imageUrl !== null && h.img
          .attrs({ src: gift.imageUrl, alt: "", loading: "lazy", decoding: "async", draggable: "false", ...secret })
          .class("gift-picture absolute inset-0 size-full object-contain p-1 mix-blend-multiply"),
        !revealed && h.div.class(wrapping.ribbonClass).style(wrapping.ribbonStyle),
      ),
    h.span.attrs(secret).class("gift-secret min-w-0 flex-1 truncate text-sm").children(gift.title),
    h.span.class(`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${statusTone[gift.status]}`).children(giftStatusLabel[gift.status]),
  );
});

/** One person's card: where their gifts stand, then the gifts themselves with their statuses. */
const personCard = OverviewPageDef.fragment(
  (h, person: Person, christmas: Occasion, gifts: ReadonlyArray<Gift>, shown: ReadonlyArray<Gift>, capped: boolean, revealed: boolean, currency: string) => {
    const budget = budgetUse(person.christmasBudgetCents, tally(gifts).planned, currency);
    const rows = capped && shown.length > rowsPerCard ? shown.slice(0, rowsPerCard - 1) : shown;
    const more = shown.length - rows.length;
    return h.li.children(
      h.a
        .attr("href", personLink(person, christmas))
        .class("grid h-full grid-cols-[minmax(0,1fr)] content-start gap-4 rounded-2xl border border-line bg-page p-5 transition-colors hover:border-faint")
        .children(
          h.div.class("grid gap-0.5").children(
            h.div.class("flex items-baseline justify-between gap-3").children(
              h.h3.class("truncate text-lg font-bold").children(person.name),
              budget !== null && h.span.class(`shrink-0 text-xs tabular-nums ${budget.over ? "text-over" : "text-faint"}`).children(
                budget.used === 0 ? `${formatMoney(budget.budget, currency)} budget` : `${formatMoney(budget.used, currency)} / ${formatMoney(budget.budget, currency)}`,
              ),
            ),
            h.p.class(muted).children(gifts.length === 0 ? "No gifts yet" : statusLine(gifts)),
          ),
          rows.length > 0 && h.ul.class("grid grid-cols-[minmax(0,1fr)] gap-2.5").children(
            ...rows.map((gift) => giftRow(h, gift, revealed)),
            more > 0 && h.li.class("pl-12 text-sm text-muted").children(`${more} more`),
          ),
        ),
    );
  },
);

export const OverviewPageNoDeps = OverviewPageDef.make({
  init: () => ({ adding: false, revealAll: false }),
  update: {
    ClickedAddPerson: ($) => $.evolve({ adding: true }),
    ClosedPersonForm: ($) => $.evolve({ adding: false }),
    ToggledRevealAll: ($) => $.evolve({ revealAll: (revealAll) => !revealAll }),
  },
  head: ({ props, queries }) => {
    const year = props.route.search.year ?? Option.getOrUndefined(Option.map(AsyncResult.value(queries.now), (now) => currentChristmas(now).year));
    return [Head.title(year === undefined ? "Everyone" : `Christmas ${year}`)];
  },
  view: (h, model) => {
    const { status: filter, year } = h.props.route.search;
    const lists = AsyncResult.value(h.queries.people);
    const allGifts = Option.getOrElse(AsyncResult.value(h.queries.gifts), (): ReadonlyArray<Gift> => []);
    const now = AsyncResult.value(h.queries.now);

    if (Option.isNone(lists) || Option.isNone(now)) {
      return h.div.class("grid gap-3 pt-4").children(
        h.h1.class(`${display} text-3xl sm:text-4xl`).children("Everyone"),
        AsyncResult.isFailure(h.queries.people)
          ? h.p.attr("role", "alert").class(muted).children("The lists couldn't be loaded. Reload the page to try again.")
          : h.p.attr("role", "status").class(muted).children("Loading…"),
      );
    }

    const { currency, people } = lists.value;
    const thisChristmas = currentChristmas(now.value);
    const christmas: Occasion = year === undefined ? thisChristmas : { kind: "christmas", year };
    const current = sameOccasion(christmas, thisChristmas);
    const gifts = giftsForOccasion(allGifts, christmas);
    const counts = statusCounts(gifts);
    const matches = (gift: Gift) => filter === undefined || gift.status === filter;
    // Filtered, the page lists only the people with a gift at that status, and all of those gifts. A Christmas
    // that's over lists only the people who had gifts.
    const cards = people
      .map((person) => ({ person, gifts: giftsFor(gifts, person.id) }))
      // A card lists its gifts in status order, as its summary line counts them.
      .map((card) => ({ ...card, shown: card.gifts.filter(matches).toSorted((a, b) => giftStatuses.indexOf(a.status) - giftStatuses.indexOf(b.status)) }))
      .filter((card) => (filter === undefined ? current || card.gifts.length > 0 : card.shown.length > 0));
    const birthdays = current && filter === undefined ? birthdaysComing(people, now.value) : [];
    const years = [...new Set([thisChristmas.year, christmas.year, ...allGifts.flatMap((gift) => (gift.occasion.kind === "christmas" ? [gift.occasion.year] : []))])]
      .toSorted((a, b) => a - b);
    const yearSearch = (shownYear: number) => (shownYear === thisChristmas.year ? {} : { year: shownYear });

    const heading = h.h1.class(`${display} text-3xl sm:text-4xl`).children(`Christmas ${christmas.year}`);

    const filterLink = (status: GiftStatus | undefined, text: string, count: number) =>
      h.a
        .attrs({
          href: AppRoute.print(AppRoute.Overview({ search: { ...yearSearch(christmas.year), ...(status === undefined ? {} : { status }) } })),
          "aria-current": filter === status ? "page" : "false",
        })
        .class("shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium text-muted hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-page")
        .children(text, h.span.class("ml-1.5 tabular-nums opacity-60").children(String(count)));

    return h.div.class("grid grid-cols-[minmax(0,1fr)] gap-6 pt-4").children(
      h.div.class("flex flex-wrap items-end justify-between gap-4").children(
        h.div.class("grid gap-2").children(
          heading,
          years.length > 1 && h.nav.attr("aria-label", "Christmases").class("-ml-1 flex flex-wrap gap-1").children(
            years.map((shownYear) =>
              h.a
                .attrs({
                  href: AppRoute.print(AppRoute.Overview({ search: yearSearch(shownYear) })),
                  "aria-current": shownYear === christmas.year ? "page" : "false",
                })
                .class("rounded-full px-2.5 py-0.5 text-sm tabular-nums text-muted hover:text-ink aria-[current=page]:bg-tile aria-[current=page]:text-ink")
                .children(String(shownYear))
            ),
          ),
        ),
        h.div.class("flex gap-2").children(
          gifts.length > 0 && h.button.attrs({ type: "button", "aria-pressed": model.revealAll ? "true" : "false" }).class(button)
            .on("click", OverviewPageMessage.ToggledRevealAll())
            .children(model.revealAll ? "Wrap all" : "Unwrap all"),
          !model.adding && h.button.attr("type", "button").class(button).on("click", OverviewPageMessage.ClickedAddPerson()).children("Add person"),
        ),
      ),
      model.adding && h.div.class("max-w-2xl rounded-2xl border border-line p-5").children(
        PersonForm(h, {
          key: "new-person",
          props: { person: null, currency },
          onEmit: { Saved: () => OverviewPageMessage.ClosedPersonForm(), Cancelled: () => OverviewPageMessage.ClosedPersonForm() },
        }),
      ),
      birthdays.length > 0 && h.section.attr("aria-labelledby", "birthdays-heading").class("grid gap-3").children(
        h.h2.attr("id", "birthdays-heading").class("text-sm font-semibold text-ink").children("Birthdays coming up"),
        h.ul.class("-mx-1 flex max-w-full min-w-0 gap-3 overflow-x-auto px-1 pb-1").children(
          birthdays.map((coming) => birthdayCard(h, coming, giftsForOccasion(giftsFor(allGifts, coming.person.id), coming.occasion))),
        ),
      ),
      gifts.length > 0 && h.nav.attr("aria-label", "Filter by status").class("-ml-1 flex max-w-full min-w-0 gap-1 overflow-x-auto border-b border-line pb-4").children(
        filterLink(undefined, "All", gifts.length),
        // Only the statuses some gift is at, and the one being shown.
        ...giftStatuses
          .filter((status) => (counts.get(status) ?? 0) > 0 || status === filter)
          .map((status) => filterLink(status, giftStatusLabel[status], counts.get(status) ?? 0)),
      ),
      h.section.attr("aria-label", "People").children(
        people.length === 0
          ? h.p.class(muted).children("No one yet.")
          : cards.length === 0
          ? h.p.class(muted).children(filter === undefined ? `No gifts for Christmas ${christmas.year}.` : "No gifts with this status.")
          : h.ul.class("grid gap-4 sm:grid-cols-2 lg:grid-cols-3").children(
            cards.map(({ person, gifts, shown }) => personCard(h, person, christmas, gifts, shown, filter === undefined, model.revealAll, currency)),
          ),
      ),
    );
  },
});

const queries = Layer.mergeAll(ListPeople.layer, ListGifts.layer, CurrentTime.layer).pipe(Layer.provide(ListsClient.layerHttp));

export const OverviewPage = OverviewPageNoDeps.pipe(Component.provide(queries));
