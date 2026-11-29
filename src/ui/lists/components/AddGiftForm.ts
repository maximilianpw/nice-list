import { findWebAddress, Gift } from "#domain/Gift";
import { ListsTag } from "#domain/Lists";
import { Occasion } from "#domain/Occasion";
import { PersonId } from "#domain/Person";
import * as Command from "@effect/ui/Command";
import * as Component from "@effect/ui/Component";
import * as Html from "@effect/ui/html/Html";
import * as UiSchema from "@effect/ui/UiSchema";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { errorText, input, muted, primaryButton } from "#components/styles";
import { failureText, ListsClient } from "../services/ListsClient.ts";

export const AddGiftFormMessage = UiSchema.TaggedEnum({
  UpdatedText: { text: Schema.String },
  // A link pasted into the empty field is added straight away, as pasting it was the whole intent.
  PastedLink: { text: Schema.String },
  SubmittedGift: {},
  SucceededAddGift: { gift: Gift },
  FailedAddGift: { reason: Schema.String },
});
export type AddGiftFormMessage = typeof AddGiftFormMessage.Type;

export const AddGiftFormEvents = UiSchema.TaggedEnum({ Added: { gift: Gift } });

/**
 * Adds what was pasted to a person's list for an occasion. The Worker reads a linked product page for its title,
 * picture and price.
 */
export class AddPastedGift extends Command.Service<AddPastedGift>()("christmas/AddPastedGift", {
  args: { personId: PersonId, occasion: Occasion, pasted: Schema.String },
  success: AddGiftFormMessage,
  mode: "queue",
  invalidates: () => [ListsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(ListsClient, (client) => ({ personId, occasion, pasted }) =>
      client.gifts.add({ payload: { personId, occasion, pasted } }).pipe(
        Effect.match({
          onSuccess: (gift) => AddGiftFormMessage.SucceededAddGift({ gift }),
          onFailure: (error) => AddGiftFormMessage.FailedAddGift({ reason: failureText(error) }),
        }),
      )),
  );
}

const maxLength = 2000;

export const AddGiftFormNoDeps = Html.component({
  name: "AddGiftForm",
  // `label` names the list, as "Alice's birthday".
  props: Schema.Struct({ personId: PersonId, occasion: Occasion, label: Schema.String }),
  model: Schema.Struct({ text: Schema.String, error: Schema.NullOr(Schema.String) }),
  message: AddGiftFormMessage,
  events: AddGiftFormEvents,
}).make({
  init: () => ({ text: "", error: null }),
  update: {
    UpdatedText: ($, { text }) => $.evolve({ text, error: null }),
    PastedLink: ($, { text }) =>
      $.evolve({ text: "", error: null }).run(
        AddPastedGift.make({ personId: $.props.personId, occasion: $.props.occasion, pasted: text.trim().slice(0, maxLength) }),
      ),
    SubmittedGift: ($) => {
      const pasted = $.model.text.trim();
      if (pasted === "") return $.evolve({ error: "Paste a product link, or describe the gift" });
      return $.evolve({ text: "", error: null }).run(
        AddPastedGift.make({ personId: $.props.personId, occasion: $.props.occasion, pasted: pasted.slice(0, maxLength) }),
      );
    },
    SucceededAddGift: ($, { gift }) => $.emit(AddGiftFormEvents.Added({ gift })),
    FailedAddGift: ($, { reason }) => $.evolve({ error: reason }),
  },
  view: (h, model) => {
    const adding = h.isRunning(AddPastedGift);
    const fieldId = `add-gift-${h.props.personId}`;
    return h.form
      .attr("aria-label", `Add a gift for ${h.props.label}`)
      .class("grid gap-2")
      .on("submit", AddGiftFormMessage.SubmittedGift())
      .children(
        h.label.attr("for", fieldId).class("sr-only").children(`Add a gift for ${h.props.label}`),
        h.div.class("relative").children(
          h.input
            .attrs({
              id: fieldId,
              type: "text",
              inputmode: "url",
              autocomplete: "off",
              enterkeyhint: "go",
              maxlength: String(maxLength),
              placeholder: "Paste a link or type a gift",
              "aria-invalid": model.error === null ? "false" : "true",
            })
            .class(`${input} rounded-full py-3.5 pr-28 pl-5 text-base`)
            .value(model.text)
            .on("input", ({ value }) => AddGiftFormMessage.UpdatedText({ text: value }))
            // Only a link pasted into the empty field is taken over; anything else pastes as usual.
            .on("paste", ({ text }) => (model.text.trim() === "" && findWebAddress(text) !== null ? AddGiftFormMessage.PastedLink({ text }) : undefined), {
              preventDefault: true,
            }),
          h.button.attr("type", "submit").class(`${primaryButton} absolute top-1.5 right-1.5 bottom-1.5 px-5`).disabled(model.text.trim() === "").children("Add"),
        ),
        adding && h.p.attr("role", "status").class(`${muted} animate-pulse pl-5`).children("Reading the shop's page…"),
        model.error !== null && h.p.attr("role", "alert").class(`${errorText} pl-5`).children(model.error),
      );
  },
});

export const AddGiftForm = AddGiftFormNoDeps.pipe(Component.provide(AddPastedGift.layer.pipe(Layer.provide(ListsClient.layerHttp))));
