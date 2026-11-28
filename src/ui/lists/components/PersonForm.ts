import { ListsTag } from "#domain/Lists";
import { Person, PersonId, PersonInput } from "#domain/Person";
import { formatMoney, parsePrice } from "#domain/Summary";
import * as Command from "@effect/ui/Command";
import * as Component from "@effect/ui/Component";
import * as Html from "@effect/ui/html/Html";
import * as UiSchema from "@effect/ui/UiSchema";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { button, errorText, input, label, primaryButton } from "#components/styles";
import { failureText, ListsClient } from "../services/ListsClient.ts";

const Field = Schema.Literals(["name", "budget", "note"]);

export const PersonFormMessage = UiSchema.TaggedEnum({
  UpdatedField: { field: Field, value: Schema.String },
  SubmittedPerson: {},
  ClickedCancel: {},
  SucceededSavePerson: { person: Person },
  FailedSavePerson: { reason: Schema.String },
});
export type PersonFormMessage = typeof PersonFormMessage.Type;

export const PersonFormEvents = UiSchema.TaggedEnum({ Saved: { person: Person }, Cancelled: {} });

/** Adds a person, or saves the edits to one. */
export class SavePerson extends Command.Service<SavePerson>()("christmas/SavePerson", {
  args: { personId: Schema.NullOr(PersonId), input: PersonInput },
  success: PersonFormMessage,
  mode: "queue",
  invalidates: () => [ListsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.map(ListsClient, (client) => ({ personId, input }) =>
      (personId === null ? client.people.create({ payload: input }) : client.people.update({ params: { personId }, payload: input })).pipe(
        Effect.match({
          onSuccess: (person) => PersonFormMessage.SucceededSavePerson({ person }),
          onFailure: (error) => PersonFormMessage.FailedSavePerson({ reason: failureText(error) }),
        }),
      )),
  );
}

const PersonFormModel = Schema.Struct({
  name: Schema.String,
  budget: Schema.String,
  note: Schema.String,
  // Set once a submission was refused, so the fields show what's wrong only after the user tried.
  submitted: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
});
type PersonFormModel = typeof PersonFormModel.Type;

const budgetText = (person: Person | null, currency: string) =>
  person?.budgetCents == null ? "" : formatMoney(person.budgetCents, currency).replace(/[^\d.,]/g, "");

const blank = (person: Person | null, currency: string): PersonFormModel => ({
  name: person?.name ?? "",
  budget: budgetText(person, currency),
  note: person?.note ?? "",
  submitted: false,
  error: null,
});

/** The form's input, or why it can't be saved yet. */
const readForm = (model: PersonFormModel) => {
  const name = model.name.trim();
  const budgetCents = model.budget.trim() === "" ? null : parsePrice(model.budget);
  const problems = {
    name: name === "" ? "Give them a name" : name.length > 80 ? "Keep the name under 80 characters" : null,
    budget: model.budget.trim() !== "" && budgetCents === null ? "Write the budget as an amount, like 50 or 49.90" : null,
    note: model.note.length > 1000 ? "Keep the note under 1000 characters" : null,
  };
  const valid = problems.name === null && problems.budget === null && problems.note === null;
  return { problems, input: valid ? { name, budgetCents, note: model.note.trim() } : null };
};

export const PersonFormNoDeps = Html.component({
  name: "PersonForm",
  props: Schema.Struct({ person: Schema.NullOr(Person), currency: Schema.String }),
  model: PersonFormModel,
  message: PersonFormMessage,
  events: PersonFormEvents,
}).make({
  init: ($) => blank($.props.person, $.props.currency),
  update: {
    UpdatedField: ($, { field, value }) => $.evolve({ [field]: value }),
    SubmittedPerson: ($) => {
      const { input } = readForm($.model);
      if (input === null) return $.evolve({ submitted: true });
      return $.evolve({ submitted: true, error: null }).run(SavePerson.make({ personId: $.props.person?.id ?? null, input }));
    },
    ClickedCancel: ($) => $.set(blank($.props.person, $.props.currency)).emit(PersonFormEvents.Cancelled()),
    // A new person's form empties for the next one; an edit keeps what was saved.
    SucceededSavePerson: ($, { person }) =>
      $.set($.props.person === null ? blank(null, $.props.currency) : { ...$.model, submitted: false, error: null })
        .emit(PersonFormEvents.Saved({ person })),
    FailedSavePerson: ($, { reason }) => $.evolve({ error: reason }),
  },
  view: (h, model) => {
    const saving = h.isRunning(SavePerson);
    const { problems } = readForm(model);
    const shown = (field: keyof typeof problems) => (model.submitted ? problems[field] : null);
    const editing = h.props.person !== null;
    const id = (field: string) => `${h.props.person?.id ?? "new"}-${field}`;
    const field = (name: "name" | "budget" | "note", text: string, attributes: Readonly<Record<string, string>>) =>
      h.div.class("grid gap-1.5").children(
        h.label.attr("for", id(name)).class(label).children(text),
        name === "note"
          ? h.textarea.attr("rows", "2").attrs({ id: id(name), name, ...attributes }).class(input).value(model[name]).disabled(saving)
            .on("input", ({ value }) => PersonFormMessage.UpdatedField({ field: name, value }))
          : h.input.attrs({ id: id(name), name, "aria-invalid": shown(name) === null ? "false" : "true", ...attributes }).class(input)
            .value(model[name]).disabled(saving).on("input", ({ value }) => PersonFormMessage.UpdatedField({ field: name, value })),
        shown(name) !== null && h.p.class(errorText).children(shown(name)),
      );

    return h.form
      .attr("aria-label", editing ? "Edit person" : "Add a person")
      .attr("novalidate", "")
      .class("grid gap-4")
      .on("submit", PersonFormMessage.SubmittedPerson())
      .children(
        h.div.class("grid gap-4 sm:grid-cols-[1fr_11rem]").children(
          field("name", "Name", { autocomplete: "off", placeholder: "Who's it for?", maxlength: "80" }),
          field("budget", "Budget", { inputmode: "decimal", placeholder: `Optional, in ${h.props.currency}` }),
        ),
        field("note", "Notes", { placeholder: "Sizes, favourite colours, what they already have" }),
        model.error !== null && h.p.attr("role", "alert").class(errorText).children(model.error),
        h.div.class("flex gap-2").children(
          h.button.attr("type", "submit").class(primaryButton).disabled(saving).children(
            saving ? "Saving…" : editing ? "Save changes" : "Add person",
          ),
          h.button.attr("type", "button").class(button).on("click", PersonFormMessage.ClickedCancel()).children("Cancel"),
        ),
      );
  },
});

export const PersonForm = PersonFormNoDeps.pipe(Component.provide(SavePerson.layer.pipe(Layer.provide(ListsClient.layerHttp))));
