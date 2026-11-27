/**
 * Einmalig (Etappe 6): Formulare «Kontakt» und «Bewerbung» anlegen und auf den Seiten «Kontakt» und «Jobs»
 * als Entwurf einfügen. Sichtbar werden sie erst, wenn jemand die Seiten prüft und veröffentlicht.
 * Anfragen landen in der Verwaltung unter «Anfragen»; E-Mails gehen erst, wenn SMTP eingerichtet und
 * im Formular ein Empfänger eingetragen ist.
 *
 *   pnpm --filter lollis exec node --import jiti/register scripts/einrichtung-formulare.ts
 */
import { cms } from "../src/cms";

const CONSENT = "Ich bin einverstanden, dass meine Angaben zur Bearbeitung der Anfrage gespeichert werden.";

const FORMS = [
  {
    slug: "kontakt",
    title: "Schreib uns",
    intro: "Wir antworten diskret – per E-Mail oder Telefon, wie du möchtest.",
    submitLabel: "Anfrage senden",
    successMessage: "Danke! Wir melden uns so bald wie möglich.",
    fields: [
      { label: "Name", type: "text", required: true },
      { label: "E-Mail", type: "email", required: true },
      { label: "Telefon", type: "tel", required: false, hint: "Wenn wir dich lieber anrufen sollen." },
      { label: "Nachricht", type: "textarea", required: true },
      { label: CONSENT, type: "checkbox", required: true },
    ],
    page: "kontakt",
  },
  {
    slug: "bewerbung",
    title: "Bewerbung",
    intro: "Erzähl uns kurz von dir. Wir melden uns vertraulich bei dir.",
    submitLabel: "Bewerbung senden",
    successMessage: "Danke für deine Bewerbung! Wir melden uns bald.",
    fields: [
      { label: "Name", type: "text", required: true },
      { label: "E-Mail", type: "email", required: true },
      { label: "Telefon", type: "tel", required: true },
      { label: "Alter", type: "text", required: true },
      { label: "Über dich", type: "textarea", required: false },
      { label: CONSENT, type: "checkbox", required: true },
    ],
    page: "jobs",
  },
] as const;

/** Gelesene Bilder (mit URL und Grössen) zurück in ihre ID, wie sie gespeichert wird. */
function toStored(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(toStored);
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.id === "string" && Array.isArray(record.sources)) {
      return record.id;
    }
    return Object.fromEntries(Object.entries(record).map(([key, entry]) => [key, toStored(entry)]));
  }
  return value;
}

async function main(): Promise<void> {
  const { forms, pages } = cms.system.collections;
  for (const definition of FORMS) {
    const [existing] = (await forms.find({ where: { slug: { equals: definition.slug } }, trash: "include", limit: 1 })).docs;
    if (existing) {
      process.stdout.write(`Formular «${definition.slug}»: schon vorhanden – ausgelassen.\n`);
      continue;
    }
    const form = await forms.create({
      status: "published",
      data: {
        title: definition.title,
        slug: definition.slug,
        intro: definition.intro,
        submitLabel: definition.submitLabel,
        successMessage: definition.successMessage,
        fields: definition.fields.map((field) => ({ ...field })),
      },
    });
    const [page] = (await pages.find({ where: { slug: { equals: definition.page } }, limit: 1 })).docs;
    if (!page) {
      process.stdout.write(`Formular «${definition.slug}» angelegt; Seite «${definition.page}» gibt es nicht.\n`);
      continue;
    }
    const working = await pages.findById(page.id, { draft: true });
    const content = toStored(working?.content ?? []) as Record<string, unknown>[];
    // Ohne «published»: Die Seite bleibt, wie sie ist; der Block liegt als Entwurf daneben.
    await pages.update({ id: page.id, data: { content: [...content, { type: "form", form: form.id }] } as never });
    process.stdout.write(`Formular «${definition.slug}» angelegt und auf «${definition.page}» als Entwurf eingefügt.\n`);
  }
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`Einrichtung abgebrochen: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(() => {
    void cms.close();
  });
