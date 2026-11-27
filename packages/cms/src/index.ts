/**
 * Öffentliche Schnittstelle von @einsdrei/cms. Projekte und Module importieren
 * ausschliesslich von hier, nie aus internen Dateien.
 */
export {
  ADMIN_ROLE,
  BUILT_IN_ROLES,
  DEFAULT_ACCESS,
  EDITOR_ROLE,
  hasRole,
  type Access,
  type AccessArgs,
  type Action,
  type AuthUser,
  type CollectionAccess,
  type GlobalAccess,
  type ReadAccess,
  type RoleConfig,
} from "./auth/access.js";
export {
  AuthService,
  type ApiTokenRecord,
  type AuthenticatedSession,
  type LoginEvent,
  type LoginResult,
  type RequestInfo,
  type SessionResult,
  type UserRecord,
} from "./auth/service.js";
export { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "./auth/password.js";
export { createSmtpMailer, OutboxMailer, type MailMessage, type Mailer, type SmtpMailerOptions } from "./mail/mailer.js";
export {
  defineCollection,
  defineConfig,
  defineGlobal,
  RESERVED_FIELD_NAMES,
  RESERVED_SLUGS,
  titleFieldOf,
  type AuthConfig,
  type CmsConfig,
  type CmsConfigInput,
  type CollectionAdmin,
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
export {
  createCms,
  type Cms,
  type CollectionsApi,
  type CreateCmsOptions,
  type EntityPermissions,
  type GlobalsApi,
  type ScopedCms,
} from "./data/client.js";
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
  ForbiddenError,
  MigrationError,
  NotFoundError,
  RateLimitError,
  StateError,
  UnauthorizedError,
  ValidationError,
  hasErrorCode,
  isCmsError,
  type ErrorCode,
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
export { createRestHandler, SESSION_COOKIE, type RestHandlerOptions } from "./rest/handler.js";
export { buildOpenApi } from "./rest/openapi.js";
export { uuidv7 } from "./uuid.js";
export { emptyData as emptyEntry } from "./data/values.js";
