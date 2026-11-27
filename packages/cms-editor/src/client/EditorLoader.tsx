"use client";

import { useEffect, useState, type ComponentType } from "react";
import type { EditorProps } from "./types.js";

/**
 * Lädt den Editor (Code und Stile) erst im Browser nach. Dieser kleine Lader erscheint nur in
 * Seiten für angemeldete Bearbeitende; Besucher erhalten ihn nicht.
 */
export function EditorLoader(props: EditorProps) {
  const [Editor, setEditor] = useState<ComponentType<EditorProps> | null>(null);
  useEffect(() => {
    let active = true;
    void import("./Editor.js").then((module) => {
      if (active) {
        setEditor(() => module.Editor);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  return Editor ? <Editor {...props} /> : null;
}
