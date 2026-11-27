"use client";

import { useEffect } from "react";

/** Sanftes Einblenden beim Scrollen. Ohne JavaScript oder mit reduzierter Bewegung ist alles sofort sichtbar. */
export function Reveal() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      return;
    }
    const elements = [...document.querySelectorAll<HTMLElement>("[data-reveal]")];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.setAttribute("data-revealed", "");
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    for (const element of elements) {
      // Was schon sichtbar ist, bleibt sichtbar; nur Weiter-unten-Liegendes blendet ein.
      if (element.getBoundingClientRect().top > window.innerHeight) {
        element.setAttribute("data-reveal-pending", "");
        observer.observe(element);
      }
    }
    return () => {
      observer.disconnect();
    };
  }, []);
  return null;
}
