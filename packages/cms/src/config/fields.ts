/**
 * Feld-Definitionen. Jede Definition ist ein schlichtes Objekt; die Hilfsfunktionen
 * unter `field` halten dabei die Literaltypen fest (z. B. `required: true` oder die
 * erlaubten Werte einer Auswahl), damit Lese- und Schreibfunktionen typisiert sind.
 */

interface BaseField {
  /** Beschriftung im Editor. Ohne Angabe wird der Feldname verwendet. */
  readonly label?: string;
  /** Pflichtfeld: muss beim Veröffentlichen gesetzt sein. Entwürfe dürfen unvollständig sein. */
  readonly required?: boolean;
  /** Übersetzbar: der Wert wird pro Sprache gespeichert. */
  readonly localized?: boolean;
}

export interface TextField extends BaseField {
  readonly type: "text";
  readonly minLength?: number;
  readonly maxLength?: number;
  /** Eindeutig unter allen Einträgen, die nicht im Papierkorb liegen. */
  readonly unique?: boolean;
  /** Datenbankindex für schnelles Filtern und Sortieren. */
  readonly index?: boolean;
  readonly defaultValue?: string;
}

export interface RichTextField extends BaseField {
  readonly type: "richText";
}

export interface NumberField extends BaseField {
  readonly type: "number";
  /** Nur ganze Zahlen (Spaltentyp integer statt double precision). */
  readonly integer?: boolean;
  readonly min?: number;
  readonly max?: number;
  readonly index?: boolean;
  readonly defaultValue?: number;
}

export type DateMode = "date" | "datetime";

export interface DateField<M extends DateMode = DateMode> extends BaseField {
  readonly type: "date";
  /** `date`: nur Kalendertag (Wert `YYYY-MM-DD`). `datetime`: Zeitpunkt (Wert `Date`). Standard: `datetime`. */
  readonly mode?: M;
  readonly index?: boolean;
}

export interface SelectOption<V extends string = string> {
  readonly value: V;
  readonly label: string;
}

export interface SelectField<V extends string = string, M extends boolean = boolean> extends BaseField {
  readonly type: "select";
  readonly options: readonly (V | SelectOption<V>)[];
  /** Mehrfachauswahl. */
  readonly hasMany?: M;
  readonly index?: boolean;
  readonly defaultValue?: M extends true ? readonly V[] : V;
}

export interface CheckboxField extends BaseField {
  readonly type: "checkbox";
  readonly defaultValue?: boolean;
}

export interface RelationshipField<To extends string = string, M extends boolean = boolean> extends BaseField {
  readonly type: "relationship";
  /** Slug des verknüpften Inhaltstyps. */
  readonly to: To;
  /** Mehrfachverknüpfung (Zwischentabelle mit Reihenfolge). */
  readonly hasMany?: M;
}

export interface GroupField<F extends Fields = Fields> extends BaseField {
  readonly type: "group";
  readonly fields: F;
}

export interface ListField<F extends Fields = Fields> extends BaseField {
  readonly type: "list";
  readonly fields: F;
  readonly minRows?: number;
  readonly maxRows?: number;
}

export type Field =
  | TextField
  | RichTextField
  | NumberField
  | DateField
  | SelectField
  | CheckboxField
  | RelationshipField
  | GroupField
  | ListField;

export type FieldType = Field["type"];

// Rekursiver Typ: Gruppen und Listen enthalten wieder Felder.
// eslint-disable-next-line @typescript-eslint/consistent-indexed-object-style
export interface Fields {
  readonly [name: string]: Field;
}

type Opts<F extends Field> = Omit<F, "type">;

export const field = {
  text<const O extends Opts<TextField>>(options?: O): { readonly type: "text" } & O {
    return { ...(options ?? ({} as O)), type: "text" };
  },
  richText<const O extends Opts<RichTextField>>(options?: O): { readonly type: "richText" } & O {
    return { ...(options ?? ({} as O)), type: "richText" };
  },
  number<const O extends Opts<NumberField>>(options?: O): { readonly type: "number" } & O {
    return { ...(options ?? ({} as O)), type: "number" };
  },
  date<const O extends Opts<DateField>>(options?: O): { readonly type: "date" } & O {
    return { ...(options ?? ({} as O)), type: "date" };
  },
  select<const V extends string, const M extends boolean = false>(
    options: Opts<SelectField<V, M>>,
  ): SelectField<V, M> {
    return { ...options, type: "select" };
  },
  checkbox<const O extends Opts<CheckboxField>>(options?: O): { readonly type: "checkbox" } & O {
    return { ...(options ?? ({} as O)), type: "checkbox" };
  },
  relationship<const To extends string, const M extends boolean = false>(
    options: Opts<RelationshipField<To, M>>,
  ): RelationshipField<To, M> {
    return { ...options, type: "relationship" };
  },
  group<const F extends Fields, const O extends Omit<Opts<GroupField<F>>, "fields">>(
    options: O & { readonly fields: F },
  ): { readonly type: "group"; readonly fields: F } & O {
    return { ...options, type: "group" };
  },
  list<const F extends Fields, const O extends Omit<Opts<ListField<F>>, "fields">>(
    options: O & { readonly fields: F },
  ): { readonly type: "list"; readonly fields: F } & O {
    return { ...options, type: "list" };
  },
} as const;

/** Wert einer Auswahl-Option (Option als String oder als Objekt). */
export function optionValue(option: string | SelectOption): string {
  return typeof option === "string" ? option : option.value;
}
