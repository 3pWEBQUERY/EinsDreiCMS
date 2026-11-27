"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Knöpfe «vorheriges/nächstes Bild» für die Galerie zum Wischen. Die Galerie selbst ist eine
 * scrollbare Liste (Wischen, Trackpad, Pfeiltasten); ohne JavaScript bleibt sie bedienbar.
 */
interface Labels {
  previous: string;
  next: string;
  /** Mit Platzhaltern {index} und {count}. */
  position: string;
}

export function GalleryControls({ trackId, count, labels }: { trackId: string; count: number; labels: Labels }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const track = document.getElementById(trackId);
    if (!track) {
      return;
    }
    const update = () => {
      const width = track.clientWidth || 1;
      setIndex(Math.min(count - 1, Math.round(track.scrollLeft / width)));
    };
    track.addEventListener("scroll", update, { passive: true });
    return () => {
      track.removeEventListener("scroll", update);
    };
  }, [trackId, count]);

  const go = (next: number) => {
    const track = document.getElementById(trackId);
    const target = Math.max(0, Math.min(count - 1, next));
    track?.scrollTo({ left: target * track.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setIndex(target);
  };

  if (count < 2) {
    return null;
  }
  return (
    <div className="l-gallery-controls">
      <button type="button" className="l-icon-button" aria-controls={trackId} aria-label={labels.previous} disabled={index === 0} onClick={() => { go(index - 1); }}>
        <ChevronLeft className="l-icon" aria-hidden />
      </button>
      <span className="l-gallery-controls__count" aria-live="polite">{labels.position.replace("{index}", String(index + 1)).replace("{count}", String(count))}</span>
      <button type="button" className="l-icon-button" aria-controls={trackId} aria-label={labels.next} disabled={index === count - 1} onClick={() => { go(index + 1); }}>
        <ChevronRight className="l-icon" aria-hidden />
      </button>
    </div>
  );
}
