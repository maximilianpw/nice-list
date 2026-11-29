import { ListsTag } from "#domain/Lists";
import { birthdayOf, birthdayParts } from "#domain/Occasion";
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

const Field = Schema.Literals(["name", "birthdayDay", "birthdayMonth", "christmasBudget", "birthdayBudget", "note"]);
type Field = typeof Field.Type;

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
  // The select's values: "" for none, or the day or month as a number.
  birthdayDay: Schema.String,
  birthdayMonth: Schema.String,
  christmasBudget: Schema.String,
  birthdayBudget: Schema.String,
  note: Schema.String,
  // Set once a submission was refused, so the fields show what's wrong only after the user tried.
  submitted: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
});
type PersonFormModel = typeof PersonFormModel.Type;

const amountText = (cents: number | null, currency: string) => (cents === null ? "" : formatMoney(cents, currency).replace(/[^\d.,]/g, ""));

const blank = (person: Person | null, currency: string): PersonFormModel => {
  const birthday = person?.birthday == null ? null : birthdayParts(person.birthday);
  return {
    name: person?.name ?? "",
    birthdayDay: birthday === null ? "" : String(birthday.day),
    birthdayMonth: birthday === null ? "" : String(birthday.month),
    christmasBudget: amountText(person?.christmasBudgetCents ?? null, currency),
    birthdayBudget: amountText(person?.birthdayBudgetCents ?? null, currency),
    note: person?.note ?? "",
    submitted: false,
    error: null,
  };
};

const readAmount = (text: string) => (text.trim() === "" ? { cents: null, valid: true } : { cents: parsePrice(text), valid: parsePrice(text) !== null });

const readBirthday = (model: PersonFormModel) => {
  if (model.birthdayDay === "" && model.birthdayMonth === "") return { birthday: null, problem: null };
  if (model.birthdayDay === "" || model.birthdayMonth === "") return { birthday: null, problem: "Pick both the day and the month" };
  const birthday = birthdayOf(Number(model.birthdayMonth), Number(model.birthdayDay));
  return { birthday, problem: birthday === null ? "That month doesn't have that day" : null };
};

/** The form's input, or why it can't be saved yet. */
const readForm = (model: PersonFormModel) => {
  const name = model.name.trim();
  const christmasBudget = readAmount(model.christmasBudget);
  const birthdayBudget = readAmount(model.birthdayBudget);
  const birthday = readBirthday(model);
  const amountProblem = "Write the budget as an amount, like 50 or 49.90";
  const problems = {
    name: name === "" ? "Give them a name" : name.length > 80 ? "Keep the name under 80 characters" : null,
    birthday: birthday.problem,
    christmasBudget: christmasBudget.valid ? null : amountProblem,
    birthdayBudget: birthdayBudget.valid ? null : amountProblem,
    note: model.note.length > 1000 ? "Keep the note under 1000 characters" : null,
  };
  const valid = Object.values(problems).every((problem) => problem === null);
  const input: PersonInput | null = valid
    ? {
      name,
      birthday: birthday.birthday,
      christmasBudgetCents: christmasBudget.cents,
      birthdayBudgetCents: birthdayBudget.cents,
      note: model.note.trim(),
    }
    : null;
  return { problems, input };
};

const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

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
    const shown = (problem: keyof typeof problems) => (model.submitted ? problems[problem] : null);
    const editing = h.props.person !== null;
    const id = (field: string) => `${h.props.person?.id ?? "new"}-${field}`;
    const update = (field: Field) => ({ value }: { readonly value: string }) => PersonFormMessage.UpdatedField({ field, value });
    const problemText = (problem: keyof typeof problems) => shown(problem) !== null && h.p.class(errorText).children(shown(problem));
    const field = (name: "name" | "christmasBudget" | "birthdayBudget", text: string, attributes: Readonly<Record<string, string>>) =>
      h.div.class("grid content-start gap-1.5").children(
        h.label.attr("for", id(name)).class(label).children(text),
        h.input.attrs({ id: id(name), name, "aria-invalid": shown(name) === null ? "false" : "true", ...attributes }).class(input)
          .value(model[name]).disabled(saving).on("input", update(name)),
        problemText(name),
      );
    const invalidBirthday = shown("birthday") === null ? "false" : "true";

    return h.form
      .attr("aria-label", editing ? "Edit person" : "Add a person")
      .attr("novalidate", "")
      .class("grid gap-4")
      .on("submit", PersonFormMessage.SubmittedPerson())
      .children(
        h.div.class("grid gap-4 sm:grid-cols-[1fr_15rem]").children(
          field("name", "Name", { autocomplete: "off", placeholder: "Who's it for?", maxlength: "80" }),
          h.fieldset.class("grid content-start gap-1.5").children(
            h.legend.class(`${label} mb-1.5`).children("Birthday"),
            h.div.class("grid grid-cols-[5rem_1fr] gap-2").children(
              h.select.attrs({ id: id("birthdayDay"), "aria-label": "Day", "aria-invalid": invalidBirthday }).class(input)
                .value(model.birthdayDay).disabled(saving).on("change", update("birthdayDay"))
                .children(
                  h.option.attr("value", "").children("Day"),
                  ...Array.from({ length: 31 }, (_, index) => h.option.attr("value", String(index + 1)).children(String(index + 1))),
                ),
              h.select.attrs({ id: id("birthdayMonth"), "aria-label": "Month", "aria-invalid": invalidBirthday }).class(input)
                .value(model.birthdayMonth).disabled(saving).on("change", update("birthdayMonth"))
                .children(
                  h.option.attr("value", "").children("Month"),
                  ...months.map((month, index) => h.option.attr("value", String(index + 1)).children(month)),
                ),
            ),
            problemText("birthday"),
          ),
        ),
        h.div.class("grid gap-4 sm:grid-cols-2").children(
          field("christmasBudget", "Christmas budget", { inputmode: "decimal", placeholder: `Optional, in ${h.props.currency}` }),
          field("birthdayBudget", "Birthday budget", { inputmode: "decimal", placeholder: `Optional, in ${h.props.currency}` }),
        ),
        h.div.class("grid gap-1.5").children(
          h.label.attr("for", id("note")).class(label).children("Notes"),
          h.textarea.attr("rows", "2").attrs({ id: id("note"), name: "note", placeholder: "Sizes, favourite colours, what they already have" })
            .class(input).value(model.note).disabled(saving).on("input", update("note")),
          problemText("note"),
        ),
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
