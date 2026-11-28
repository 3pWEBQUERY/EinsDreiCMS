"use client";

import "@einsdrei/cms-admin/styles.css";
// Relativ statt über den eigenen Paketnamen: gilt aus src/ und dist/ gleich (src/ wird mit ausgeliefert).
import "../../src/editor.css";
import {
  AdminI18nProvider,
  ConfirmDialog,
  FieldList,
  LoginForm,
  MediaPickerDialog,
  SchedulePanel,
  type MediaDto,
  type ScheduleState,
} from "@einsdrei/cms-admin/client";
import type { BlockConfig, BlocksField, RichTextDocument } from "@einsdrei/cms";
import { ArrowDown, ArrowUp, CalendarClock, Copy, ExternalLink, History, PanelLeft, Pencil, Plus, Settings2, Trash2, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { InlineRich } from "./InlineRich.js";
import { showLive, startPlainEdit, swapImage } from "./inline.js";
import { fieldAt, getAt, labelText, splitBlockPath, withNewIds, type Data } from "./paths.js";
import { DocStore, type DocState, type Issue } from "./store.js";
import { EditorTextContext, editorTexts, useEditorTexts } from "./i18n.js";
import type { EditorProps } from "./types.js";
import { Versions } from "./Versions.js";

/** Kennzeichen im Editor-Code (Browser-Test: Besucher erhalten diesen Code nie). */
export const EDITOR_MARKER = "einsdrei-live-editor";


const MARKED = "[data-ed-field],[data-ed-block],[data-ed-entry]";

type Panel =
  | { kind: "block"; key: string; path: string }
  | { kind: "entry"; key: string }
  | { kind: "versions"; key: string }
  | { kind: "schedule"; key: string }
  | { kind: "tool"; id: string }
  | null;

interface Selection {
  key: string;
  path: string;
}

function selectorFor(key: string, attribute: string, value: string): string {
  return `[data-ed-doc="${CSS.escape(key)}"][${attribute}="${CSS.escape(value)}"]`;
}

/** Der Live-Editor: Leiste, Bearbeiten an Ort und Stelle, Seitenleiste, automatisches Sichern. */
export function Editor({ schema, permissions, canUpload, apiPath, adminPath, user, tools, locale, uiLocale }: EditorProps) {
  const tx = useMemo(() => editorTexts(uiLocale), [uiLocale]);
  const TIME = useMemo(() => new Intl.DateTimeFormat(tx.timeLocale, { timeStyle: "short" }), [tx]);
  const router = useRouter();
  const pathname = usePathname();
  const refresh = useCallback(() => {
    router.refresh();
  }, [router]);
  // Ein Speicher für die ganze Sitzung: Nach `router.refresh()` kommen neue Props (gleiches Schema,
  // neues Objekt) – ein neuer Speicher würde ungesicherte Eingaben und den Speicherstand verwerfen.
  // (Der Router von Next.js bleibt über die Sitzung derselbe.)
  const [store] = useState(() => new DocStore(apiPath, schema, () => { router.refresh(); }, locale?.code, tx));
  /** Wert aus der Seitenleiste ändern und sofort auf der Seite zeigen (gesichert wird im Hintergrund). */
  const changeLive = useCallback(
    (key: string, path: string, value: unknown) => {
      store.change(key, path, value, true);
      const doc = store.get(key);
      if (doc) {
        showLive(doc, path);
      }
    },
    [store],
  );
  const docs = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  const [editing, setEditing] = useState(() => {
    try {
      return sessionStorage.getItem("einsdrei-editing") !== "0";
    } catch {
      return true;
    }
  });
  const [primaryKey, setPrimaryKey] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [rich, setRich] = useState<{ key: string; path: string; label: string; target: HTMLElement } | null>(null);
  const [picker, setPicker] = useState<{ key: string; path: string; target: HTMLElement } | null>(null);
  const [removal, setRemoval] = useState<Selection | null>(null);
  const [notice, setNotice] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [domVersion, setDomVersion] = useState(0);
  const [ready, setReady] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const stopInline = useRef<(() => void) | null>(null);

  // Leiste, Bearbeiten-Modus und Abstand für die Seite.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("ed-live");
    return () => {
      root.classList.remove("ed-live", "ed-live-editing", "ed-live-has-panel");
    };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("ed-live-editing", editing);
    try {
      sessionStorage.setItem("einsdrei-editing", editing ? "1" : "0");
    } catch {
      // ohne Speicher gilt die Wahl bis zum Neuladen
    }
  }, [editing]);
  useEffect(() => {
    document.documentElement.classList.toggle("ed-live-has-panel", panel !== null);
  }, [panel]);

  // Seitenwechsel und Neudarstellung: Haupteintrag finden, Markierungen bedienbar machen.
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setDomVersion((value) => value + 1);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
    };
  }, []);
  useEffect(() => {
    // Nach dem Zeichnen suchen (Seitenwechsel oder Neudarstellung).
    const frame = requestAnimationFrame(() => {
      const primary = document.querySelector<HTMLElement>("[data-ed-primary]");
      const key = primary?.dataset.edDoc ?? null;
      setPrimaryKey(key);
      // Alle Einträge der Seite vorab laden: Bearbeiten geht so auch bei kurz unterbrochener Verbindung.
      const keys = new Set([...document.querySelectorAll<HTMLElement>("[data-ed-doc]")].map((element) => element.dataset.edDoc ?? ""));
      keys.delete("");
      void Promise.all([...keys].map((docKey) => store.load(docKey))).then(() => {
        setReady(true);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [pathname, domVersion, store]);
  useEffect(() => {
    if (!editing) {
      return;
    }
    const elements = [...document.querySelectorAll<HTMLElement>(MARKED)].filter((element) => !element.closest(".ed-live-ui"));
    for (const element of elements) {
      if (!element.hasAttribute("tabindex")) {
        element.setAttribute("tabindex", "0");
        element.setAttribute("data-ed-focus", "");
      }
      if (!element.hasAttribute("aria-label") && !element.hasAttribute("data-ed-label-set")) {
        const label = element.hasAttribute("data-ed-field")
          ? tx.editField(element.dataset.edField ?? "")
          : element.hasAttribute("data-ed-block")
            ? tx.editBlock
            : tx.editField(element.dataset.edLabel ?? tx.entry);
        element.setAttribute("aria-description", label);
        element.setAttribute("data-ed-label-set", "");
      }
    }
    return () => {
      for (const element of document.querySelectorAll<HTMLElement>("[data-ed-focus]")) {
        element.removeAttribute("tabindex");
        element.removeAttribute("data-ed-focus");
      }
      for (const element of document.querySelectorAll<HTMLElement>("[data-ed-label-set]")) {
        element.removeAttribute("aria-description");
        element.removeAttribute("data-ed-label-set");
      }
    };
  }, [editing, domVersion, tx]);

  // Ungespeicherte Änderungen beim Verlassen der Seite; Verbindung zurück → erneut senden.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (store.hasUnsaved()) {
        event.preventDefault();
      }
    };
    const online = () => {
      store.retryAll();
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("online", online);
    };
  }, [store]);

  const openPanel = useCallback((next: Panel) => {
    if (document.activeElement instanceof HTMLElement && !panelRef.current?.contains(document.activeElement)) {
      returnFocus.current = document.activeElement;
    }
    setPanel(next);
    requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>("h2")?.focus());
  }, [setPanel]);

  const closePanel = useCallback(() => {
    setPanel(null);
    returnFocus.current?.focus();
  }, [setPanel]);

  /** Ein markiertes Element bearbeiten (Klick oder Enter). */
  const activate = useCallback(
    async (element: HTMLElement) => {
      const key = element.dataset.edDoc;
      if (!key) {
        return;
      }
      const doc = await store.load(key);
      if (!doc) {
        setNotice({ kind: "error", text: tx.loadFailed });
        return;
      }
      if (!permissions[doc.schema.slug]?.update) {
        setNotice({ kind: "error", text: tx.noRight });
        return;
      }
      const blockElement = element.closest<HTMLElement>("[data-ed-block]");
      const blockPath = blockElement?.dataset.edDoc === key ? blockElement.dataset.edBlock : undefined;
      if (blockPath) {
        setSelected({ key, path: blockPath });
      }
      const path = element.dataset.edField;
      if (path) {
        const info = fieldAt(doc.schema, doc.data, path);
        if (info?.field.type === "text") {
          stopInline.current?.();
          returnFocus.current = element;
          stopInline.current = startPlainEdit(element, {
            multiline: false,
            onInput: (text) => {
              store.change(key, path, text === "" ? null : text, false);
            },
            onEnd: () => {
              stopInline.current = null;
            },
          });
          return;
        }
        if (info?.field.type === "richText") {
          returnFocus.current = element;
          setRich({ key, path, label: info.label, target: element });
          return;
        }
        if (info?.field.type === "image") {
          returnFocus.current = element;
          setPicker({ key, path, target: element });
          return;
        }
      }
      if (blockPath) {
        openPanel({ kind: "block", key, path: blockPath });
        return;
      }
      openPanel({ kind: "entry", key });
    },
    [store, permissions, openPanel, tx],
  );

  // Klicks und Tastatur im Bearbeiten-Modus: Links in markierten Bereichen führen nicht weg.
  useEffect(() => {
    if (!editing) {
      return;
    }
    const findTarget = (event: Event): HTMLElement | null => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target.closest(".ed-live-ui, .ed-live-rich, [data-ed-editing]")) {
        return null;
      }
      return target.closest<HTMLElement>(MARKED);
    };
    const click = (event: MouseEvent) => {
      const target = findTarget(event);
      if (!target) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      void activate(target);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") {
        return;
      }
      const target = event.target instanceof HTMLElement && event.target.matches(MARKED) ? event.target : null;
      if (!target || target.hasAttribute("data-ed-editing") || target.closest(".ed-live-ui")) {
        return;
      }
      // Dieselbe Taste darf das Feld nicht erreichen: Enter beendet dort das Bearbeiten gleich wieder.
      event.preventDefault();
      event.stopPropagation();
      void activate(target);
    };
    document.addEventListener("click", click, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("click", click, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [editing, activate]);

  // Ausgewählter Block: sichtbar markieren.
  useEffect(() => {
    if (!selected) {
      return;
    }
    const element = document.querySelector<HTMLElement>(selectorFor(selected.key, "data-ed-block", selected.path));
    element?.setAttribute("data-ed-selected", "");
    return () => {
      element?.removeAttribute("data-ed-selected");
    };
  }, [selected, domVersion]);

  const blocksArea = (doc: DocState, path: string): { field: BlocksField; items: Data[]; index: number; area: string } | null => {
    const { area, index } = splitBlockPath(path);
    const info = fieldAt(doc.schema, doc.data, area);
    if (info?.field.type !== "blocks") {
      return null;
    }
    const items = (getAt(doc.data, area) as Data[] | undefined) ?? [];
    return { field: info.field, items, index, area };
  };

  const moveBlock = (selection: Selection, offset: number) => {
    const doc = docs.get(selection.key);
    const found = doc ? blocksArea(doc, selection.path) : null;
    if (!found) {
      return;
    }
    const target = found.index + offset;
    if (target < 0 || target >= found.items.length) {
      return;
    }
    const next = [...found.items];
    const [item] = next.splice(found.index, 1);
    if (item) {
      next.splice(target, 0, item);
    }
    store.change(selection.key, found.area, next, true, { immediate: true });
    const path = `${found.area}.${String(target)}`;
    setSelected({ key: selection.key, path });
    if (panel?.kind === "block") {
      setPanel({ kind: "block", key: selection.key, path });
    }
  };

  const duplicateBlock = (selection: Selection) => {
    const doc = docs.get(selection.key);
    const found = doc ? blocksArea(doc, selection.path) : null;
    const item = found?.items[found.index];
    if (!found || !item) {
      return;
    }
    const next = [...found.items];
    next.splice(found.index + 1, 0, withNewIds(item) as Data);
    store.change(selection.key, found.area, next, true, { immediate: true });
    setSelected({ key: selection.key, path: `${found.area}.${String(found.index + 1)}` });
    setNotice({ kind: "success", text: tx.duplicated });
  };

  const removeBlock = (selection: Selection) => {
    const doc = docs.get(selection.key);
    const found = doc ? blocksArea(doc, selection.path) : null;
    if (!found) {
      return;
    }
    // Sofort ausblenden; die Seite wird gleich nach dem Sichern neu dargestellt.
    document.querySelector<HTMLElement>(selectorFor(selection.key, "data-ed-block", selection.path))?.setAttribute("data-ed-hidden", "");
    store.change(
      selection.key,
      found.area,
      found.items.filter((_, position) => position !== found.index),
      true,
      { immediate: true },
    );
    setSelected(null);
    setRemoval(null);
    if (panel?.kind === "block") {
      setPanel(null);
    }
    setNotice({ kind: "success", text: tx.removed });
  };

  const addBlock = (selection: Selection, block: BlockConfig) => {
    const doc = docs.get(selection.key);
    const found = doc ? blocksArea(doc, selection.path) : null;
    if (!found) {
      return;
    }
    const next = [...found.items];
    next.splice(found.index + 1, 0, { id: crypto.randomUUID(), type: block.slug, version: block.version });
    store.change(selection.key, found.area, next, true, { immediate: true });
    const path = `${found.area}.${String(found.index + 1)}`;
    setSelected({ key: selection.key, path });
    openPanel({ kind: "block", key: selection.key, path });
  };

  // Gesamtzustand für die Leiste.
  const all = [...docs.values()];
  const primary = primaryKey ? docs.get(primaryKey) : undefined;
  const worst = (["conflict", "session", "invalid", "offline", "error", "saving", "pending"] as const).find((state) =>
    all.some((doc) => doc.state === state),
  );
  const lastSaved = all.reduce<Date | null>((latest, doc) => (doc.savedAt && (!latest || doc.savedAt > latest) ? doc.savedAt : latest), null);
  const invalidDoc = all.find((doc) => doc.state === "invalid");
  const conflictDoc = all.find((doc) => doc.state === "conflict");
  const sessionLost = all.some((doc) => doc.state === "session");
  const publishable = all.filter(
    (doc) => permissions[doc.schema.slug]?.publish && doc.schema.drafts && (doc.touched || doc.hasDraft || (doc.key === primaryKey && doc.status === "draft")),
  );

  const statusText = (() => {
    switch (worst) {
      case "conflict":
        return tx.statusConflict;
      case "session":
        return tx.statusSession;
      case "invalid":
        return tx.statusInvalid;
      case "offline":
        return tx.statusOffline;
      case "error":
        return all.find((doc) => doc.state === "error")?.message ?? tx.statusError;
      case "saving":
        return tx.statusSaving;
      case "pending":
        return tx.statusPending;
      default:
        if (lastSaved) {
          return tx.statusSaved(TIME.format(lastSaved));
        }
        if (!primary) {
          return tx.statusReady;
        }
        return primary.status === "published" ? (primary.hasDraft ? tx.statusPublishedDraft : tx.statusPublished) : tx.statusDraft;
    }
  })();

  const issueTargets = invalidDoc ? invalidDoc.issues : [];

  const publish = async () => {
    setPublishing(true);
    setNotice(null);
    const result = await store.publish(publishable.map((doc) => doc.key));
    setPublishing(false);
    setNotice(result.ok ? { kind: "success", text: tx.publishedAt(TIME.format(new Date())) } : { kind: "error", text: result.message ?? tx.publishFailed });
  };

  const panelDoc = panel && panel.kind !== "tool" ? docs.get(panel.key) : undefined;
  const selectedDoc = selected ? docs.get(selected.key) : undefined;
  const selectedArea = selected && selectedDoc ? blocksArea(selectedDoc, selected.path) : null;

  return (
    <AdminI18nProvider locale={uiLocale}>
    <EditorTextContext.Provider value={tx}>
    <div className="ed-live-ui" data-editor={EDITOR_MARKER} data-ready={ready ? "true" : undefined}>
      {/* Eigener Bereich statt <header>: Die Seite hat bereits eine Kopfzeile (nur ein «banner» pro Seite). */}
      <section className="ed-live-bar" aria-label={tx.barLabel}>
        <span className="ed-live-bar__title">{tx.barLabel}</span>
        {locale ? (
          <span className="ed-live-bar__locale" title={tx.pageLanguage(locale.label)}>
            <span aria-hidden>{locale.code.toUpperCase()}</span>
            <span className="ed-sr-only">{tx.languageShort(locale.label)}</span>
          </span>
        ) : null}
        <p className={`ed-live-bar__status ed-live-bar__status--${worst ?? "saved"}`} role="status" aria-live="polite">
          {statusText}
        </p>
        {worst === "offline" ? (
          <button type="button" className="ed-button ed-button--ghost" onClick={() => { store.retryAll(); }}>
            {tx.retry}
          </button>
        ) : null}
        {invalidDoc && issueTargets[0] ? (
          <button
            type="button"
            className="ed-button ed-button--ghost"
            onClick={() => {
              const issue = issueTargets[0];
              if (!issue) {
                return;
              }
              const inline = document.querySelector<HTMLElement>(selectorFor(invalidDoc.key, "data-ed-field", issue.path));
              if (inline) {
                inline.scrollIntoView({ block: "center" });
                inline.focus();
                return;
              }
              const block = /^(.+?\.\d+)\./.exec(issue.path)?.[1];
              openPanel(block ? { kind: "block", key: invalidDoc.key, path: block } : { kind: "entry", key: invalidDoc.key });
            }}
          >
            {tx.toField}
          </button>
        ) : null}
        <div className="ed-live-bar__actions">
          <button
            type="button"
            className="ed-button ed-button--ghost"
            aria-pressed={editing}
            onClick={() => {
              setEditing(!editing);
              if (editing) {
                setPanel(null);
                setSelected(null);
              }
            }}
          >
            <Pencil className="ed-icon" aria-hidden />
            {tx.edit}
          </button>
          {primary ? (
            <button type="button" className="ed-button ed-button--ghost" onClick={() => { openPanel({ kind: "entry", key: primary.key }); }}>
              <Settings2 className="ed-icon" aria-hidden />
              {primary.schema.label}
            </button>
          ) : null}
          {primary?.schema.drafts ? (
            <button type="button" className="ed-button ed-button--ghost" onClick={() => { openPanel({ kind: "versions", key: primary.key }); }}>
              <History className="ed-icon" aria-hidden />
              {tx.versions}
            </button>
          ) : null}
          {primary?.schema.drafts && permissions[primary.schema.slug]?.publish ? (
            <button type="button" className="ed-button ed-button--ghost" onClick={() => { openPanel({ kind: "schedule", key: primary.key }); }}>
              <CalendarClock className="ed-icon" aria-hidden />
              {tx.schedule}
            </button>
          ) : null}
          {tools.map((tool) => (
            <button key={tool.id} type="button" className="ed-button ed-button--ghost" onClick={() => { openPanel({ kind: "tool", id: tool.id }); }}>
              <PanelLeft className="ed-icon" aria-hidden />
              {tool.label}
            </button>
          ))}
          <button type="button" className="ed-button" onClick={() => void store.flush()} disabled={worst === "saving"}>
            {tx.save}
          </button>
          {publishable.length > 0 ? (
            <button type="button" className="ed-button ed-button--primary" onClick={() => void publish()} disabled={publishing}>
              {publishing ? tx.publishing : tx.publish}
            </button>
          ) : null}
          <a className="ed-button ed-button--ghost" href={adminPath} title={tx.admin(user.name)}>
            <ExternalLink className="ed-icon" aria-hidden />
            Verwaltung
          </a>
        </div>
      </section>

      {notice ? (
        <div className={`ed-live-notice ed-live-notice--${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
          <span>{notice.text}</span>
          <button type="button" className="ed-icon-button" aria-label={tx.closeNotice} onClick={() => { setNotice(null); }}>
            <X className="ed-icon" aria-hidden />
          </button>
        </div>
      ) : null}

      {editing && selected && selectedArea ? (
        <BlockChip
          selection={selected}
          domVersion={domVersion}
          blocks={selectedArea.field.blocks}
          count={selectedArea.items.length}
          label={(() => {
            const doc = docs.get(selected.key);
            const found = doc ? blocksArea(doc, selected.path) : null;
            const item = found?.items[found.index];
            const block = found?.field.blocks.find((candidate) => candidate.slug === item?.type);
            return labelText(block?.label) ?? block?.slug ?? tx.block;
          })()}
          onSettings={() => { openPanel({ kind: "block", key: selected.key, path: selected.path }); }}
          onMove={(offset) => { moveBlock(selected, offset); }}
          onDuplicate={() => { duplicateBlock(selected); }}
          onRemove={() => { setRemoval(selected); }}
          onAdd={(block) => { addBlock(selected, block); }}
        />
      ) : null}

      {issueTargets.length > 0 && invalidDoc ? <IssueBubbles doc={invalidDoc} issues={issueTargets} domVersion={domVersion} /> : null}

      {panel ? (
        <aside className="ed-live-panel" ref={panelRef} aria-labelledby="ed-live-panel-title">
          <div className="ed-live-panel__head">
            <h2 className="ed-live-panel__title" id="ed-live-panel-title" tabIndex={-1}>
              {panel.kind === "tool"
                ? (tools.find((tool) => tool.id === panel.id)?.label ?? tx.tool)
                : panel.kind === "versions"
                  ? tx.versions
                  : panel.kind === "schedule"
                    ? tx.schedule
                  : panel.kind === "block"
                    ? tx.blockNumber(splitBlockPath(panel.path).index + 1)
                    : (panelDoc?.schema.label ?? tx.entry)}
            </h2>
            <button type="button" className="ed-icon-button" aria-label={tx.closePanel} onClick={closePanel}>
              <X className="ed-icon" aria-hidden />
            </button>
          </div>
          <div className="ed-live-panel__body">
            {panel.kind === "tool" ? tools.find((tool) => tool.id === panel.id)?.panel : null}
            {panel.kind === "versions" && panelDoc ? (
              <Versions
                endpoint={store.endpoint(panelDoc.key)}
                canRestore={Boolean(permissions[panelDoc.schema.slug]?.update)}
                onRestored={async (number) => {
                  await store.load(panelDoc.key, true);
                  refresh();
                  setNotice({ kind: "success", text: tx.restored(number) });
                }}
                beforeRestore={() => store.flush()}
              />
            ) : null}
            {panel.kind === "schedule" && panelDoc ? (
              <ScheduleLoader endpoint={store.endpoint(panelDoc.key)} locale={locale?.code} flush={() => store.flush()} />
            ) : null}
            {panel.kind === "entry" && panelDoc ? (
              <FieldList
                fields={panelDoc.schema.fields}
                data={panelDoc.data}
                pathPrefix=""
                ctx={{
                  issues: panelDoc.issues,
                  readOnly: !permissions[panelDoc.schema.slug]?.update,
                  relationOptions: {},
                  drafts: panelDoc.schema.drafts,
                  apiPath,
                  canUpload,
                }}
                onChange={(next) => {
                  for (const [name, value] of Object.entries(next)) {
                    if (JSON.stringify(value) !== JSON.stringify(panelDoc.data[name])) {
                      changeLive(panelDoc.key, name, value);
                    }
                  }
                }}
              />
            ) : null}
            {panel.kind === "block" && panelDoc ? (
              <BlockPanel
                doc={panelDoc}
                path={panel.path}
                readOnly={!permissions[panelDoc.schema.slug]?.update}
                apiPath={apiPath}
                canUpload={canUpload}
                onChange={(value) => { changeLive(panelDoc.key, panel.path, value); }}
                onMove={(offset) => { moveBlock({ key: panelDoc.key, path: panel.path }, offset); }}
                onDuplicate={() => { duplicateBlock({ key: panelDoc.key, path: panel.path }); }}
                onRemove={() => { setRemoval({ key: panelDoc.key, path: panel.path }); }}
              />
            ) : null}
          </div>
        </aside>
      ) : null}

      {rich ? (
        <InlineRich
          target={rich.target}
          label={rich.label}
          value={(getAt(docs.get(rich.key)?.data, rich.path) as RichTextDocument | null | undefined) ?? null}
          onChange={(value) => { store.change(rich.key, rich.path, value, true); }}
          onEnd={() => {
            setRich(null);
            void store.save(rich.key);
          }}
        />
      ) : null}

      {picker ? (
        <MediaPickerDialog
          apiPath={apiPath}
          canUpload={canUpload}
          onSelect={(item: MediaDto) => {
            swapImage(picker.target, item);
            store.change(picker.key, picker.path, item, true);
            setPicker(null);
            requestAnimationFrame(() => returnFocus.current?.focus());
          }}
          onClose={() => {
            setPicker(null);
            requestAnimationFrame(() => returnFocus.current?.focus());
          }}
        />
      ) : null}

      <ConfirmDialog
        open={removal !== null}
        title={tx.removeTitle}
        confirmLabel={tx.removeConfirm}
        danger
        onConfirm={() => {
          if (removal) {
            removeBlock(removal);
          }
        }}
        onCancel={() => { setRemoval(null); }}
      >
        <p>{tx.removeText}</p>
      </ConfirmDialog>

      {conflictDoc?.conflict ? (
        <ConflictDialog
          doc={conflictDoc}
          onMine={() => void store.resolveConflict(conflictDoc.key, "mine")}
          onTheirs={() => void store.resolveConflict(conflictDoc.key, "theirs")}
        />
      ) : null}

      {sessionLost ? (
        <Modal title={tx.reloginTitle}>
          <p className="ed-live-modal__text">{tx.reloginText}</p>
          <LoginForm
            apiPath={apiPath}
            email={user.email}
            onSuccess={() => {
              store.retryAll();
            }}
          />
        </Modal>
      ) : null}
    </div>
    </EditorTextContext.Provider>
    </AdminI18nProvider>
  );
}

/** Kleine Leiste am ausgewählten Block: Einstellungen, verschieben, duplizieren, entfernen, hinzufügen. */
function BlockChip({
  selection,
  domVersion,
  blocks,
  count,
  label,
  onSettings,
  onMove,
  onDuplicate,
  onRemove,
  onAdd,
}: {
  selection: Selection;
  domVersion: number;
  blocks: readonly BlockConfig[];
  count: number;
  label: string;
  onSettings: () => void;
  onMove: (offset: number) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onAdd: (block: BlockConfig) => void;
}) {
  const tx = useEditorTexts();
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [adding, setAdding] = useState(false);
  const index = splitBlockPath(selection.path).index;
  useEffect(() => {
    const element = document.querySelector<HTMLElement>(selectorFor(selection.key, "data-ed-block", selection.path));
    let frame = 0;
    const update = () => {
      if (!element) {
        setPosition(null);
        return;
      }
      const rect = element.getBoundingClientRect();
      // Im sichtbaren Bereich halten, solange ein Teil des Blocks zu sehen ist.
      const top = Math.min(Math.max(rect.top, 56), rect.bottom - 48, window.innerHeight - 56) + 8;
      setPosition({ top, left: Math.max(rect.left, 0) + 8 });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    // Nach Verschieben oder Hinzufügen dem Block folgen, falls er aus dem Bild gerutscht ist.
    if (element) {
      const rect = element.getBoundingClientRect();
      if (rect.bottom < 56 || rect.top > window.innerHeight - 56) {
        element.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
    }
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [selection, domVersion]);
  if (!position) {
    return null;
  }
  const action = (name: string, run: () => void, icon: ReactNode, disabled = false) => (
    <button type="button" className="ed-icon-button" aria-label={`${label}: ${name}`} title={name} onClick={run} disabled={disabled}>
      {icon}
    </button>
  );
  return (
    <div className="ed-live-chip" role="toolbar" aria-label={tx.chip(index + 1, label)} style={{ top: position.top, left: position.left }}>
      <span className="ed-live-chip__label">{label}</span>
      {action(tx.settings, onSettings, <Settings2 className="ed-icon" aria-hidden />)}
      {action(tx.moveUp, () => { onMove(-1); }, <ArrowUp className="ed-icon" aria-hidden />, index === 0)}
      {action(tx.moveDown, () => { onMove(1); }, <ArrowDown className="ed-icon" aria-hidden />, index >= count - 1)}
      {action(tx.duplicate, onDuplicate, <Copy className="ed-icon" aria-hidden />)}
      {action(tx.remove, onRemove, <Trash2 className="ed-icon" aria-hidden />)}
      <span className="ed-live-chip__add">
        {action(tx.addAfter, () => { setAdding(!adding); }, <Plus className="ed-icon" aria-hidden />)}
        {adding ? (
          <ul className="ed-live-menu" aria-label={tx.chooseBlock}>
            {blocks.map((block) => (
              <li key={block.slug}>
                <button
                  type="button"
                  className="ed-live-menu__item"
                  onClick={() => {
                    setAdding(false);
                    onAdd(block);
                  }}
                >
                  {labelText(block.label) ?? block.slug}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </span>
    </div>
  );
}

function BlockPanel({
  doc,
  path,
  readOnly,
  apiPath,
  canUpload,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
}: {
  doc: DocState;
  path: string;
  readOnly: boolean;
  apiPath: string;
  canUpload: boolean;
  onChange: (value: Data) => void;
  onMove: (offset: number) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const tx = useEditorTexts();
  const { area, index } = splitBlockPath(path);
  const items = (getAt(doc.data, area) as Data[] | undefined) ?? [];
  const item = items[index];
  const info = fieldAt(doc.schema, doc.data, area);
  const block = info?.field.type === "blocks" ? info.field.blocks.find((candidate) => candidate.slug === item?.type) : undefined;
  if (!item || !block) {
    return <p className="ed-hint">{tx.blockGone}</p>;
  }
  return (
    <div className="ed-live-block">
      <p className="ed-live-block__type">{labelText(block.label) ?? block.slug}</p>
      {readOnly ? null : (
        <div className="ed-button-row">
          <button type="button" className="ed-button ed-button--ghost" onClick={() => { onMove(-1); }} disabled={index === 0}>
            <ArrowUp className="ed-icon" aria-hidden />
            Nach oben
          </button>
          <button type="button" className="ed-button ed-button--ghost" onClick={() => { onMove(1); }} disabled={index >= items.length - 1}>
            <ArrowDown className="ed-icon" aria-hidden />
            Nach unten
          </button>
          <button type="button" className="ed-button ed-button--ghost" onClick={onDuplicate}>
            <Copy className="ed-icon" aria-hidden />
            Duplizieren
          </button>
          <button type="button" className="ed-button ed-button--ghost" onClick={onRemove}>
            <Trash2 className="ed-icon" aria-hidden />
            Entfernen
          </button>
        </div>
      )}
      <FieldList
        fields={block.fields}
        data={item}
        pathPrefix={`${path}.`}
        ctx={{ issues: doc.issues, readOnly, relationOptions: {}, drafts: doc.schema.drafts, apiPath, canUpload }}
        onChange={(next) => { onChange(next); }}
      />
    </div>
  );
}

/** Fehler direkt am Feld auf der Seite. */
function IssueBubbles({ doc, issues, domVersion }: { doc: DocState; issues: Issue[]; domVersion: number }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const update = () => {
      setTick((value) => value + 1);
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  useEffect(() => {
    const marked: HTMLElement[] = [];
    issues.forEach((issue, index) => {
      const element = document.querySelector<HTMLElement>(selectorFor(doc.key, "data-ed-field", issue.path));
      if (element) {
        element.setAttribute("aria-invalid", "true");
        element.setAttribute("aria-errormessage", `ed-live-issue-${String(index)}`);
        marked.push(element);
      }
    });
    return () => {
      for (const element of marked) {
        element.removeAttribute("aria-invalid");
        element.removeAttribute("aria-errormessage");
      }
    };
  }, [doc.key, issues, domVersion]);
  return (
    <>
      {issues.map((issue, index) => {
        const element = document.querySelector<HTMLElement>(selectorFor(doc.key, "data-ed-field", issue.path));
        if (!element) {
          return null;
        }
        const rect = element.getBoundingClientRect();
        return (
          <p key={`${issue.path}-${issue.message}`} id={`ed-live-issue-${String(index)}`} className="ed-live-issue" role="alert" style={{ top: rect.bottom + 6, left: Math.max(8, rect.left) }}>
            {issue.message}
          </p>
        );
      })}
    </>
  );
}

function Modal({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    return () => {
      dialog?.close();
    };
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className="ed-dialog ed-live-modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
      }}
    >
      <h2 className="ed-dialog__title" id={titleId}>
        {title}
      </h2>
      {children}
    </dialog>,
    document.body,
  );
}

function ConflictDialog({ doc, onMine, onTheirs }: { doc: DocState; onMine: () => void; onTheirs: () => void }) {
  const tx = useEditorTexts();
  const TIME = new Intl.DateTimeFormat(tx.timeLocale, { timeStyle: "short" });
  const conflict = doc.conflict;
  if (!conflict) {
    return null;
  }
  const who = conflict.updatedBy ?? tx.someoneElse;
  return (
    <Modal title={tx.conflictTitle}>
      <p className="ed-live-modal__text">
        {tx.conflictText(who, doc.schema.label, TIME.format(new Date(conflict.updatedAt)))}
      </p>
      <div className="ed-dialog__actions">
        <button type="button" className="ed-button" onClick={onTheirs}>
          {tx.conflictReload}
        </button>
        <button type="button" className="ed-button ed-button--primary" onClick={onMine} autoFocus>
          {tx.conflictKeep}
        </button>
      </div>
    </Modal>
  );
}

/** Lädt die geplante Veröffentlichung des Eintrags und zeigt das Formular zum Planen. */
function ScheduleLoader({ endpoint, locale, flush }: { endpoint: string; locale: string | undefined; flush: () => Promise<boolean> }) {
  const [initial, setInitial] = useState<ScheduleState | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    const query = locale ? `?${new URLSearchParams({ locale }).toString()}` : "";
    void fetch(`${endpoint}/schedule${query}`, { credentials: "same-origin" })
      .then(async (response) => (response.ok ? ((await response.json()) as ScheduleState | null) : null))
      .catch(() => null)
      .then((value) => {
        if (active) {
          setInitial(value);
        }
      });
    return () => {
      active = false;
    };
  }, [endpoint, locale]);
  if (initial === undefined) {
    return null;
  }
  return <SchedulePanel endpoint={endpoint} locale={locale} initial={initial} dirty={false} beforeSubmit={flush} heading={false} />;
}
