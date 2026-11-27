"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";

interface ProfileRow {
  id: string;
  name: string | null;
  status: "draft" | "published";
  updatedAt: string;
  presence: { from: string | null; until: string | null; announce: boolean };
}

type Slot = "current" | "next" | "announce" | "none";

const API = "/api/v1";

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Montag bis Sonntag der laufenden und der nächsten Woche (Schweizer Datum). */
function weeks(): { current: { from: string; until: string }; next: { from: string; until: string } } {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  const span = (offset: number) => {
    const from = new Date(monday);
    from.setUTCDate(monday.getUTCDate() + offset);
    const until = new Date(from);
    until.setUTCDate(from.getUTCDate() + 6);
    return { from: isoDay(from), until: isoDay(until) };
  };
  return { current: span(0), next: span(7) };
}

function slotOf(profile: ProfileRow, week: ReturnType<typeof weeks>): Slot {
  const { from, until, announce } = profile.presence;
  if (from === week.current.from && until === week.current.until) {
    return "current";
  }
  if (from === week.next.from && until === week.next.until) {
    return "next";
  }
  return announce && !from ? "announce" : "none";
}

const LABELS: Record<Slot, string> = {
  current: "Diese Woche",
  next: "Nächste Woche",
  announce: "Demnächst (ohne Datum)",
  none: "Nicht eingeplant",
};

const DAY = new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "numeric", timeZone: "UTC" });

/**
 * Wochenplan im Live-Editor: Profile mit einem Klick dieser oder nächster Woche zuordnen.
 * Wer veröffentlichen darf, bringt die Änderung sofort auf die Seite; sonst entsteht ein Entwurf.
 */
export function WeekPlan() {
  const router = useRouter();
  const baseId = useId();
  const week = weeks();
  const [profiles, setProfiles] = useState<ProfileRow[] | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  // Gewählte Zuordnung sofort zeigen, bis die Antwort des Servers da ist.
  const [chosen, setChosen] = useState<{ id: string; slot: Slot } | null>(null);

  const load = useCallback(async () => {
    const response = await fetch(`${API}/profiles?pagination=false&sort=name`, { credentials: "same-origin" }).catch(() => null);
    if (!response?.ok) {
      setError("Die Profile lassen sich nicht laden. Bitte erneut versuchen.");
      return;
    }
    const body = (await response.json()) as { docs: ProfileRow[] };
    setProfiles(body.docs);
  }, []);

  useEffect(() => {
    let active = true;
    void fetch(`${API}/profiles?pagination=false&sort=name`, { credentials: "same-origin" })
      .then(async (response) => {
        if (!active) {
          return;
        }
        if (!response.ok) {
          setError("Die Profile lassen sich nicht laden. Bitte erneut versuchen.");
          return;
        }
        setProfiles(((await response.json()) as { docs: ProfileRow[] }).docs);
      })
      .catch(() => {
        if (active) {
          setError("Keine Verbindung. Bitte erneut versuchen.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function assign(profile: ProfileRow, slot: Slot) {
    const presence =
      slot === "current"
        ? { ...week.current, announce: false }
        : slot === "next"
          ? { ...week.next, announce: false }
          : { from: null, until: null, announce: slot === "announce" };
    setPending(profile.id);
    setChosen({ id: profile.id, slot });
    setMessage("");
    const send = (status: "published" | "draft") =>
      fetch(`${API}/profiles/${profile.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ data: { presence }, status, expectedUpdatedAt: profile.updatedAt }),
      });
    let response = await send("published").catch(() => null);
    let draftOnly = false;
    if (response?.status === 403) {
      // Ohne Recht zum Veröffentlichen: als Entwurf vormerken.
      draftOnly = true;
      response = await send("draft").catch(() => null);
    }
    setPending(null);
    if (!response) {
      setChosen(null);
      setMessage(`${profile.name ?? "Profil"}: keine Verbindung. Bitte erneut versuchen.`);
      return;
    }
    const body = (await response.json().catch(() => null)) as { error?: { message?: string; issues?: { path: string; message: string }[] } } | null;
    if (!response.ok) {
      const issue = body?.error?.issues?.[0];
      setMessage(
        response.status === 409
          ? `${profile.name ?? "Profil"} wurde inzwischen anderswo geändert. Liste neu geladen – bitte nochmals wählen.`
          : `${profile.name ?? "Profil"}: ${issue ? `${issue.path} – ${issue.message}` : (body?.error?.message ?? "Speichern nicht möglich.")}`,
      );
      await load();
      setChosen(null);
      return;
    }
    setMessage(
      draftOnly
        ? `${profile.name ?? "Profil"}: als Entwurf gespeichert (${LABELS[slot]}). Sichtbar wird es, wenn eine Person mit Recht veröffentlicht.`
        : `${profile.name ?? "Profil"}: ${LABELS[slot]} – auf der Seite sichtbar.`,
    );
    await load();
    setChosen(null);
    router.refresh();
  }

  if (error) {
    return (
      <p className="ed-alert" role="alert">
        {error}
      </p>
    );
  }
  if (!profiles) {
    return <p className="ed-hint">Profile werden geladen …</p>;
  }
  return (
    <div className="ed-stack">
      <p className="ed-hint">
        {`Diese Woche: ${DAY.format(new Date(`${week.current.from}T00:00:00Z`))}–${DAY.format(new Date(`${week.current.until}T00:00:00Z`))} · Nächste Woche: ${DAY.format(new Date(`${week.next.from}T00:00:00Z`))}–${DAY.format(new Date(`${week.next.until}T00:00:00Z`))}`}
      </p>
      <p className="ed-saved" role="status" aria-live="polite">
        {message}
      </p>
      {profiles.map((profile) => {
        const current = chosen?.id === profile.id ? chosen.slot : slotOf(profile, week);
        return (
          <fieldset key={profile.id} className="ed-fieldset ed-group" disabled={pending === profile.id}>
            <legend className="ed-label">
              {profile.name ?? "Ohne Namen"}
              {profile.status === "draft" ? <span className="ed-label__suffix"> (Entwurf)</span> : null}
            </legend>
            <div className="ed-choices">
              {(Object.keys(LABELS) as Slot[]).map((slot) => (
                <label key={slot} className="ed-checkbox" htmlFor={`${baseId}-${profile.id}-${slot}`}>
                  <input
                    id={`${baseId}-${profile.id}-${slot}`}
                    type="radio"
                    name={`${baseId}-${profile.id}`}
                    checked={current === slot}
                    onChange={() => void assign(profile, slot)}
                  />
                  <span>{LABELS[slot]}</span>
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
