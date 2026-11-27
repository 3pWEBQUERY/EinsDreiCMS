/**
 * Öffentliche Schnittstelle von @einsdrei/cms. Projekte und Module importieren
 * ausschliesslich von hier, nie aus internen Dateien.
 */
export {
  defineCollection,
  defineConfig,
  defineGlobal,
  RESERVED_FIELD_NAMES,
  type CmsConfig,
  type CmsConfigInput,
  type CollectionConfig,
  type CollectionLabels,
  type GlobalConfig,
  type LocaleConfig,
  type LocalizationConfig,
} from "./config/define.js";
export {
  field,
  type CheckboxField,
  type DateField,
  type DateMode,
  type Field,
  type Fields,
  type FieldType,
  type GroupField,
  type ListField,
  type NumberField,
  type RelationshipField,
  type RichTextField,
  type SelectField,
  type SelectOption,
  type TextField,
} from "./config/fields.js";
export type {
  FieldPath,
  InputData,
  ListItem,
  ListItemInput,
  OutputData,
  RichTextDocument,
  RichTextMark,
  RichTextNode,
} from "./config/infer.js";
export { createCms, type Cms, type CollectionsApi, type CreateCmsOptions, type GlobalsApi } from "./data/client.js";
export type {
  CollectionApi,
  CountOptions,
  CreateArgs,
  Doc,
  FindByIdOptions,
  FindOptions,
  GlobalApi,
  GlobalDoc,
  GlobalUpdateArgs,
  LocaleOptions,
  ManyOperators,
  Operators,
  PaginatedDocs,
  Sort,
  SortField,
  Status,
  SystemFields,
  TrashFilter,
  UpdateArgs,
  Where,
} from "./data/types.js";
export {
  CmsError,
  ConfigError,
  MigrationError,
  NotFoundError,
  StateError,
  ValidationError,
  type FieldIssue,
} from "./errors.js";
export { diffSchemas, type MigrationDiff, type RenameHints } from "./migrations/diff.js";
export {
  checkMigrations,
  generateMigration,
  readMigrations,
  type GenerateOptions,
  type GenerateResult,
} from "./migrations/files.js";
export { migrationStatus, runMigrations, type AppliedMigration, type MigrationStatus } from "./migrations/runner.js";
export type { SchemaModel, TableModel } from "./model/schema.js";
export { uuidv7 } from "./uuid.js";
