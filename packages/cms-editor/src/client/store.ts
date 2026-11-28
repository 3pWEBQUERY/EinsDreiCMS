/**
 * Arbeitsstand aller Einträge, die auf der Seite bearbeitet werden. Änderungen gelten sofort im
 * Browser und werden im Hintergrund gesichert (als Entwurf). Der Server prüft jede Speicherung
 * gegen Schema, Rechte und Versionsstand.
 */
import type { EditorTexts } from "./i18n.js";
import type { ClientEntitySchema } from "@einsdrei/cms";
import { setAt, topField, type Data } from "./paths.js";

export type SaveState = "saved" | "pending" | "saving" | "offline" | "invalid" | "session" | "conflict" | "error";

export interface Issue {
  path: string;
  message: string;
}

export interface DocState {
  key: string;
  schema: ClientEntitySchema;
  id: string | null;
  data: Data;
  updatedAt: string | null;
  status: "draft" | "published";
  hasDraft: boolean;
  state: SaveState;
  issues: Issue[];
  message: string | null;
  savedAt: Date | null;
  conflict: { updatedAt: string; updatedBy: string | null } | null;
  /** In dieser Sitzung geändert (für «Veröffentlichen»). */
  touched: boolean;
}

interface Internal {
  /** Geänderte Felder (oberste Ebene) mit Änderungszähler. */
  dirty: Map<string, number>;
  refresh: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  retry: number;
  inFlight: boolean;
}

/** Text direkt auf der Seite: sichtbar ist er sofort, gesichert wird nach einer kurzen Pause. */
const SAVE_DELAY = 700;
/** Änderungen, die die Seite neu darstellen müssen (Seitenleiste, Blöcke): fast sofort sichern und zeigen. */
const LIVE_DELAY = 150;
const RETRY_STEPS = [2000, 4000, 8000, 15000];

export class DocStore {
  private docs = new Map<string, DocState>();
  private internal = new Map<string, Internal>();
  private loading = new Map<string, Promise<DocState | null>>();
  private listeners = new Set<() => void>();
  private counter = 0;
  private snapshot: ReadonlyMap<string, DocState> = new Map();

  constructor(
    private readonly apiPath: string,
    private readonly schema: Record<string, ClientEntitySchema>,
    private readonly onRefresh: () => void,
    /** Sprache, die auf der Seite gezeigt und bearbeitet wird (ohne Mehrsprachigkeit `undefined`). */
    private readonly locale: string | undefined,
    private readonly tx: EditorTexts,
  ) {}

  /** `locale` für Anfragen, falls die Seite eine Sprache hat. */
  private get localeBody(): { locale?: string } {
    return this.locale ? { locale: this.locale } : {};
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): ReadonlyMap<string, DocState> => this.snapshot;

  private emit(): void {
    this.snapshot = new Map(this.docs);
    for (const listener of this.listeners) {
      listener();
    }
  }

  private set(key: string, patch: Partial<DocState>): void {
    const current = this.docs.get(key);
    if (current) {
      this.docs.set(key, { ...current, ...patch });
      this.emit();
    }
  }

  get(key: string): DocState | undefined {
    return this.docs.get(key);
  }

  endpoint(key: string): string {
    const [kind, slug, id] = key.split(":");
    return kind === "g" ? `${this.apiPath}/globals/${slug ?? ""}` : `${this.apiPath}/${slug ?? ""}/${id ?? ""}`;
  }

  /** Lädt den Arbeitsstand (mit Entwurf) eines Eintrags. */
  load(key: string, force = false): Promise<DocState | null> {
    const existing = this.docs.get(key);
    if (existing && !force) {
      return Promise.resolve(existing);
    }
    const pending = this.loading.get(key);
    if (pending && !force) {
      return pending;
    }
    const promise = (async () => {
      const [, slug] = key.split(":");
      const schema = this.schema[slug ?? ""];
      if (!schema) {
        return null;
      }
      let response: Response;
      try {
        const query = new URLSearchParams({ draft: "true", ...this.localeBody });
        response = await fetch(`${this.endpoint(key)}?${query.toString()}`, { credentials: "same-origin" });
      } catch {
        return null;
      }
      if (!response.ok) {
        return null;
      }
      const doc = (await response.json()) as Data;
      const state: DocState = {
        key,
        schema,
        id: typeof doc.id === "string" ? doc.id : null,
        data: pick(schema, doc),
        updatedAt: (doc.updatedAt as string | null | undefined) ?? null,
        status: doc.status === "published" ? "published" : "draft",
        hasDraft: doc.hasDraft === true,
        state: "saved",
        issues: [],
        message: null,
        savedAt: existing?.savedAt ?? null,
        conflict: null,
        touched: existing?.touched ?? false,
      };
      this.docs.set(key, state);
      this.internal.set(key, { dirty: new Map(), refresh: false, timer: null, retry: 0, inFlight: false });
      this.emit();
      return state;
    })().finally(() => {
      this.loading.delete(key);
    });
    this.loading.set(key, promise);
    return promise;
  }

  /**
   * Ändert einen Wert. `refresh`: Nach dem Sichern die Seite neu darstellen
   * (Blöcke umgestellt, Bilder, Felder aus der Seitenleiste) – das geschieht ohne spürbare Pause;
   * `immediate` sichert ohne Wartezeit (Blöcke verschieben, hinzufügen, entfernen).
   */
  change(key: string, path: string, value: unknown, refresh: boolean, options: { immediate?: boolean } = {}): void {
    const doc = this.docs.get(key);
    const internal = this.internal.get(key);
    if (!doc || !internal) {
      return;
    }
    const field = topField(path);
    internal.dirty.set(field, ++this.counter);
    internal.refresh ||= refresh;
    const issues = doc.issues.filter((issue) => !issue.path.startsWith(path));
    this.docs.set(key, {
      ...doc,
      data: setAt(doc.data, path, value) as Data,
      state: doc.state === "conflict" || doc.state === "session" ? doc.state : "pending",
      issues,
      touched: true,
    });
    this.emit();
    this.schedule(key, options.immediate ? 0 : internal.refresh ? LIVE_DELAY : SAVE_DELAY);
  }

  private schedule(key: string, delay: number): void {
    const internal = this.internal.get(key);
    if (!internal) {
      return;
    }
    if (internal.timer) {
      clearTimeout(internal.timer);
    }
    internal.timer = setTimeout(() => {
      internal.timer = null;
      void this.save(key);
    }, delay);
  }

  /** Ungespeichertes vorhanden (für die Rückfrage beim Verlassen der Seite). */
  hasUnsaved(): boolean {
    return [...this.internal.values()].some((internal) => internal.dirty.size > 0 || internal.inFlight);
  }

  /** Alles sofort sichern. */
  async flush(): Promise<boolean> {
    await Promise.all([...this.docs.keys()].map((key) => this.save(key)));
    return !this.hasUnsaved();
  }

  /** Nach erneuter Anmeldung oder wiederhergestellter Verbindung erneut versuchen. */
  retryAll(): void {
    for (const [key, doc] of this.docs) {
      if (doc.state === "offline" || doc.state === "session" || doc.state === "error") {
        this.set(key, { state: "pending" });
        void this.save(key);
      }
    }
  }

  async save(key: string, options: { overwrite?: boolean } = {}): Promise<void> {
    const doc = this.docs.get(key);
    const internal = this.internal.get(key);
    if (!doc || !internal || internal.inFlight || internal.dirty.size === 0) {
      return;
    }
    if ((doc.state === "conflict" && !options.overwrite) || doc.state === "session") {
      return;
    }
    if (internal.timer) {
      clearTimeout(internal.timer);
      internal.timer = null;
    }
    internal.inFlight = true;
    const sent = new Map(internal.dirty);
    const data = Object.fromEntries([...sent.keys()].map((field) => [field, doc.data[field]]));
    this.set(key, { state: "saving", message: null });
    let response: Response;
    try {
      response = await fetch(this.endpoint(key), {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          data,
          ...this.localeBody,
          // Inhaltstypen ohne Entwürfe speichern direkt (Recht «Veröffentlichen» nötig).
          ...(doc.schema.drafts ? { status: "draft" } : {}),
          ...(options.overwrite ? {} : { expectedUpdatedAt: doc.updatedAt }),
        }),
      });
    } catch {
      internal.inFlight = false;
      const delay = RETRY_STEPS[Math.min(internal.retry, RETRY_STEPS.length - 1)] ?? 15000;
      internal.retry++;
      this.set(key, { state: "offline", message: null });
      this.schedule(key, delay);
      return;
    }
    internal.inFlight = false;
    const body = (await response.json().catch(() => null)) as
      | (Data & { error?: { code?: string; message?: string; issues?: Issue[]; current?: { updatedAt: string; updatedBy: string | null } } })
      | null;
    if (response.ok && body) {
      internal.retry = 0;
      for (const [field, revision] of sent) {
        if (internal.dirty.get(field) === revision) {
          internal.dirty.delete(field);
        }
      }
      const current = this.docs.get(key) ?? doc;
      // Nur übernehmen, was seit dem Senden nicht weiter geändert wurde.
      const fresh = pick(doc.schema, body);
      const merged: Data = { ...fresh };
      for (const field of internal.dirty.keys()) {
        merged[field] = current.data[field];
      }
      this.set(key, {
        data: merged,
        updatedAt: (body.updatedAt as string | null | undefined) ?? current.updatedAt,
        status: body.status === "published" ? "published" : "draft",
        hasDraft: body.hasDraft === true,
        state: internal.dirty.size > 0 ? "pending" : "saved",
        issues: [],
        conflict: null,
        savedAt: new Date(),
      });
      if (internal.dirty.size > 0) {
        this.schedule(key, internal.refresh ? LIVE_DELAY : SAVE_DELAY);
      } else if (internal.refresh) {
        internal.refresh = false;
        this.onRefresh();
      }
      return;
    }
    const error = body?.error;
    switch (response.status) {
      case 401:
        this.set(key, { state: "session", message: error?.message ?? this.tx.sessionExpired });
        return;
      case 409:
        if (error?.code === "edit_conflict" && error.current) {
          this.set(key, { state: "conflict", conflict: error.current, message: error.message ?? null });
          return;
        }
        this.set(key, { state: "error", message: error?.message ?? this.tx.saveFailed });
        return;
      case 422:
        this.set(key, { state: "invalid", issues: error?.issues ?? [], message: error?.message ?? null });
        return;
      default:
        if (response.status >= 500 || response.status === 429) {
          const delay = RETRY_STEPS[Math.min(internal.retry, RETRY_STEPS.length - 1)] ?? 15000;
          internal.retry++;
          this.set(key, { state: "offline", message: error?.message ?? null });
          this.schedule(key, delay);
          return;
        }
        this.set(key, { state: "error", message: error?.message ?? this.tx.saveFailed });
    }
  }

  /** Konflikt lösen: eigene Fassung übernehmen (überschreiben) oder neu laden (eigene verwerfen). */
  async resolveConflict(key: string, choice: "mine" | "theirs"): Promise<void> {
    const internal = this.internal.get(key);
    if (choice === "mine") {
      this.set(key, { state: "pending", conflict: null });
      if (internal) {
        internal.refresh = true;
      }
      await this.save(key, { overwrite: true });
      return;
    }
    if (internal) {
      internal.dirty.clear();
      internal.refresh = false;
    }
    await this.load(key, true);
    this.onRefresh();
  }

  /** Veröffentlicht die Einträge (vorher alles sichern). */
  async publish(keys: string[]): Promise<{ ok: boolean; message?: string }> {
    await this.flush();
    if (this.hasUnsaved()) {
      return { ok: false, message: this.tx.saveFirst };
    }
    for (const key of keys) {
      const doc = this.docs.get(key);
      if (!doc) {
        continue;
      }
      let response: Response;
      try {
        response = await fetch(this.endpoint(key), {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ data: {}, status: "published", expectedUpdatedAt: doc.updatedAt, ...this.localeBody }),
        });
      } catch {
        return { ok: false, message: this.tx.offline };
      }
      const body = (await response.json().catch(() => null)) as (Data & { error?: { message?: string; issues?: Issue[] } }) | null;
      if (!response.ok || !body) {
        if (response.status === 422) {
          this.set(key, { state: "invalid", issues: body?.error?.issues ?? [] });
          return { ok: false, message: this.tx.publishMissing };
        }
        if (response.status === 401) {
          this.set(key, { state: "session" });
        }
        return { ok: false, message: body?.error?.message ?? this.tx.publishFailed };
      }
      this.set(key, {
        data: pick(doc.schema, body),
        updatedAt: (body.updatedAt as string | null | undefined) ?? doc.updatedAt,
        status: "published",
        hasDraft: false,
        state: "saved",
        issues: [],
        touched: false,
      });
    }
    this.onRefresh();
    return { ok: true };
  }
}

/** Nur die Felder des Schemas (ohne Systemspalten). */
function pick(schema: ClientEntitySchema, doc: Data): Data {
  return Object.fromEntries(Object.keys(schema.fields).map((name) => [name, doc[name] ?? null]));
}
