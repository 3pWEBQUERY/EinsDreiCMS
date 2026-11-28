import { useCallback, useEffect, useRef, type RefObject } from "react";

/**
 * Fokus auf eine Meldung erst setzen, wenn sie gezeichnet ist. `requestAnimationFrame` allein reicht nicht:
 * Unter Last zeichnet React die neue Meldung erst danach, und der Fokus ginge ins Leere.
 */
export function useFocusAfterRender(): (target: RefObject<HTMLElement | null>) => void {
  const pending = useRef<RefObject<HTMLElement | null> | null>(null);
  useEffect(() => {
    const target = pending.current;
    if (target?.current) {
      pending.current = null;
      target.current.focus();
    }
  });
  return useCallback((target: RefObject<HTMLElement | null>) => {
    pending.current = target;
    // Falls sich nichts neu zeichnet (gleiche Meldung erneut), fokussiert der nächste Frame.
    requestAnimationFrame(() => {
      if (pending.current === target && target.current) {
        pending.current = null;
        target.current.focus();
      }
    });
  }, []);
}
