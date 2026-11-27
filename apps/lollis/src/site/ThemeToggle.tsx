"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function subscribe(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => {
    observer.disconnect();
  };
}

/** Umschalter Hell/Dunkel. Die Wahl bleibt im localStorage gespeichert. */
export function ThemeToggle({ labels }: { labels: { light: string; dark: string; lightShort: string; darkShort: string } }) {
  // Auf dem Server ist das Thema unbekannt: dort rendert der Knopf neutral («dark»), im Browser stimmt er sofort.
  const theme = useSyncExternalStore(subscribe, currentTheme, (): Theme => "dark");
  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="l-icon-button"
      aria-label={next === "light" ? labels.light : labels.dark}
      title={next === "light" ? labels.lightShort : labels.darkShort}
      onClick={() => {
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem("lollis-theme", next);
        } catch {
          // Ohne Speicher (z. B. privater Modus) gilt die Wahl bis zum Neuladen.
        }
      }}
    >
      {theme === "dark" ? <Sun className="l-icon" aria-hidden /> : <Moon className="l-icon" aria-hidden />}
    </button>
  );
}

/** Setzt das Thema vor dem ersten Zeichnen (Inline im <head>). */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("lollis-theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}document.documentElement.dataset.theme=t}catch(e){}`;
