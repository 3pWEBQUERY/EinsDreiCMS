import nodemailer from "nodemailer";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Versand von E-Mails. Der Kern kennt nur diese Schnittstelle. */
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

export interface SmtpMailerOptions {
  /** SMTP-Adresse, z. B. smtps://benutzer:passwort@mail.example.ch:465 */
  url: string;
  /** Absender, z. B. «lollis.ch <noreply@lollis.ch>». */
  from: string;
}

/** Versand über SMTP; funktioniert mit jedem Anbieter. */
export function createSmtpMailer(options: SmtpMailerOptions): Mailer {
  const transport = nodemailer.createTransport(options.url);
  return {
    async send(message) {
      await transport.sendMail({ from: options.from, ...message });
    },
  };
}

/**
 * Postausgang für Entwicklung und Tests: E-Mails werden nicht verschickt, sondern
 * gesammelt (und optional gemeldet, z. B. im Terminal des Entwicklungsservers).
 */
export class OutboxMailer implements Mailer {
  readonly messages: MailMessage[] = [];

  constructor(private readonly onSend?: (message: MailMessage) => void) {}

  send(message: MailMessage): Promise<void> {
    this.messages.push(message);
    this.onSend?.(message);
    return Promise.resolve();
  }

  /** Letzte E-Mail an diese Adresse. */
  lastTo(address: string): MailMessage | undefined {
    return this.messages.filter((message) => message.to === address).at(-1);
  }
}
