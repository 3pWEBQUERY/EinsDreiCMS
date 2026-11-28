"use client";

import { Check, ChevronDown, Globe } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

export interface LanguageOption {
  code: string;
  label: string;
  href: string;
  /** BCP-47 für `lang`/`hrefLang`, z. B. «fr-CH». */
  lang: string;
}

/**
 * Sprachwahl als Knopf mit aufklappender Liste (Muster «Disclosure» für Navigation, keine ARIA-Menüs).
 * Escape schliesst und gibt den Fokus an den Knopf zurück; ein Klick daneben oder Fokus ausserhalb schliesst ebenfalls.
 */
export function LanguageMenu({ current, options, label }: { current: string; options: LanguageOption[]; label: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const active = options.find((option) => option.code === current);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <nav
      ref={root}
      className="l-langs"
      aria-label={label}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={button}
        type="button"
        className="l-langs__button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <Globe className="l-icon" aria-hidden />
        {/* Vorgelesen «Sprache: DE – Deutsch»; das sichtbare Kürzel steckt im Namen. */}
        <span className="l-sr-only">{`${label}: `}</span>
        {current.toUpperCase()}
        {active ? <span className="l-sr-only">{` – ${active.label}`}</span> : null}
        <ChevronDown className="l-icon l-langs__chevron" aria-hidden />
      </button>
      <ul className="l-langs__list" id={listId} hidden={!open}>
        {options.map((option) => (
          <li key={option.code}>
            <a
              className="l-langs__link"
              href={option.href}
              hrefLang={option.lang}
              lang={option.lang}
              aria-current={option.code === current ? "true" : undefined}
            >
              <span className="l-langs__code" aria-hidden>
                {option.code.toUpperCase()}
              </span>
              {option.label}
              {option.code === current ? <Check className="l-icon l-langs__check" aria-hidden /> : null}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
