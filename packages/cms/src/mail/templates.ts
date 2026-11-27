import type { MailMessage } from "./mailer.js";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${String(char.charCodeAt(0))};`);
}

function layout(title: string, paragraphs: string[], action: { label: string; url: string }, footer: string): string {
  const body = paragraphs.map((paragraph) => `<p style="margin:0 0 16px">${escapeHtml(paragraph)}</p>`).join("");
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:32px 16px;background:#f4f4f5;font-family:Inter,Arial,sans-serif;color:#18181b;font-size:15px;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px">
<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(title)}</h1>
${body}
<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:10px 20px;border-radius:999px">${escapeHtml(action.label)}</a></p>
<p style="margin:0;color:#52525b;font-size:13px">${escapeHtml(footer)}</p>
</div></body></html>`;
}

export function invitationMail(args: { to: string; siteName: string; url: string; inviter: string | null }): MailMessage {
  const subject = `Einladung zur Verwaltung von ${args.siteName}`;
  const intro = args.inviter
    ? `${args.inviter} hat dich eingeladen, die Website ${args.siteName} zu bearbeiten.`
    : `Du wurdest eingeladen, die Website ${args.siteName} zu bearbeiten.`;
  const footer = "Der Link ist 7 Tage gültig. Wenn du diese Einladung nicht erwartet hast, kannst du die E-Mail ignorieren.";
  return {
    to: args.to,
    subject,
    text: `${intro}\n\nLege hier dein Passwort fest:\n${args.url}\n\n${footer}\n`,
    html: layout(subject, [intro, "Lege über den folgenden Link dein Passwort fest."], { label: "Passwort festlegen", url: args.url }, footer),
  };
}

export function passwordResetMail(args: { to: string; siteName: string; url: string }): MailMessage {
  const subject = `Passwort zurücksetzen für ${args.siteName}`;
  const intro = "Jemand hat verlangt, das Passwort für dein Konto zurückzusetzen.";
  const footer = "Der Link ist 1 Stunde gültig. Wenn du das nicht warst, ignoriere diese E-Mail – dein Passwort bleibt unverändert.";
  return {
    to: args.to,
    subject,
    text: `${intro}\n\nNeues Passwort festlegen:\n${args.url}\n\n${footer}\n`,
    html: layout(subject, [intro], { label: "Neues Passwort festlegen", url: args.url }, footer),
  };
}
