import { Gift, GiftId, giftStatuses, giftStatusLabel, GiftStatus, UpdateGift } from "#domain/Gift";
import { ListsTag } from "#domain/Lists";
import { Occasion, OccasionFromKey, occasionLabel } from "#domain/Occasion";
import { formatMoney, parsePrice } from "#domain/Summary";
import * as Command from "@effect/ui/Command";
import * as Component from "@effect/ui/Component";
import * as Html from "@effect/ui/html/Html";
import * as UiSchema from "@effect/ui/UiSchema";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Dialog, Menu } from "@effect/ui-kit";
import { button, dangerButton, dialogBackdrop, dialogPopup, dialogViewport, display, errorText, input, label, menuItem, menuPopup, muted, primaryButton, statusTone } from "#components/styles";
import { giftWrapping } from "#components/wrapping";
import { failureText, ListsClient } from "../services/ListsClient.ts";

const DraftField = Schema.Literals(["title", "price", "currency", "url", "notes", "imageSource"]);
type DraftField = typeof DraftField.Type;

const Draft = Schema.Struct({
  title: Schema.String,
  price: Schema.String,
  currency: Schema.String,
  url: Schema.String,
  notes: Schema.String,
  imageSource: Schema.String,
});
type Draft = typeof Draft.Type;

export const GiftTileMessage = UiSchema.TaggedEnum({
  ClickedPicture: {},
  RequestedOpenMenu: {},
  RequestedCloseMenu: {},
  PickedAction: { value: Schema.String },
  UpdatedDraft: { field: DraftField, value: Schema.String },
  SubmittedEdit: {},
  RequestedCloseDialog: {},
  ClickedConfirmRemove: {},
  SucceededChangeGift: {},
  FailedChangeGift: { reason: Schema.String },
});
export type GiftTileMessage = typeof GiftTileMessage.Type;

const settle = <E extends { readonly _tag: string }>(effect: Effect.Effect<unknown, E>) =>
  effect.pipe(
    Effect.match({
      onSuccess: () => GiftTileMessage.SucceededChangeGift(),
      onFailure: (error) => GiftTileMessage.FailedChangeGift({ reason: failureText(error) }),
    }),
  );

/** Saves changes to a gift: its status from the card, or the fields from its edit form. */
export class ChangeGift extends Command.Service<ChangeGift>()("christmas/ChangeGift", {
  args: { giftId: GiftId, changes: UpdateGift },
  success: GiftTileMessage,
  mode: "queue",
  invalidates: () => [ListsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(ListsClient, (client) => ({ giftId, changes }) => settle(client.gifts.update({ params: { giftId }, payload: changes }))),
  );
}

/** Reads the gift's product page again for its current title, picture and price. */
export class RefreshGift extends Command.Service<RefreshGift>()("christmas/RefreshGift", {
  args: { giftId: GiftId },
  success: GiftTileMessage,
  mode: "queue",
  invalidates: () => [ListsTag],
}) {
  static readonly layer = this.toLayer(Effect.map(ListsClient, (client) => ({ giftId }) => settle(client.gifts.refresh({ params: { giftId } }))));
}

export class RemoveGift extends Command.Service<RemoveGift>()("christmas/RemoveGift", {
  args: { giftId: GiftId },
  success: GiftTileMessage,
  mode: "queue",
  invalidates: () => [ListsTag],
}) {
  static readonly layer = this.toLayer(Effect.map(ListsClient, (client) => ({ giftId }) => settle(client.gifts.remove({ params: { giftId } }))));
}

const GiftTileModel = Schema.Struct({
  // Flips the page's reveal-all for this picture alone, so one can be peeked at or hidden again.
  flipped: Schema.Boolean,
  menuOpen: Schema.Boolean,
  // The dialog on top of the tile: the edit form with its draft, or the question before removing.
  dialog: Schema.NullOr(Schema.Union([
    Schema.TaggedStruct("Editing", { draft: Draft }),
    Schema.TaggedStruct("ConfirmingRemove", {}),
  ])),
  error: Schema.NullOr(Schema.String),
});

const draftOf = (gift: Gift): Draft => ({
  title: gift.title,
  price: gift.priceCents === null ? "" : (gift.priceCents / 100).toFixed(2),
  currency: gift.currency,
  url: gift.url ?? "",
  notes: gift.notes,
  imageSource: "",
});

/** The changes a draft makes to `gift`, or why it can't be saved. */
const readDraft = (draft: Draft): { readonly changes: UpdateGift } | { readonly problem: string } => {
  const title = draft.title.trim();
  if (title === "") return { problem: "Give the gift a name" };
  const priceCents = draft.price.trim() === "" ? null : parsePrice(draft.price);
  if (draft.price.trim() !== "" && priceCents === null) return { problem: "Write the price as an amount, like 24.99" };
  const currency = draft.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return { problem: "Use a three-letter currency code, like EUR" };
  const url = draft.url.trim();
  if (url !== "" && !/^https?:\/\/\S+$/i.test(url)) return { problem: "Links start with https://" };
  const imageSource = draft.imageSource.trim();
  if (imageSource !== "" && !/^https?:\/\/\S+$/i.test(imageSource)) return { problem: "Picture links start with https://" };
  return {
    changes: {
      title,
      priceCents,
      currency,
      url: url === "" ? null : url,
      notes: draft.notes.trim(),
      ...(imageSource === "" ? {} : { imageSource }),
    },
  };
};

const isStatus = (value: string): value is GiftStatus => (giftStatuses as ReadonlyArray<string>).includes(value);

const moveValue = (occasion: Occasion) => `move:${Schema.encodeSync(OccasionFromKey)(occasion)}`;
const movedTo = (value: string): Occasion | null =>
  value.startsWith("move:") ? Schema.decodeUnknownOption(OccasionFromKey)(value.slice("move:".length)).pipe(Option.getOrNull) : null;

// What the "⋯" menu offers, in the order it draws them: the statuses, then the gift's own actions.
const menuItems = (gift: Gift, moves: ReadonlyArray<Occasion>) => [
  ...giftStatuses.map((status) => ({ value: status, label: giftStatusLabel[status] })),
  ...moves.map((occasion) => ({ value: moveValue(occasion), label: `Move to ${occasionLabel(occasion)}` })),
  { value: "edit", label: "Edit" },
  ...(gift.url === null ? [] : [{ value: "refresh", label: "Refresh from the shop" }]),
  { value: "remove", label: "Remove" },
];

const drawsDialog = { RequestedOpen: () => undefined, Settled: () => undefined } as const;
const ignoresMenu = { Highlighted: () => undefined, RequestedQuery: () => undefined, Settled: () => undefined } as const;

/**
 * One gift, as Giftful draws a wish: the picture large and rounded, the name and the price under it, nothing boxed.
 * The picture is blurred until the page or the tile says otherwise; the status sits on it once the gift is on its
 * way; everything else is in the "⋯" menu.
 */
export const GiftTileNoDeps = Html.component({
  name: "GiftTile",
  // `moves` are the person's other occasions the gift can be moved to.
  props: Schema.Struct({ gift: Gift, revealAll: Schema.Boolean, moves: Schema.Array(Occasion) }),
  model: GiftTileModel,
  message: GiftTileMessage,
  // An open menu or dialog doesn't survive Back or a reload.
  restore: (model) => ({ ...model, menuOpen: false, dialog: null }),
}).make({
  init: () => ({ flipped: false, menuOpen: false, dialog: null, error: null }),
  update: {
    ClickedPicture: ($) => $.evolve({ flipped: (flipped) => !flipped }),
    RequestedOpenMenu: ($) => $.evolve({ menuOpen: true }),
    RequestedCloseMenu: ($) => $.evolve({ menuOpen: false }),
    PickedAction: ($, { value }) => {
      const { gift } = $.props;
      if (isStatus(value)) {
        return value === gift.status ? $.model : $.evolve({ error: null }).run(ChangeGift.make({ giftId: gift.id, changes: { status: value } }));
      }
      const occasion = movedTo(value);
      if (occasion !== null) return $.evolve({ error: null }).run(ChangeGift.make({ giftId: gift.id, changes: { occasion } }));
      if (value === "edit") return $.evolve({ dialog: { _tag: "Editing", draft: draftOf(gift) }, error: null });
      if (value === "refresh") return $.evolve({ error: null }).run(RefreshGift.make({ giftId: gift.id }));
      if (value === "remove") return $.evolve({ dialog: { _tag: "ConfirmingRemove" }, error: null });
      return $.model;
    },
    UpdatedDraft: ($, { field, value }) =>
      $.model.dialog?._tag === "Editing" ? $.evolve({ dialog: { _tag: "Editing", draft: { ...$.model.dialog.draft, [field]: value } } }) : $.model,
    SubmittedEdit: ($) => {
      if ($.model.dialog?._tag !== "Editing") return $.model;
      const read = readDraft($.model.dialog.draft);
      if ("problem" in read) return $.evolve({ error: read.problem });
      return $.evolve({ error: null }).run(ChangeGift.make({ giftId: $.props.gift.id, changes: read.changes }));
    },
    // A save already on its way still lands: its failure shows under the tile once the dialog is gone.
    RequestedCloseDialog: ($) => $.evolve({ dialog: null, error: null }),
    ClickedConfirmRemove: ($) => $.evolve({ error: null }).run(RemoveGift.make({ giftId: $.props.gift.id })),
    // The tile shows the gift from the refetched list, so a save only closes the dialog.
    SucceededChangeGift: ($) => $.evolve({ dialog: null }),
    FailedChangeGift: ($, { reason }) => $.evolve({ error: reason }),
  },
  view: (h, model) => {
    const { gift, revealAll } = h.props;
    const busy = h.isRunning(ChangeGift) || h.isRunning(RefreshGift) || h.isRunning(RemoveGift);
    const hidden = revealAll === model.flipped;
    const fieldId = (field: DraftField) => `${gift.id}-${field}`;
    const items = menuItems(gift, h.props.moves);

    const secret = hidden ? { "data-hidden": "" } : {};
    const wrapping = giftWrapping(gift.id);
    const papered = hidden && gift.imageUrl === null;
    // Wrapped, the tile shows the picture blurred under a ribbon, or wrapping paper when there's no picture.
    const picture = h.button
      .attrs({ type: "button", title: hidden ? "Unwrap" : "Wrap up", "aria-pressed": hidden ? "false" : "true", "aria-label": hidden ? "Unwrap this gift" : "Wrap this gift up" })
      .class(`absolute inset-0 size-full cursor-pointer ${papered ? wrapping.paperClass : ""}`)
      .style(papered ? wrapping.paperStyle : {})
      .on("click", GiftTileMessage.ClickedPicture())
      .children(
        gift.imageUrl !== null && h.img
          .attrs({ src: gift.imageUrl, alt: "", loading: "lazy", decoding: "async", draggable: "false", ...secret })
          // Shops shoot products on white; multiplying blends that white into the tile.
          .class("gift-picture absolute inset-0 size-full object-contain p-[12%] mix-blend-multiply"),
        hidden && h.div.attr("aria-hidden", "true").class(wrapping.ribbonClass).style(wrapping.ribbonStyle),
      );

    const menu = Menu(h, {
      props: { open: model.menuOpen, items, align: "end", sideOffset: 6, disabled: busy },
      onEmit: {
        ...ignoresMenu,
        RequestedOpen: () => GiftTileMessage.RequestedOpenMenu(),
        RequestedClose: () => GiftTileMessage.RequestedCloseMenu(),
        Picked: ({ value }) => GiftTileMessage.PickedAction({ value }),
      },
      view: (actions) =>
        h.div.class("absolute top-2.5 right-2.5").children(
          actions.trigger({ element: h.button.attr("aria-label", hidden ? "Actions for this gift" : `Actions for ${gift.title}`) })
            .class("grid size-8 place-items-center rounded-full bg-page text-ink hover:bg-tile")
            .children(h.span.attr("aria-hidden", "true").children("⋯")),
          actions.positioner(h.div.class("z-30")).children(
            actions.popup(h.div.class(menuPopup)).children(
              ...giftStatuses.map((status) =>
                actions.item({ element: h.div.key(status), value: status }).class(`${menuItem} flex items-center justify-between gap-6`).children(
                  giftStatusLabel[status],
                  status === gift.status && h.span.attr("aria-label", "current").class("text-forest").children("✓"),
                )),
              actions.separator(h.div.class("my-1.5 h-px bg-line")),
              ...items.slice(giftStatuses.length).map(({ value, label: text }) =>
                actions.item({ element: h.div.key(value), value }).class(`${menuItem} ${value === "remove" ? "text-over" : ""}`).children(text)),
            ),
          ),
        ),
    });

    const draft = model.dialog?._tag === "Editing" ? model.dialog.draft : null;
    const draftField = (field: DraftField, text: string, attributes: Readonly<Record<string, string>> = {}) =>
      h.div.class("grid gap-1.5").children(
        h.label.attr("for", fieldId(field)).class(label).children(text),
        h.input.attrs({ id: fieldId(field), ...attributes }).class(input).value(draft?.[field] ?? "").disabled(busy)
          .on("input", ({ value }) => GiftTileMessage.UpdatedDraft({ field, value })),
      );

    const dialog = Dialog(h, {
      props: { open: model.dialog !== null },
      onEmit: { ...drawsDialog, RequestedClose: () => GiftTileMessage.RequestedCloseDialog() },
      view: (parts) => h.div.class("contents").children(
        parts.portal(h.dialog)?.children(
          parts.backdrop(h.div.class(dialogBackdrop)),
          parts.viewport(h.div.class(dialogViewport)).children(
            parts.popup(h.div.class(dialogPopup)).children(
              draft !== null
                ? h.form.attr("novalidate", "").class("grid gap-4").on("submit", GiftTileMessage.SubmittedEdit()).children(
                  parts.title(h.h2.class(`${display} text-2xl`)).children("Edit gift"),
                  draftField("title", "Name", { maxlength: "300" }),
                  h.div.class("grid grid-cols-[1fr_6rem] gap-3").children(
                    draftField("price", "Price", { inputmode: "decimal", placeholder: "Unknown" }),
                    draftField("currency", "Currency", { maxlength: "3", autocapitalize: "characters" }),
                  ),
                  draftField("url", "Link", { type: "url", placeholder: "https://" }),
                  draftField("imageSource", "New picture from a link", { type: "url", placeholder: "Leave empty to keep this one" }),
                  h.div.class("grid gap-1.5").children(
                    h.label.attr("for", fieldId("notes")).class(label).children("Notes"),
                    h.textarea.attrs({ id: fieldId("notes"), rows: "2", placeholder: "Size, colour, where to find it" }).class(input)
                      .value(draft.notes).disabled(busy).on("input", ({ value }) => GiftTileMessage.UpdatedDraft({ field: "notes", value })),
                  ),
                  model.error !== null && h.p.attr("role", "alert").class(errorText).children(model.error),
                  h.div.class("flex justify-end gap-2 pt-1").children(
                    parts.close(h.button.class(button)).disabled(busy).children("Cancel"),
                    h.button.attr("type", "submit").class(primaryButton).disabled(busy).children(h.isRunning(ChangeGift) ? "Saving…" : "Save"),
                  ),
                )
                : h.div.class("grid gap-4").children(
                  parts.title(h.h2.class(`${display} text-2xl`)).children("Remove this gift?"),
                  parts.description(h.p.class(muted)).children(`${gift.title} comes off the list, with its picture.`),
                  model.error !== null && h.p.attr("role", "alert").class(errorText).children(model.error),
                  h.div.class("flex justify-end gap-2 pt-1").children(
                    parts.close(h.button.class(button)).disabled(busy).children("Keep it"),
                    h.button.attr("type", "button").class(dangerButton).disabled(busy).on("click", GiftTileMessage.ClickedConfirmRemove())
                      .children(h.isRunning(RemoveGift) ? "Removing…" : "Remove"),
                  ),
                ),
            ),
          ),
        ),
      ),
    });

    return h.article.attr("aria-label", hidden ? "A wrapped gift" : gift.title).class(`grid content-start gap-3 ${busy ? "opacity-60" : ""}`).children(
      h.div.class(`relative aspect-square overflow-hidden rounded-2xl ${gift.imageUrl === null ? "bg-tile" : "bg-photo"}`).children(
        picture,
        // The pill's tints are see-through, so it sits on the page colour to read the same on any picture or paper.
        gift.status !== "to-buy" && h.span.class("pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-page").children(
          h.span.class(`block rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone[gift.status]}`).children(giftStatusLabel[gift.status]),
        ),
        menu,
      ),
      h.div.class("grid gap-1 px-0.5").children(
        h.h3.attrs(secret).class("gift-secret text-[15px] leading-snug").children(
          gift.url === null
            ? h.span.class("line-clamp-2").children(gift.title)
            : h.a.attrs({ href: gift.url, target: "_blank", rel: "noopener noreferrer nofollow", referrerpolicy: "no-referrer", ...(hidden ? { tabindex: "-1" } : {}) })
              .class("line-clamp-2 hover:underline underline-offset-2").children(gift.title),
        ),
        h.p.class("flex min-w-0 items-baseline gap-1.5 text-[15px]").children(
          gift.priceCents !== null && h.span.class("whitespace-nowrap font-semibold tabular-nums").children(formatMoney(gift.priceCents, gift.currency)),
          gift.siteName !== null && h.span.attrs(secret).class("gift-secret truncate text-sm text-muted").children(gift.siteName),
        ),
        gift.notes !== "" && h.p.attrs(secret).class("gift-secret line-clamp-2 text-sm whitespace-pre-line text-muted").children(gift.notes),
        h.isRunning(RefreshGift) && h.p.attr("role", "status").class("animate-pulse text-sm text-muted").children("Reading the shop's page…"),
        model.dialog === null && model.error !== null && h.p.attr("role", "alert").class(errorText).children(model.error),
      ),
      dialog,
    );
  },
});

export const GiftTile = GiftTileNoDeps.pipe(
  Component.provide(Layer.mergeAll(ChangeGift.layer, RefreshGift.layer, RemoveGift.layer).pipe(Layer.provide(ListsClient.layerHttp))),
);
