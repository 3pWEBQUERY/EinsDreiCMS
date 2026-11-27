import type { RichTextDocument, RichTextMark, RichTextNode } from "@einsdrei/cms";
import { Fragment, type ReactNode } from "react";

const SAFE_LINK = /^(https?:|mailto:|tel:|\/|#)/i;

function applyMarks(text: ReactNode, marks: readonly RichTextMark[] = []): ReactNode {
  return marks.reduce<ReactNode>((child, mark) => {
    switch (mark.type) {
      case "bold":
        return <strong>{child}</strong>;
      case "italic":
        return <em>{child}</em>;
      case "strike":
        return <s>{child}</s>;
      case "code":
        return <code>{child}</code>;
      case "underline":
        return <u>{child}</u>;
      case "link": {
        const href = typeof mark.attrs?.href === "string" ? mark.attrs.href : "";
        if (!SAFE_LINK.test(href)) {
          return child;
        }
        const external = /^https?:/i.test(href);
        return (
          <a href={href} {...(external ? { rel: "noopener noreferrer" } : {})}>
            {child}
          </a>
        );
      }
      default:
        return child;
    }
  }, text);
}

function renderNodes(nodes: readonly RichTextNode[] = [], headingOffset: number): ReactNode {
  return nodes.map((node, index) => <Fragment key={index}>{renderNode(node, headingOffset)}</Fragment>);
}

function renderNode(node: RichTextNode, headingOffset: number): ReactNode {
  const children = renderNodes(node.content, headingOffset);
  switch (node.type) {
    case "text":
      return applyMarks(node.text ?? "", node.marks);
    case "paragraph":
      return <p>{children}</p>;
    case "heading": {
      const level = Math.min(6, Math.max(2, Number(node.attrs?.level ?? 2) + headingOffset));
      const Tag = `h${String(level)}` as "h2";
      return <Tag>{children}</Tag>;
    }
    case "bulletList":
      return <ul>{children}</ul>;
    case "orderedList":
      return <ol>{children}</ol>;
    case "listItem":
      return <li>{children}</li>;
    case "blockquote":
      return <blockquote>{children}</blockquote>;
    case "hardBreak":
      return <br />;
    case "horizontalRule":
      return <hr />;
    case "codeBlock":
      return (
        <pre>
          <code>{children}</code>
        </pre>
      );
    default:
      return children;
  }
}

/** Rich-Text aus dem CMS als HTML, ohne innerHTML. `headingOffset` verschiebt Überschriftenebenen. */
export function RichText({
  value,
  className,
  headingOffset = 0,
  mark,
  editable = false,
}: {
  value: RichTextDocument | null;
  className?: string;
  headingOffset?: number;
  /** Markierung für den Live-Editor. */
  mark?: Record<string, string>;
  /** Im Bearbeiten-Modus auch leer darstellen (mit Platzhalter). */
  editable?: boolean;
}) {
  if (!value && !editable) {
    return null;
  }
  return (
    <div className={className ?? "l-prose"} {...mark}>
      {value ? renderNodes(value.content, headingOffset) : null}
    </div>
  );
}
