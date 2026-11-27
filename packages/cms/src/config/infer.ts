/**
 * Typableitung aus Feld-Definitionen: Aus derselben Definition, die das
 * Datenbankschema erzeugt, entstehen auch die TypeScript-Typen der Einträge.
 */
import type { MediaRef } from "../media/types.js";
import type { BlockConfig, BlocksField, Fields, GroupField, ListField, RelationshipField, SelectField } from "./fields.js";

export interface RichTextMark {
  type: string;
  attrs?: Record<string, unknown> | undefined;
}

export interface RichTextNode {
  type: string;
  attrs?: Record<string, unknown> | undefined;
  content?: RichTextNode[] | undefined;
  marks?: RichTextMark[] | undefined;
  text?: string | undefined;
}

/** Rich-Text im Tiptap-JSON-Format (ProseMirror-Dokument). */
export interface RichTextDocument {
  type: "doc";
  content: RichTextNode[];
}

type Simplify<T> = { [K in keyof T]: T[K] } & {};

/** Wert eines einzelnen Felds ohne Berücksichtigung von «leer». */
type ScalarValue<F> = F extends { type: "text" }
  ? string
  : F extends { type: "richText" }
    ? RichTextDocument
    : F extends { type: "number" }
      ? number
      : F extends { type: "date"; mode: "date" }
        ? string
        : F extends { type: "date" }
          ? Date
          : F extends { type: "checkbox" }
            ? boolean
            : F extends SelectField<infer V, infer _M>
              ? V
              : F extends RelationshipField
                ? string
                : F extends { type: "image" }
                  ? MediaRef
                  : never;

type IsMany<F> = F extends { type: "select" | "relationship"; hasMany?: infer M }
  ? [Exclude<M, undefined>] extends [true]
    ? true
    : false
  : false;

/** Wert eines Felds in einem gelesenen Eintrag. `Strict` = veröffentlicht (Pflichtfelder gesetzt). */
type OutputValue<F, Strict extends boolean> =
  F extends GroupField<infer G>
    ? OutputData<G, Strict>
    : F extends BlocksField<infer B>
      ? BlockItem<B, Strict>[]
      : F extends ListField<infer L>
      ? ListItem<L, Strict>[]
      : IsMany<F> extends true
        ? ScalarValue<F>[]
        : F extends { type: "checkbox" }
          ? boolean
          : Strict extends true
            ? F extends { required: true }
              ? ScalarValue<F>
              : ScalarValue<F> | null
            : ScalarValue<F> | null;

export type OutputData<F extends Fields, Strict extends boolean = false> = Simplify<{
  -readonly [K in keyof F]: OutputValue<F[K], Strict>;
}>;

/** Gelesener Block: Kennung, Blocktyp, Version und die Felder des Blocks. */
export type BlockItem<B extends BlockConfig, Strict extends boolean = false> = B extends BlockConfig<infer S, infer F>
  ? Simplify<{ id: string; type: S; version: number } & OutputData<F, Strict>>
  : never;

/** Block beim Speichern; `id` und `version` dürfen fehlen. */
export type BlockInput<B extends BlockConfig> = B extends BlockConfig<infer S, infer F>
  ? Simplify<{ id?: string; type: S; version?: number } & InputData<F>>
  : never;

export type ListItem<F extends Fields, Strict extends boolean = false> = Simplify<
  { id: string } & OutputData<F, Strict>
>;

/** Eingabewert eines Felds beim Anlegen oder Ändern. */
type InputValue<F> =
  F extends GroupField<infer G>
    ? InputData<G>
    : F extends BlocksField<infer B>
      ? BlockInput<B>[]
      : F extends { type: "image" }
        ? string | { id: string } | null
        : F extends ListField<infer L>
      ? ListItemInput<L>[]
      : IsMany<F> extends true
        ? ScalarValue<F>[] | null
        : F extends { type: "date"; mode: "date" }
          ? string | null
          : F extends { type: "date" }
            ? Date | string | null
            : ScalarValue<F> | null;

export type InputData<F extends Fields> = Simplify<{
  -readonly [K in keyof F]?: InputValue<F[K]>;
}>;

export type ListItemInput<F extends Fields> = Simplify<{ id?: string } & InputData<F>>;

/** Pfade (mit Punkt) aller Felder, nach denen gefiltert und sortiert werden kann. */
export type FieldPath<F extends Fields, P extends string = ""> = {
  [K in keyof F & string]: F[K] extends GroupField<infer G>
    ? FieldPath<G, `${P}${K}.`>
    : F[K] extends ListField | BlocksField
      ? never
      : F[K] extends { type: "richText" }
        ? never
        : `${P}${K}`;
}[keyof F & string];

/** Feld-Definition an einem Pfad. */
export type FieldAtPath<F extends Fields, P extends string> = P extends `${infer Head}.${infer Rest}`
  ? F[Head] extends GroupField<infer G>
    ? FieldAtPath<G, Rest>
    : never
  : F[P];

/** Wert beim Filtern: Bilder über ihre ID. */
type FilterValue<F> = F extends { type: "image" } ? string : ScalarValue<F>;

export type ValueAtPath<F extends Fields, P extends string> = FilterValue<FieldAtPath<F, P>>;
export type IsManyAtPath<F extends Fields, P extends string> = IsMany<FieldAtPath<F, P>>;
