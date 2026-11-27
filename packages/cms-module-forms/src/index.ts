/**
 * Modul Formulare: Formulare werden im CMS gepflegt (Felder, Texte, Empfänger), Besucher schicken sie über
 * `POST /api/v1/modules/forms/<adresse>` ab. Jede Anfrage landet in der Eingangsliste («Anfragen») und geht –
 * sofern Empfänger eingetragen sind und E-Mail eingerichtet ist – per E-Mail an das Team.
 *
 * Schutz vor Spam ohne fremde Dienste: verstecktes Feld («Honigtopf»), Mindestzeit zum Ausfüllen,
 * Begrenzung pro Adresse. Geprüft wird immer auf dem Server, nach den Feldern des Formulars.
 */
import { defineCollection, defineModule, field, hasRole, type Cms, type CollectionConfig, type GlobalConfig } from "@einsdrei/cms";

export const FORMS = "forms";
export const SUBMISSIONS = "form-submissions";

/** Feldarten, die ein Formular haben kann. */
export const FIELD_TYPES = ["text", "email", "tel", "textarea", "checkbox", "select"] as const;
export type FormFieldType = (typeof FIELD_TYPES)[number];

const staff = ({ user }: { user: Parameters<typeof hasRole>[0] }) => hasRole(user, "admin", "editor");

export const formsCollection = defineCollection({
  slug: FORMS,
  labels: { singular: { de: "Formular", en: "Form" }, plural: { de: "Formulare", en: "Forms" } },
  fields: {
    title: field.text({ localized: true, label: { de: "Titel", en: "Title" }, required: true, maxLength: 120 }),
    slug: field.text({ label: { de: "Adresse (z. B. kontakt)", en: "Address (e.g. contact)" }, required: true, unique: true, maxLength: 80 }),
    intro: field.text({ localized: true, label: { de: "Einleitung", en: "Introduction" }, maxLength: 600 }),
    fields: field.list({
      localized: true,
      label: { de: "Felder", en: "Fields" },
      minRows: 1,
      fields: {
        label: field.text({ label: { de: "Beschriftung", en: "Label" }, required: true, maxLength: 120 }),
        type: field.select({
          label: { de: "Art", en: "Type" },
          required: true,
          defaultValue: "text",
          options: [
            { value: "text", label: { de: "Text (eine Zeile)", en: "Text (one line)" } },
            { value: "email", label: { de: "E-Mail-Adresse", en: "Email address" } },
            { value: "tel", label: { de: "Telefonnummer", en: "Phone number" } },
            { value: "textarea", label: { de: "Text (mehrere Zeilen)", en: "Text (several lines)" } },
            { value: "checkbox", label: { de: "Ja/Nein (z. B. Einwilligung)", en: "Yes/no (e.g. consent)" } },
            { value: "select", label: { de: "Auswahl", en: "Choice" } },
          ],
        }),
        required: field.checkbox({ label: { de: "Pflichtfeld", en: "Required" } }),
        hint: field.text({ label: { de: "Hinweis unter dem Feld", en: "Hint below the field" }, maxLength: 200 }),
        options: field.text({ label: { de: "Auswahl: eine Option pro Zeile", en: "Choice: one option per line" }, maxLength: 1000 }),
      },
    }),
    submitLabel: field.text({ localized: true, label: { de: "Beschriftung der Schaltfläche", en: "Button label" }, maxLength: 40 }),
    successMessage: field.text({ localized: true, label: { de: "Meldung nach dem Absenden", en: "Message after sending" }, maxLength: 300 }),
    recipients: field.text({ label: { de: "E-Mail an (mehrere mit Komma)", en: "Email to (several separated by commas)" }, maxLength: 500 }),
  },
  admin: { titleField: "title", columns: ["slug"] },
});

export const submissionsCollection = defineCollection({
  slug: SUBMISSIONS,
  labels: { singular: { de: "Anfrage", en: "Submission" }, plural: { de: "Anfragen", en: "Submissions" } },
  drafts: false,
  // Persönliche Angaben: nur das Team liest und bearbeitet sie; anlegen nur über das Formular.
  access: {
    read: staff,
    create: () => false,
    update: staff,
    publish: staff,
    delete: ({ user }) => hasRole(user, "admin"),
  },
  fields: {
    subject: field.text({ label: { de: "Betreff", en: "Subject" }, required: true, maxLength: 200 }),
    form: field.relationship({ label: { de: "Formular", en: "Form" }, to: FORMS }),
    language: field.text({ label: { de: "Sprache", en: "Language" }, maxLength: 10 }),
    email: field.text({ label: { de: "E-Mail der Person", en: "Email of the person" }, maxLength: 254 }),
    values: field.list({
      label: { de: "Angaben", en: "Details" },
      fields: {
        label: field.text({ label: { de: "Feld", en: "Field" }, required: true, maxLength: 120 }),
        value: field.text({ label: { de: "Antwort", en: "Answer" }, maxLength: 5000 }),
      },
    }),
    done: field.checkbox({ label: { de: "Erledigt", en: "Done" } }),
  },
  admin: { titleField: "subject", columns: ["email", "done"] },
});

/** Meldungen für Besucher, in den Sprachen der Website (Rückfall Deutsch). */
const MESSAGES = {
  de: {
    required: "Bitte ausfüllen.",
    consent: "Bitte bestätigen.",
    email: "Bitte eine gültige E-Mail-Adresse angeben (z. B. name@beispiel.ch).",
    tel: "Bitte eine Telefonnummer mit Ziffern angeben (z. B. +41 76 000 00 00).",
    tooLong: "Höchstens {n} Zeichen.",
    choice: "Bitte eine der Möglichkeiten wählen.",
    invalid: "Bitte die markierten Felder prüfen.",
    success: "Danke! Wir melden uns so bald wie möglich.",
    notFound: "Dieses Formular gibt es nicht.",
  },
  en: {
    required: "Please fill in this field.",
    consent: "Please confirm.",
    email: "Please enter a valid email address (e.g. name@example.com).",
    tel: "Please enter a phone number with digits (e.g. +41 76 000 00 00).",
    tooLong: "At most {n} characters.",
    choice: "Please choose one of the options.",
    invalid: "Please check the marked fields.",
    success: "Thank you! We will get back to you as soon as possible.",
    notFound: "This form does not exist.",
  },
  fr: {
    required: "Veuillez remplir ce champ.",
    consent: "Veuillez confirmer.",
    email: "Veuillez indiquer une adresse e-mail valable (p. ex. nom@exemple.ch).",
    tel: "Veuillez indiquer un numéro de téléphone avec des chiffres (p. ex. +41 76 000 00 00).",
    tooLong: "{n} caractères au maximum.",
    choice: "Veuillez choisir l’une des options.",
    invalid: "Veuillez vérifier les champs marqués.",
    success: "Merci ! Nous vous répondrons dès que possible.",
    notFound: "Ce formulaire n’existe pas.",
  },
  it: {
    required: "Compilare questo campo.",
    consent: "Confermare, per favore.",
    email: "Indicare un indirizzo e-mail valido (p. es. nome@esempio.ch).",
    tel: "Indicare un numero di telefono con cifre (p. es. +41 76 000 00 00).",
    tooLong: "Al massimo {n} caratteri.",
    choice: "Scegliere una delle opzioni.",
    invalid: "Verificare i campi evidenziati.",
    success: "Grazie! Vi risponderemo il prima possibile.",
    notFound: "Questo modulo non esiste.",
  },
} as const;

type Messages = Record<keyof (typeof MESSAGES)["de"], string>;

function messagesFor(locale: string | undefined): Messages {
  return locale && locale in MESSAGES ? MESSAGES[locale as keyof typeof MESSAGES] : MESSAGES.de;
}

export interface FormFieldDefinition {
  id: string;
  label: string | null;
  type: FormFieldType | null;
  required: boolean;
  hint: string | null;
  options: string | null;
}

/** Optionen einer Auswahl (eine pro Zeile, leere Zeilen weg). */
export function choiceOptions(options: string | null): string[] {
  return (options ?? "")
    .split("\n")
    .map((option) => option.trim())
    .filter(Boolean);
}

const LIMITS: Record<FormFieldType, number> = { text: 300, email: 254, tel: 40, textarea: 5000, checkbox: 10, select: 300 };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TEL = /^[+()\d\s./-]{5,40}$/;

/** Prüft eingesandte Werte gegen die Felder des Formulars. Liefert pro Feld-ID eine Meldung. */
export function validateSubmission(
  fields: readonly FormFieldDefinition[],
  values: Readonly<Record<string, unknown>>,
  locale?: string,
): { errors: Record<string, string>; clean: { field: FormFieldDefinition; value: string }[] } {
  const t = messagesFor(locale);
  const errors: Record<string, string> = {};
  const clean: { field: FormFieldDefinition; value: string }[] = [];
  for (const definition of fields) {
    const type: FormFieldType = definition.type ?? "text";
    const raw = values[definition.id];
    if (type === "checkbox") {
      const checked = raw === true || raw === "on" || raw === "true";
      if (definition.required && !checked) {
        errors[definition.id] = t.consent;
      }
      clean.push({ field: definition, value: checked ? "Ja" : "Nein" });
      continue;
    }
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) {
      if (definition.required) {
        errors[definition.id] = t.required;
      }
      clean.push({ field: definition, value: "" });
      continue;
    }
    const limit = LIMITS[type];
    if (value.length > limit) {
      errors[definition.id] = t.tooLong.replace("{n}", String(limit));
    } else if (type === "email" && !EMAIL.test(value)) {
      errors[definition.id] = t.email;
    } else if (type === "tel" && !TEL.test(value)) {
      errors[definition.id] = t.tel;
    } else if (type === "select" && !choiceOptions(definition.options).includes(value)) {
      errors[definition.id] = t.choice;
    }
    clean.push({ field: definition, value });
  }
  return { errors, clean };
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${String(char.charCodeAt(0))};`);

/** Mindestzeit zwischen Anzeigen und Absenden: schneller füllen nur Programme aus. */
const MIN_FILL_MS = 3000;

export interface FormsModuleOptions {
  /** Anfragen pro Adresse und 10 Minuten. Standard: 5 */
  submissionsPerTenMinutes?: number;
}

type AnyCms = Cms<readonly CollectionConfig[], readonly GlobalConfig[]>;

async function submit(cms: AnyCms, slug: string, body: Record<string, unknown>): Promise<Response> {
  const locale = typeof body.locale === "string" ? body.locale : undefined;
  const t = messagesFor(locale);
  const knownLocale = locale && cms.config.localization?.locales.some((candidate) => candidate.code === locale) ? locale : undefined;
  // Formular so lesen, wie Besucher es sehen: nur veröffentlicht.
  const forms = cms.as(null).collections[FORMS];
  const submissions = cms.system.collections[SUBMISSIONS];
  if (!forms || !submissions) {
    return Response.json({ error: { code: "not_found", message: t.notFound } }, { status: 404 });
  }
  const [form] = (await forms.find({ where: { slug: { equals: slug } }, limit: 1, ...(knownLocale ? { locale: knownLocale } : {}) } as never)).docs as unknown as {
    id: string;
    title: string | null;
    fields: FormFieldDefinition[];
    successMessage: string | null;
    recipients: string | null;
  }[];
  if (!form) {
    return Response.json({ error: { code: "not_found", message: t.notFound } }, { status: 404 });
  }
  const success = Response.json({ message: form.successMessage ?? t.success }, { status: 201 });
  // Honigtopf und Mindestzeit: Programme erhalten dieselbe Antwort, gespeichert wird nichts.
  const startedAt = typeof body.startedAt === "number" ? body.startedAt : null;
  if ((typeof body.website === "string" && body.website.trim() !== "") || (startedAt !== null && Date.now() - startedAt < MIN_FILL_MS)) {
    return success;
  }
  const values = body.values && typeof body.values === "object" ? (body.values as Record<string, unknown>) : {};
  const { errors, clean } = validateSubmission(form.fields, values, locale);
  if (Object.keys(errors).length > 0) {
    return Response.json(
      { error: { code: "validation", message: t.invalid, issues: Object.entries(errors).map(([id, message]) => ({ path: `values.${id}`, message })) } },
      { status: 422 },
    );
  }
  const email = clean.find((entry) => entry.field.type === "email" && entry.value)?.value ?? null;
  const name = clean.find((entry) => entry.field.type === "text" && entry.value)?.value;
  const subject = `${form.title ?? slug}${name ? ` – ${name}` : email ? ` – ${email}` : ""}`.slice(0, 200);
  await submissions.create({
    data: {
      subject,
      form: form.id,
      language: locale ?? null,
      email,
      values: clean.map((entry) => ({ label: entry.field.label ?? "", value: entry.value })),
      done: false,
    },
  });

  const recipients = (form.recipients ?? "")
    .split(",")
    .map((recipient) => recipient.trim())
    .filter((recipient) => EMAIL.test(recipient));
  const lines = clean.map((entry) => `${entry.field.label ?? ""}: ${entry.value || "–"}`);
  for (const to of recipients) {
    await cms.mailer.send({
      to,
      subject: `Neue Anfrage: ${subject}`,
      text: [`Neue Anfrage über das Formular «${form.title ?? slug}»${locale ? ` (Sprache: ${locale})` : ""}:`, "", ...lines, "", "Alle Anfragen stehen in der Verwaltung unter «Anfragen»."].join("\n"),
      html: `<p>Neue Anfrage über das Formular «${escapeHtml(form.title ?? slug)}»${locale ? ` (Sprache: ${escapeHtml(locale)})` : ""}:</p><dl>${clean
        .map((entry) => `<dt>${escapeHtml(entry.field.label ?? "")}</dt><dd>${escapeHtml(entry.value || "–").replace(/\n/g, "<br>")}</dd>`)
        .join("")}</dl><p>Alle Anfragen stehen in der Verwaltung unter «Anfragen».</p>`,
    });
  }
  return success;
}

/** Modul für `defineConfig({ modules: [formsModule()] })`. */
export function formsModule(options: FormsModuleOptions = {}) {
  const perTenMinutes = options.submissionsPerTenMinutes ?? 5;
  return defineModule({
    name: "forms",
    collections: [formsCollection, submissionsCollection],
    routes: [
      {
        method: "POST",
        path: ":slug",
        handler: async (context) => {
          await context.rateLimit(`ip:${context.ip ?? "unbekannt"}`, perTenMinutes, 600);
          return submit(context.cms, context.params.slug ?? "", await context.readJson());
        },
      },
    ],
  });
}
