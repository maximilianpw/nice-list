import { AddGift, Gift, GiftId, GiftNotFound, UpdateGift } from "#domain/Gift";
import { PeopleList, Person, PersonId, PersonInput, PersonNotFound } from "#domain/Person";
import { StorageUnavailable } from "#domain/Storage";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpApiSchema from "effect/http-api/HttpApiSchema";
import * as Schema from "effect/Schema";

// The contract the Worker serves and the pages call. It holds no server code, so the client bundle can import it.

export class PeopleGroup extends HttpApiGroup.make("people")
  .add(
    HttpApiEndpoint.get("list", "/people", { success: PeopleList, error: StorageUnavailable }),
    HttpApiEndpoint.post("create", "/people", { payload: PersonInput, success: Person, error: StorageUnavailable }),
    HttpApiEndpoint.put("update", "/people/:personId", {
      params: { personId: PersonId },
      payload: PersonInput,
      success: Person,
      error: [PersonNotFound, StorageUnavailable],
    }),
    HttpApiEndpoint.delete("remove", "/people/:personId", {
      params: { personId: PersonId },
      success: HttpApiSchema.NoContent,
      error: [PersonNotFound, StorageUnavailable],
    }),
  ) {}

export class GiftsGroup extends HttpApiGroup.make("gifts")
  .add(
    HttpApiEndpoint.get("list", "/gifts", { success: Schema.Array(Gift), error: StorageUnavailable }),
    HttpApiEndpoint.post("add", "/gifts", { payload: AddGift, success: Gift, error: [PersonNotFound, StorageUnavailable] }),
    HttpApiEndpoint.patch("update", "/gifts/:giftId", {
      params: { giftId: GiftId },
      payload: UpdateGift,
      success: Gift,
      error: [GiftNotFound, PersonNotFound, StorageUnavailable],
    }),
    // Reads the product page again for its current title, picture and price.
    HttpApiEndpoint.post("refresh", "/gifts/:giftId/refresh", {
      params: { giftId: GiftId },
      success: Gift,
      error: [GiftNotFound, StorageUnavailable],
    }),
    HttpApiEndpoint.delete("remove", "/gifts/:giftId", {
      params: { giftId: GiftId },
      success: HttpApiSchema.NoContent,
      error: [GiftNotFound, StorageUnavailable],
    }),
  ) {}

export class ChristmasApi extends HttpApi.make("christmas").add(PeopleGroup).add(GiftsGroup).prefix("/api/v1") {}
