import type { Fields } from "../config/fields.js";
import type { FieldPath, InputData, IsManyAtPath, OutputData, ValueAtPath } from "../config/infer.js";

export type Status = "draft" | "published";

type Simplify<T> = { [K in keyof T]: T[K] } & {};

export interface SystemFields {
  id: string;
  status: Status;
  /** Wer den Eintrag angelegt hat (Benutzer folgen in Etappe 2). */
  authorId: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Zeitpunkt, an dem der Eintrag in den Papierkorb gelegt wurde. */
  deletedAt: Date | null;
}

/** Gelesener Eintrag. `Strict = true`: veröffentlicht, Pflichtfelder sind gesetzt. */
export type Doc<F extends Fields, Strict extends boolean = false> = Simplify<SystemFields & OutputData<F, Strict>>;

export interface GlobalSystemFields {
  status: Status;
  /** `null`, solange der Einzeleintrag nie gespeichert wurde. */
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type GlobalDoc<F extends Fields> = Simplify<GlobalSystemFields & OutputData<F>>;

type OperandValue<V> = V extends Date ? Date | string : V;

export interface Operators<V> {
  equals?: V | null;
  notEquals?: V | null;
  in?: V[];
  notIn?: V[];
  gt?: V;
  gte?: V;
  lt?: V;
  lte?: V;
  /** Textsuche ohne Gross-/Kleinschreibung. */
  contains?: string;
  /** `true`: Wert gesetzt, `false`: leer. */
  exists?: boolean;
}

export interface ManyOperators<V> {
  /** Enthält diesen Wert (Mehrfachauswahl oder -verknüpfung). */
  contains?: V;
  /** `true`: mindestens ein Wert. */
  exists?: boolean;
}

export type Where<F extends Fields> = {
  [P in FieldPath<F>]?: IsManyAtPath<F, P> extends true
    ? ManyOperators<ValueAtPath<F, P>>
    : Operators<OperandValue<ValueAtPath<F, P>>>;
} & {
  id?: Operators<string>;
  status?: Operators<Status>;
  createdAt?: Operators<Date | string>;
  updatedAt?: Operators<Date | string>;
  and?: Where<F>[];
  or?: Where<F>[];
};

type SortablePath<F extends Fields> = {
  [P in FieldPath<F>]: IsManyAtPath<F, P> extends true ? never : P;
}[FieldPath<F>];

export type SortField<F extends Fields> = SortablePath<F> | "id" | "status" | "createdAt" | "updatedAt";
export type Sort<F extends Fields> = SortField<F> | `-${SortField<F>}`;

export type TrashFilter = "exclude" | "include" | "only";

export interface LocaleOptions {
  /** Sprache; ohne Angabe die Standardsprache. */
  locale?: string;
  /** Leere Übersetzungen mit der Standardsprache füllen. Standard: `true`. */
  fallback?: boolean;
}

export interface FindOptions<F extends Fields> extends LocaleOptions {
  where?: Where<F>;
  sort?: Sort<F> | readonly Sort<F>[];
  /** Einträge pro Seite (1 bis 500). Standard: 20. */
  limit?: number;
  /** Seite ab 1. */
  page?: number;
  /** `false`: alle Treffer ohne Seiten. */
  pagination?: boolean;
  /** Papierkorb: standardmässig ausgeblendet. */
  trash?: TrashFilter;
  /** Nur Einträge mit diesem Status. */
  status?: Status;
}

export interface PaginatedDocs<D> {
  docs: D[];
  totalDocs: number;
  limit: number;
  page: number;
  totalPages: number;
  hasPrevPage: boolean;
  hasNextPage: boolean;
}

export interface FindByIdOptions extends LocaleOptions {
  /** Auch Einträge im Papierkorb liefern. */
  includeTrash?: boolean;
}

export interface CreateArgs<F extends Fields> {
  data: InputData<F>;
  /** Standard: `draft` (bzw. `published` bei Inhaltstypen ohne Entwürfe). */
  status?: Status;
  locale?: string;
  authorId?: string;
}

export interface UpdateArgs<F extends Fields> {
  id: string;
  /** Teiländerung: nur angegebene Felder ändern sich; Listen werden als Ganzes ersetzt. */
  data: InputData<F>;
  status?: Status;
  locale?: string;
}

export interface CountOptions<F extends Fields> {
  where?: Where<F>;
  locale?: string;
  fallback?: boolean;
  trash?: TrashFilter;
  status?: Status;
}

export interface CollectionApi<F extends Fields> {
  find<const O extends FindOptions<F>>(
    options?: O,
  ): Promise<PaginatedDocs<Doc<F, O extends { status: "published" } ? true : false>>>;
  findById(id: string, options?: FindByIdOptions): Promise<Doc<F> | null>;
  count(options?: CountOptions<F>): Promise<number>;
  create(args: CreateArgs<F>): Promise<Doc<F>>;
  update(args: UpdateArgs<F>): Promise<Doc<F>>;
  /** Legt den Eintrag in den Papierkorb. */
  delete(id: string): Promise<void>;
  /** Holt den Eintrag aus dem Papierkorb zurück. */
  restore(id: string): Promise<Doc<F>>;
  /** Löscht einen Eintrag aus dem Papierkorb endgültig, samt Übersetzungen, Listen und Verknüpfungen. */
  purge(id: string): Promise<void>;
}

export interface GlobalUpdateArgs<F extends Fields> {
  data: InputData<F>;
  status?: Status;
  locale?: string;
}

export interface GlobalApi<F extends Fields> {
  get(options?: LocaleOptions): Promise<GlobalDoc<F>>;
  update(args: GlobalUpdateArgs<F>): Promise<GlobalDoc<F>>;
}
