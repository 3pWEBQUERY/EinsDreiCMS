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

const TEXTS = {
  de: {
    slots: { current: "Diese Woche", next: "Nächste Woche", announce: "Demnächst (ohne Datum)", none: "Nicht eingeplant" } as Record<Slot, string>,
    dateLocale: "de-CH",
    loadFailed: "Die Profile lassen sich nicht laden. Bitte erneut versuchen.",
    offline: "Keine Verbindung. Bitte erneut versuchen.",
    profile: "Profil",
    noName: "Ohne Namen",
    draftSuffix: " (Entwurf)",
    loading: "Profile werden geladen …",
    noConnection: (name: string) => `${name}: keine Verbindung. Bitte erneut versuchen.`,
    conflict: (name: string) => `${name} wurde inzwischen anderswo geändert. Liste neu geladen – bitte nochmals wählen.`,
    failed: (name: string, reason: string) => `${name}: ${reason}`,
    saveFailed: "Speichern nicht möglich.",
    savedDraft: (name: string, slot: string) => `${name}: als Entwurf gespeichert (${slot}). Sichtbar wird es, wenn eine Person mit Recht veröffentlicht.`,
    savedLive: (name: string, slot: string) => `${name}: ${slot} – auf der Seite sichtbar.`,
    weeks: (current: string, next: string) => `Diese Woche: ${current} · Nächste Woche: ${next}`,
  },
  en: {
    slots: { current: "This week", next: "Next week", announce: "Coming soon (no date)", none: "Not scheduled" } as Record<Slot, string>,
    dateLocale: "en-GB",
    loadFailed: "The profiles cannot be loaded. Please try again.",
    offline: "No connection. Please try again.",
    profile: "Profile",
    noName: "No name",
    draftSuffix: " (draft)",
    loading: "Loading profiles …",
    noConnection: (name: string) => `${name}: no connection. Please try again.`,
    conflict: (name: string) => `${name} was changed elsewhere in the meantime. List reloaded – please choose again.`,
    failed: (name: string, reason: string) => `${name}: ${reason}`,
    saveFailed: "Saving is not possible.",
    savedDraft: (name: string, slot: string) => `${name}: saved as a draft (${slot}). It becomes visible when someone with the right publishes it.`,
    savedLive: (name: string, slot: string) => `${name}: ${slot} – visible on the site.`,
    weeks: (current: string, next: string) => `This week: ${current} · Next week: ${next}`,
  },
};

/**
 * Wochenplan im Live-Editor: Profile mit einem Klick dieser oder nächster Woche zuordnen.
 * Wer veröffentlichen darf, bringt die Änderung sofort auf die Seite; sonst entsteht ein Entwurf.
 */
export function WeekPlan({ locale }: { locale: "de" | "en" }) {
  const tx = TEXTS[locale];
  const LABELS = tx.slots;
  const DAY = new Intl.DateTimeFormat(tx.dateLocale, { day: "numeric", month: "numeric", timeZone: "UTC" });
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
      setError(tx.loadFailed);
      return;
    }
    const body = (await response.json()) as { docs: ProfileRow[] };
    setProfiles(body.docs);
  }, [tx]);

  useEffect(() => {
    let active = true;
    void fetch(`${API}/profiles?pagination=false&sort=name`, { credentials: "same-origin" })
      .then(async (response) => {
        if (!active) {
          return;
        }
        if (!response.ok) {
          setError(tx.loadFailed);
          return;
        }
        setProfiles(((await response.json()) as { docs: ProfileRow[] }).docs);
      })
      .catch(() => {
        if (active) {
          setError(tx.offline);
        }
      });
    return () => {
      active = false;
    };
  }, [tx]);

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
        headers: { "content-type": "application/json", "x-einsdrei-locale": locale },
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
      setMessage(tx.noConnection(profile.name ?? tx.profile));
      return;
    }
    const body = (await response.json().catch(() => null)) as { error?: { message?: string; issues?: { path: string; message: string }[] } } | null;
    if (!response.ok) {
      const issue = body?.error?.issues?.[0];
      setMessage(
        response.status === 409
          ? tx.conflict(profile.name ?? tx.profile)
          : tx.failed(profile.name ?? tx.profile, issue ? `${issue.path} – ${issue.message}` : (body?.error?.message ?? tx.saveFailed)),
      );
      await load();
      setChosen(null);
      return;
    }
    setMessage(
      draftOnly
        ? tx.savedDraft(profile.name ?? tx.profile, LABELS[slot])
        : tx.savedLive(profile.name ?? tx.profile, LABELS[slot]),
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
    return <p className="ed-hint">{tx.loading}</p>;
  }
  return (
    <div className="ed-stack">
      <p className="ed-hint">
        {tx.weeks(
          `${DAY.format(new Date(`${week.current.from}T00:00:00Z`))}–${DAY.format(new Date(`${week.current.until}T00:00:00Z`))}`,
          `${DAY.format(new Date(`${week.next.from}T00:00:00Z`))}–${DAY.format(new Date(`${week.next.until}T00:00:00Z`))}`,
        )}
      </p>
      <p className="ed-saved" role="status" aria-live="polite">
        {message}
      </p>
      {profiles.map((profile) => {
        const current = chosen?.id === profile.id ? chosen.slot : slotOf(profile, week);
        return (
          <fieldset key={profile.id} className="ed-fieldset ed-group" disabled={pending === profile.id}>
            <legend className="ed-label">
              {profile.name ?? tx.noName}
              {profile.status === "draft" ? <span className="ed-label__suffix">{tx.draftSuffix}</span> : null}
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
