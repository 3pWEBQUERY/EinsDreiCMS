import path from "node:path";
import { createCms, createSmtpMailer, localMediaStorage, OutboxMailer, s3MediaStorage, type Mailer, type MediaStorage } from "@einsdrei/cms";
import config from "../einsdrei.config";

function env(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Umgebungsvariable ${name} fehlt (siehe .env.example).`);
  }
  return value;
}

function mailer(): Mailer {
  const smtp = process.env.SMTP_URL;
  const from = process.env.MAIL_FROM;
  if (smtp && from) {
    return createSmtpMailer({ url: smtp, from });
  }
  return new OutboxMailer((message) => {
    process.stderr.write(`\n[E-Mail nicht verschickt, SMTP_URL fehlt] An: ${message.to}\nBetreff: ${message.subject}\n${message.text}\n`);
  });
}

function mediaStorage(): MediaStorage {
  if (process.env.S3_ENDPOINT) {
    return s3MediaStorage({
      endpoint: process.env.S3_ENDPOINT,
      bucket: env("S3_BUCKET"),
      accessKeyId: env("S3_ACCESS_KEY_ID"),
      secretAccessKey: env("S3_SECRET_ACCESS_KEY"),
      region: process.env.S3_REGION ?? "auto",
    });
  }
  return localMediaStorage(path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.MEDIA_DIR ?? ".media"));
}

function create() {
  return createCms(config, {
    connectionString: env("DATABASE_URL"),
    secret: env("EINSDREI_SECRET"),
    publicUrl: env("PUBLIC_URL"),
    siteName: "{{NAME}}",
    mailer: mailer(),
    media: { storage: mediaStorage() },
    onDatabaseError: (error) => {
      process.stderr.write(`[Datenbank] ${error.message}\n`);
    },
    // Nach dem Speichern oder bei geplanten Veröffentlichungen: Fehler ins Protokoll des Servers.
    onChangeError: (error) => {
      process.stderr.write(`[Nach dem Speichern] ${error instanceof Error ? error.message : String(error)}\n`);
    },
  });
}

const holder = globalThis as typeof globalThis & { __einsdreiCms?: ReturnType<typeof create> };
export const cms = (holder.__einsdreiCms ??= startJobs(create()));

/**
 * Regelmässige Aufgaben im laufenden Server: geplante Veröffentlichungen (jede Minute) und Aufbewahrung
 * (stündlich, z. B. Anmeldeprotokoll nach 90 Tagen). Nicht während «next build».
 */
function startJobs(instance: ReturnType<typeof create>): ReturnType<typeof create> {
  if (process.env.NEXT_PHASE !== "phase-production-build") {
    instance.startJobs();
  }
  return instance;
}
