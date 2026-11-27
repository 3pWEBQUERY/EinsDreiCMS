/**
 * @einsdrei/cms-editor – Live-Bearbeitung auf der Website.
 *
 *   const user = await getEditorUser(cms);          // null für Besucher
 *   const mark = createMarker(user !== null);       // Markierungen nur für Bearbeitende
 *   <h1 {...mark.field({ collection: "pages", id }, "title")}>{title}</h1>
 *   {user ? <EditorMount cms={cms} user={user} /> : null}
 */
export { createMarker, docKey, type DocRef, type MarkAttributes, type Marker } from "./mark.js";
export { EditorMount, getEditorUser, type EditorMountProps } from "./server.js";
