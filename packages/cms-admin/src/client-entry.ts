/** Einstieg für Client-Komponenten (z. B. error.tsx, Live-Editor), ohne Server-Code. */
export { AdminError } from "./client/AdminError.js";
export { apiRequest, issueFor, LOCALE_HEADER, localeHeaders, type ApiResult, type FieldIssue } from "./client/api.js";
export { ConfirmDialog } from "./client/ConfirmDialog.js";
export { emptyFields, emptyValue, fieldId, FieldList, type Data, type FieldContext, type RelationOption } from "./client/FieldEditor.js";
export { AdminI18nProvider, useAdminI18n, useAdminT } from "./client/i18n.js";
export { MediaPickerDialog } from "./client/ImageInput.js";
export { LoginForm } from "./client/LoginForm.js";
export { RichTextEditor } from "./client/RichTextEditor.js";
export { SchedulePanel, type ScheduleState } from "./client/SchedulePanel.js";
export { thumbnail, type MediaDto } from "./client/media.js";
export { adminI18n, type AdminI18n, type AdminMessageKey, type AdminMessageParams, type AdminTranslator, type UiLocale } from "./i18n.js";
