import { AgeGateForm } from "./AgeGateForm";
import type { Site } from "./data";
import type { Translate } from "./i18n";

export const AGE_COOKIE = "lollis_age";

/**
 * Altershinweis, vom Server mitgeliefert: Er steht im HTML, bevor etwas sichtbar wird.
 * Der Inhalt dahinter ist `inert` (nicht bedienbar) und unscharf, bis bestätigt wurde.
 */
export function AgeGate({ site, t }: { site: Site; t: Translate }) {
  const gate = site.ageGate;
  return (
    <div className="l-gate" role="dialog" aria-modal="true" aria-labelledby="l-gate-title" aria-describedby="l-gate-text">
      <div className="l-gate__panel">
        <p className="l-logo l-gate__logo" aria-hidden>
          {site.company.name ?? "Lollis"}
        </p>
        <h1 className="l-gate__title" id="l-gate-title">
          {gate.title ?? t("ageGateTitle")}
        </h1>
        <p className="l-gate__text" id="l-gate-text">
          {gate.text}
        </p>
        <AgeGateForm confirmLabel={gate.confirmLabel ?? t("ageGateConfirm")} leaveLabel={gate.leaveLabel ?? t("ageGateLeave")} leaveUrl={gate.leaveUrl ?? "https://www.google.ch"} />
      </div>
    </div>
  );
}
