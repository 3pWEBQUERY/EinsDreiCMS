import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError, isCmsError } from "../src/index.js";
import { errorResponse } from "../src/rest/http.js";

/** Nachbildung eines Fehlers aus einer zweiten Kopie des Pakets (z. B. doppelt gebündelt in Next.js). */
function foreignError(code: string, extra: Record<string, unknown> = {}): Error {
  class ForeignCmsError extends Error {}
  return Object.assign(new ForeignCmsError("fremd"), { [Symbol.for("einsdrei.cms.error")]: true, code, ...extra });
}

describe("Fehler über Paketkopien hinweg", () => {
  it("erkennt Fehler am Kennzeichen statt an der Klasse", () => {
    expect(isCmsError(new ForbiddenError("x"))).toBe(true);
    expect(isCmsError(foreignError("forbidden"))).toBe(true);
    expect(isCmsError(new Error("x"))).toBe(false);
  });

  it("antwortet auch bei Fehlern aus einer anderen Kopie mit dem richtigen HTTP-Status", async () => {
    expect(errorResponse(foreignError("unauthorized")).status).toBe(401);
    expect(errorResponse(foreignError("forbidden")).status).toBe(403);
    const validation = errorResponse(foreignError("validation", { issues: [{ path: "password", message: "Mindestens 12 Zeichen" }] }));
    expect(validation.status).toBe(422);
    expect(await validation.json()).toEqual({
      error: { code: "validation", message: "Ungültige Eingabe", issues: [{ path: "password", message: "Mindestens 12 Zeichen" }] },
    });
    expect(errorResponse(foreignError("rate_limited", { retryAfterSeconds: 42 })).headers.get("retry-after")).toBe("42");
    expect(errorResponse(new ValidationError([])).status).toBe(422);
  });

  it("verrät bei unbekannten Fehlern keine Details", async () => {
    const response = errorResponse(new Error("geheimes Detail"));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("geheimes Detail");
  });
});
