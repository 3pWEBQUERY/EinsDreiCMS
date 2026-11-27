import { createCms, createSmtpMailer, OutboxMailer, type Mailer } from "@einsdrei/cms";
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
  // Ohne SMTP (Entwicklung): E-Mails im Server-Protokoll ausgeben statt verschicken.
  return new OutboxMailer((message) => {
    process.stderr.write(`\n[E-Mail nicht verschickt, SMTP_URL fehlt] An: ${message.to}\nBetreff: ${message.subject}\n${message.text}\n`);
  });
}

function create() {
  return createCms(config, {
    connectionString: env("DATABASE_URL"),
    secret: env("EINSDREI_SECRET"),
    publicUrl: env("PUBLIC_URL"),
    siteName: "lollis.ch",
    mailer: mailer(),
    onDatabaseError: (error) => {
      process.stderr.write(`[Datenbank] ${error.message}\n`);
    },
  });
}

// Eine Instanz pro Prozess, auch wenn Next.js Module im Entwicklungsmodus neu lädt.
const holder = globalThis as typeof globalThis & { __lollisCms?: ReturnType<typeof create> };
export const cms = (holder.__lollisCms ??= create());
