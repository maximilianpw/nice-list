import { giftsFor, giftsForOccasion, leftovers, moneyLine, statusLine, tally } from "#domain/Summary";
import { daysUntil, occasionDay, occasionLabel, sameOccasion, upcomingOccasions } from "#domain/Occasion";
import { budgetFor, PersonNotFound, type PersonId, type PersonInput } from "#domain/Person";
import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpServer from "effect/ai/McpServer";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Lists } from "../lists/Lists.ts";
import { NiceListToolkit, type Overview } from "./tools.ts";

/** The path the Worker serves MCP on. */
export const MCP_PATH = "/mcp";

const isoDay = (day: number): string => new Date(day).toISOString().slice(0, 10);

const NiceListToolHandlers = NiceListToolkit.toLayer(
  Effect.gen(function* () {
    const lists = yield* Lists;

    const overview = Effect.fn("NiceListMcp.overview")(function* () {
      const [{ currency, people }, gifts, now] = yield* Effect.all([lists.listPeople, lists.listGifts, Clock.currentTimeMillis]);
      const plans = people.map((person): Overview["people"][number] => {
        const theirs = giftsFor(gifts, person.id);
        return {
          personId: person.id,
          name: person.name,
          birthday: person.birthday,
          upcoming: upcomingOccasions(person.birthday, now).map((occasion) => {
            const listed = giftsForOccasion(theirs, occasion);
            const day = occasionDay(occasion, person.birthday);
            return {
              occasion,
              label: occasionLabel(occasion),
              day: day === null ? null : isoDay(day),
              daysUntil: day === null ? null : daysUntil(day, now),
              gifts: listed.length,
              status: statusLine(listed),
              money: moneyLine(tally(listed), budgetFor(person, occasion.kind), currency),
            };
          }),
          stillToBuyFromEarlier: leftovers(theirs, person.birthday, now).length,
        };
      });
      return { today: isoDay(now), currency, people: plans };
    });

    // The tool changes only the fields given; `Lists` replaces them all, so the rest come from the stored person.
    const updatePerson = Effect.fn("NiceListMcp.updatePerson")(function* (personId: PersonId, changes: Partial<PersonInput>) {
      const { people } = yield* lists.listPeople;
      const person = people.find(({ id }) => id === personId);
      if (person === undefined) return yield* new PersonNotFound({ personId });
      const { name, birthday, christmasBudgetCents, birthdayBudgetCents, note } = person;
      return yield* lists.updatePerson(personId, { name, birthday, christmasBudgetCents, birthdayBudgetCents, note, ...changes });
    });

    return NiceListToolkit.of({
      overview,
      list_people: () => lists.listPeople,
      list_gifts: ({ personId, occasion, status }) =>
        lists.listGifts.pipe(
          Effect.map((gifts) => ({
            gifts: gifts.filter((gift) =>
              (personId === undefined || gift.personId === personId) &&
              (occasion === undefined || sameOccasion(gift.occasion, occasion)) &&
              (status === undefined || gift.status === status)),
          })),
        ),
      add_gift: (input) => lists.addGift(input),
      update_gift: ({ giftId, ...changes }) => lists.updateGift(giftId, changes),
      refresh_gift: ({ giftId }) => lists.refreshGift(giftId),
      remove_gift: ({ giftId }) => lists.removeGift(giftId).pipe(Effect.as({ removed: true })),
      create_person: (input) => lists.createPerson(input),
      update_person: ({ personId, ...changes }) => updatePerson(personId, changes),
      remove_person: ({ personId }) => lists.removePerson(personId).pipe(Effect.as({ removed: true })),
    });
  }),
);

/** The tools registered with an `McpServer`, needing `Lists`, so tests can call them over memory stores. */
export const NiceListMcpToolsNoDeps = McpServer.toolkit(NiceListToolkit).pipe(Layer.provide(NiceListToolHandlers));

const instructions = [
  "Nice List tracks gifts for people's Christmases and birthdays, and where each gift is on its way to under the tree.",
  "Every gift is for one person and one occasion: a Christmas or that person's own birthday, in a year.",
  "Statuses run to-buy → ordered → shipped → pickup (waiting at a locker or counter) or arrived (at home) → wrapped.",
  "Money is integer cents with an ISO 4217 currency; totals are per currency and never converted.",
  "Call overview first to learn the people, their ids and the occasions being planned.",
  "Gift names are surprises: don't repeat them where the recipient could read them.",
].join(" ");

/**
 * The Streamable HTTP MCP endpoint at `MCP_PATH`, needing `Lists`. It serves the stateless protocol revision, one
 * server per request, as a Worker has no long-lived process for sessions. The Worker checks the caller is an owner
 * before the request gets here.
 */
export const NiceListMcpNoDeps = McpServer.layerHttpRequestScoped({
  name: "nice-list",
  version: "1.0.0",
  path: MCP_PATH,
  protocols: [McpProtocol.v2026_07_28],
  instructions,
  registrations: NiceListMcpToolsNoDeps,
  // It fails only for a configuration fixed above, such as a sessionful protocol, so a failure is a defect.
}).pipe(Layer.orDie);
