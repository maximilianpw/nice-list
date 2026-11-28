import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import { ChristmasApi } from "../../api/ChristmasApi.ts";
import { Lists } from "./Lists.ts";

const PeopleHandlers = HttpApiBuilder.group(
  ChristmasApi,
  "people",
  Effect.fn(function* (handlers) {
    const lists = yield* Lists;
    return handlers.handleAll({
      list: () => lists.listPeople,
      create: ({ payload }) => lists.createPerson(payload),
      update: ({ params, payload }) => lists.updatePerson(params.personId, payload),
      remove: ({ params }) => lists.removePerson(params.personId),
    });
  }),
);

const GiftsHandlers = HttpApiBuilder.group(
  ChristmasApi,
  "gifts",
  Effect.fn(function* (handlers) {
    const lists = yield* Lists;
    return handlers.handleAll({
      list: () => lists.listGifts,
      add: ({ payload }) => lists.addGift(payload),
      update: ({ params, payload }) => lists.updateGift(params.giftId, payload),
      refresh: ({ params }) => lists.refreshGift(params.giftId),
      remove: ({ params }) => lists.removeGift(params.giftId),
    });
  }),
);

/** The API's handlers, needing `Lists`, so tests can provide one over memory stores. */
export const ListsApiHandlersNoDeps = Layer.mergeAll(PeopleHandlers, GiftsHandlers);

/** The API's routes, needing `Lists`. */
export const ListsApiNoDeps = HttpApiBuilder.layer(ChristmasApi).pipe(Layer.provide(ListsApiHandlersNoDeps));
