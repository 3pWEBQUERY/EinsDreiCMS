"use client";

import type { RichTextDocument } from "@einsdrei/cms";
import { EditorContent, useEditor, useEditorState, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Pilcrow, Quote, Redo2, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import { useAdminT } from "./i18n.js";

interface Props {
  id: string;
  labelId: string;
  describedBy: string | undefined;
  value: RichTextDocument | null;
  readOnly: boolean;
  invalid: boolean;
  onChange: (value: RichTextDocument | null) => void;
}

const EMPTY: RichTextDocument = { type: "doc", content: [{ type: "paragraph" }] };

/** Rich-Text-Feld mit Tiptap. Gespeichert wird strukturiertes JSON, kein HTML. */
export function RichTextEditor({ id, labelId, describedBy, value, readOnly, invalid, onChange }: Props) {
  const t = useAdminT();
  const editor = useEditor({
    immediatelyRender: false,
    editable: !readOnly,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: { openOnClick: false, autolink: true, protocols: ["https", "mailto", "tel"] },
      }),
    ],
    content: (value ?? EMPTY) as unknown as JSONContent,
    editorProps: {
      attributes: {
        id,
        class: "ed-richtext__content",
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelId,
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        ...(invalid ? { "aria-invalid": "true" } : {}),
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange(current.isEmpty ? null : (current.getJSON() as RichTextDocument));
    },
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            bold: current.isActive("bold"),
            italic: current.isActive("italic"),
            h2: current.isActive("heading", { level: 2 }),
            h3: current.isActive("heading", { level: 3 }),
            paragraph: current.isActive("paragraph"),
            bullet: current.isActive("bulletList"),
            ordered: current.isActive("orderedList"),
            quote: current.isActive("blockquote"),
            link: current.isActive("link"),
            canUndo: current.can().undo(),
            canRedo: current.can().redo(),
          }
        : null,
  });

  const tool = (label: string, icon: ReactNode, pressed: boolean | undefined, run: () => void, disabled = false) => (
    <button
      type="button"
      className="ed-icon-button ed-richtext__tool"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={readOnly || disabled}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={run}
    >
      {icon}
    </button>
  );

  const chain = () => editor?.chain().focus();

  return (
    <div className={`ed-richtext${invalid ? " ed-richtext--invalid" : ""}`}>
      {readOnly ? null : (
        <div className="ed-richtext__toolbar" role="toolbar" aria-label={t("rich.toolbar")} aria-controls={id}>
          {tool(t("rich.paragraph"), <Pilcrow className="ed-icon" aria-hidden />, state?.paragraph, () => chain()?.setParagraph().run())}
          {tool(t("rich.heading"), <Heading2 className="ed-icon" aria-hidden />, state?.h2, () => chain()?.toggleHeading({ level: 2 }).run())}
          {tool(t("rich.subheading"), <Heading3 className="ed-icon" aria-hidden />, state?.h3, () => chain()?.toggleHeading({ level: 3 }).run())}
          {tool(t("rich.bold"), <Bold className="ed-icon" aria-hidden />, state?.bold, () => chain()?.toggleBold().run())}
          {tool(t("rich.italic"), <Italic className="ed-icon" aria-hidden />, state?.italic, () => chain()?.toggleItalic().run())}
          {tool(t("rich.bullet"), <List className="ed-icon" aria-hidden />, state?.bullet, () => chain()?.toggleBulletList().run())}
          {tool(t("rich.ordered"), <ListOrdered className="ed-icon" aria-hidden />, state?.ordered, () => chain()?.toggleOrderedList().run())}
          {tool(t("rich.quote"), <Quote className="ed-icon" aria-hidden />, state?.quote, () => chain()?.toggleBlockquote().run())}
          {tool(t("rich.link"), <Link2 className="ed-icon" aria-hidden />, state?.link, () => {
            if (!editor) {
              return;
            }
            const previous = (editor.getAttributes("link") as { href?: string }).href ?? "https://";
            const href = window.prompt(t("rich.linkPrompt"), previous);
            if (href === null) {
              return;
            }
            if (href.trim() === "") {
              editor.chain().focus().extendMarkRange("link").unsetLink().run();
            } else {
              editor.chain().focus().extendMarkRange("link").setLink({ href: href.trim() }).run();
            }
          })}
          <span className="ed-richtext__separator" aria-hidden />
          {tool(t("rich.undo"), <Undo2 className="ed-icon" aria-hidden />, undefined, () => chain()?.undo().run(), !state?.canUndo)}
          {tool(t("rich.redo"), <Redo2 className="ed-icon" aria-hidden />, undefined, () => chain()?.redo().run(), !state?.canRedo)}
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
