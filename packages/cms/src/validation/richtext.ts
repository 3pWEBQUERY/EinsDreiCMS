import { z } from "zod";
import type { RichTextDocument, RichTextMark, RichTextNode } from "../config/infer.js";

const markSchema: z.ZodType<RichTextMark> = z.strictObject({
  type: z.string().min(1),
  attrs: z.record(z.string(), z.unknown()).optional(),
});

const nodeSchema: z.ZodType<RichTextNode> = z.lazy(() =>
  z.strictObject({
    type: z.string().min(1),
    attrs: z.record(z.string(), z.unknown()).optional(),
    content: z.array(nodeSchema).optional(),
    marks: z.array(markSchema).optional(),
    text: z.string().optional(),
  }),
);

/** Tiptap-/ProseMirror-Dokument. Die erlaubten Knotentypen pro Feld folgen mit dem Editor (Etappe 3/4). */
export const richTextSchema: z.ZodType<RichTextDocument> = z.strictObject({
  type: z.literal("doc"),
  content: z.array(nodeSchema),
});

/** Ein Dokument ohne Text und ohne inhaltstragende Knoten (z. B. nur leere Absätze) gilt als leer. */
export function isRichTextEmpty(document: RichTextDocument): boolean {
  const hasContent = (node: RichTextNode): boolean => {
    if (node.type === "text") {
      return (node.text ?? "").trim().length > 0;
    }
    if (node.type !== "paragraph" && node.type !== "hardBreak" && !node.content) {
      // Atomare Knoten wie Bild oder Trennlinie zählen als Inhalt.
      return true;
    }
    return (node.content ?? []).some(hasContent);
  };
  return !document.content.some(hasContent);
}
