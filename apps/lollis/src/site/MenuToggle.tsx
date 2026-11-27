"use client";

import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";

/** Menü auf schmalen Bildschirmen: öffnet die Navigation (Escape schliesst). */
export function MenuToggle({ controls, labels }: { controls: string; labels: { open: string; close: string } }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const nav = document.getElementById(controls);
    nav?.toggleAttribute("data-open", open);
    if (!open) {
      return;
    }
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("keydown", close);
    };
  }, [open, controls]);
  return (
    <button
      type="button"
      className="l-icon-button l-menu-toggle"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={open ? labels.close : labels.open}
      onClick={() => {
        setOpen(!open);
      }}
    >
      {open ? <X className="l-icon" aria-hidden /> : <Menu className="l-icon" aria-hidden />}
    </button>
  );
}
