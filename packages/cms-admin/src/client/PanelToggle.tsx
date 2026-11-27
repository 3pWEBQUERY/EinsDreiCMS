"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";

const STORAGE_KEY = "einsdrei:panel";
const EVENT = "einsdrei:panel";
const WIDE_QUERY = "(min-width: 768px)";

type PanelState = "auto" | "open" | "closed";

function readStored(): PanelState {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === "open" || stored === "closed" ? stored : "auto";
  } catch {
    return "auto";
  }
}

function store(state: PanelState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, state);
  } catch {
    // Ohne Speicher (privates Fenster) gilt der Zustand nur bis zum Neuladen.
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(WIDE_QUERY);
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  query.addEventListener("change", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
    query.removeEventListener("change", onChange);
  };
}

/** Gemeinsamer Zustand des Seitenpanels für Rail-Knopf und Schliessen-Knopf. */
function usePanel(controls: string): { expanded: boolean } {
  const state = useSyncExternalStore(subscribe, readStored, () => "auto" as const);
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE_QUERY).matches, () => false);

  useEffect(() => {
    document.getElementById(controls)?.closest(".ed-app")?.setAttribute("data-panel", state);
  }, [state, controls]);

  return { expanded: state === "open" || (state === "auto" && wide) };
}

interface Props {
  label: string;
  controls: string;
  /** `toggle`: Knopf in der Icon-Leiste. `close`: Schliessen im Panel. */
  variant?: "toggle" | "close";
  children: ReactNode;
}

/**
 * Klappt das Seitenpanel ein und aus; der Zustand wird im Browser gemerkt.
 * Ohne Angabe ist das Panel auf grossen Bildschirmen offen und auf dem Handy zu.
 */
export function PanelToggle({ label, controls, variant = "toggle", children }: Props) {
  const { expanded } = usePanel(controls);
  if (variant === "close") {
    return (
      <button
        type="button"
        className="ed-icon-button"
        aria-label={label}
        title={label}
        aria-controls={controls}
        onClick={() => {
          store("closed");
          document.querySelector<HTMLButtonElement>(".ed-rail__button")?.focus();
        }}
      >
        {children}
      </button>
    );
  }
  return (
    <button
      type="button"
      className="ed-rail__button"
      aria-label={label}
      title={label}
      aria-controls={controls}
      aria-expanded={expanded}
      onClick={() => {
        store(expanded ? "closed" : "open");
      }}
    >
      {children}
    </button>
  );
}
