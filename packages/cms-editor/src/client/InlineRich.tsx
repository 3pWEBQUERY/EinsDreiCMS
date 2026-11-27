"use client";

import { useEditorTexts } from "./i18n.js";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import type { RichTextDocument } from "@einsdrei/cms";
import { Bold, Heading2, Italic, List, ListOrdered } from "lucide-react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

const EMPTY: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

interface Props {
  /** Das dargestellte Element; es wird während der Bearbeitung durch den Editor ersetzt. */
  target: HTMLElement;
  label: string;
  value: RichTextDocument | null;
  onChange: (value: RichTextDocument | null) => void;
  onEnd: () => void;
}

/** Rich-Text direkt an Ort und Stelle, mit derselben Schrift wie auf der Seite. */
export function InlineRich({ target, label, value, onChange, onEnd }: Props) {
  const tx = useEditorTexts();
  const host = useRef<HTMLDivElement | null>(null);
  if (!host.current) {
    const element = document.createElement("div");
    element.className = `${target.className} ed-live-rich`;
    host.current = element;
  }
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false, autolink: true, protocols: ["https", "mailto", "tel"] } })],
    content: (value ?? EMPTY) as unknown as JSONContent,
    editorProps: { attributes: { role: "textbox", "aria-multiline": "true", "aria-label": label, class: "ed-live-rich__content" } },
    onUpdate: ({ editor: current }) => {
      onChange(current.isEmpty ? null : (current.getJSON() as RichTextDocument));
    },
  });

  useEffect(() => {
    const element = host.current;
    if (!element) {
      return;
    }
    target.after(element);
    target.setAttribute("data-ed-hidden", "");
    return () => {
      element.remove();
      target.removeAttribute("data-ed-hidden");
    };
  }, [target]);

  useEffect(() => {
    if (!editor) {
      return;
    }
    editor.commands.focus("end");
    const element = host.current;
    const leave = (event: FocusEvent) => {
      if (element && event.relatedTarget instanceof Node && element.contains(event.relatedTarget)) {
        return;
      }
      onEnd();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onEnd();
      }
    };
    element?.addEventListener("focusout", leave);
    element?.addEventListener("keydown", escape);
    return () => {
      element?.removeEventListener("focusout", leave);
      element?.removeEventListener("keydown", escape);
    };
  }, [editor, onEnd]);

  const button = (name: string, active: boolean, run: () => void, icon: React.ReactNode) => (
    <button
      type="button"
      className="ed-live-rich__button"
      aria-label={name}
      title={name}
      aria-pressed={active}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={run}
    >
      {icon}
    </button>
  );
  return createPortal(
    <>
      <div className="ed-live-rich__toolbar" role="toolbar" aria-label={tx.formatting(label)}>
        {editor ? (
          <>
            {button(tx.bold, editor.isActive("bold"), () => editor.chain().focus().toggleBold().run(), <Bold className="ed-icon" aria-hidden />)}
            {button(tx.italic, editor.isActive("italic"), () => editor.chain().focus().toggleItalic().run(), <Italic className="ed-icon" aria-hidden />)}
            {button(tx.subheading, editor.isActive("heading", { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run(), <Heading2 className="ed-icon" aria-hidden />)}
            {button(tx.bulletList, editor.isActive("bulletList"), () => editor.chain().focus().toggleBulletList().run(), <List className="ed-icon" aria-hidden />)}
            {button(tx.orderedList, editor.isActive("orderedList"), () => editor.chain().focus().toggleOrderedList().run(), <ListOrdered className="ed-icon" aria-hidden />)}
          </>
        ) : null}
      </div>
      <EditorContent editor={editor} />
    </>,
    host.current,
  );
}
