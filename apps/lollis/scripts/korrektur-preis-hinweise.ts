/**
 * Einmalige Korrektur nach dem Import vom 27.11.2026: Ein Hinweis zu den Preisen enthielt einen
 * HTML-Rest der alten Seite («<div id="copyright" class="»). Entfernt Hinweise mit HTML-Resten.
 *
 *   pnpm --filter lollis exec node --import jiti/register scripts/korrektur-preis-hinweise.ts
 */
import { cms } from "../src/cms";

async function main(): Promise<void> {
  const promotions = cms.system.globals.promotions;
  const current = await promotions.get({ draft: true });
  const clean = current.priceNotes.filter((note) => !/[<>]/.test(note.text ?? ""));
  const removed = current.priceNotes.length - clean.length;
  if (removed === 0) {
    process.stdout.write("Korrektur Preis-Hinweise: nichts zu tun.\n");
    return;
  }
  await promotions.update({ data: { priceNotes: clean }, status: "published" });
  process.stdout.write(`Korrektur Preis-Hinweise: ${String(removed)} Hinweis mit HTML-Rest entfernt.\n`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`Korrektur abgebrochen: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(() => {
    void cms.close();
  });
