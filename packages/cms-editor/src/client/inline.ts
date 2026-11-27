/**
 * Einfacher Text direkt an Ort und Stelle: Das markierte Element wird bearbeitbar
 * (`contenteditable`). React setzt bei reinen Textinhalten später ohnehin `textContent`,
 * daher bleibt das Element nach dem Speichern und Neudarstellen konsistent.
 */
export function startPlainEdit(
  element: HTMLElement,
  options: { multiline: boolean; onInput: (text: string) => void; onEnd: () => void },
): () => void {
  try {
    element.contentEditable = "plaintext-only";
  } catch {
    element.contentEditable = "true";
  }
  element.setAttribute("data-ed-editing", "");
  element.focus();
  const selection = window.getSelection();
  if (selection) {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  const onInput = () => {
    options.onInput(element.innerText.replace(/\n$/, ""));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" || (event.key === "Enter" && !options.multiline && !event.shiftKey)) {
      event.preventDefault();
      element.blur();
    }
  };
  const onPaste = (event: ClipboardEvent) => {
    // Nur Text einfügen, keine Formatierung von anderswo.
    event.preventDefault();
    const raw = event.clipboardData?.getData("text/plain") ?? "";
    const text = options.multiline ? raw : raw.replace(/\s*\n\s*/g, " ");
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (!selection || !range || !element.contains(range.commonAncestorContainer)) {
      return;
    }
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    element.normalize();
    onInput();
  };
  let ended = false;
  const stop = () => {
    if (ended) {
      return;
    }
    ended = true;
    element.removeEventListener("input", onInput);
    element.removeEventListener("keydown", onKeyDown);
    element.removeEventListener("paste", onPaste);
    element.removeEventListener("blur", stop);
    element.removeAttribute("contenteditable");
    element.removeAttribute("data-ed-editing");
    options.onEnd();
  };
  element.addEventListener("input", onInput);
  element.addEventListener("keydown", onKeyDown);
  element.addEventListener("paste", onPaste);
  element.addEventListener("blur", stop);
  return stop;
}

/** Ein Bild sofort tauschen (bis die Seite neu dargestellt ist). */
export function swapImage(element: HTMLElement, image: { url: string; alt: string; sources: { format: string; width: number; url: string }[] }): void {
  const img = element.matches("img") ? (element) : element.querySelector("img");
  if (!img) {
    return;
  }
  const picture = img.closest("picture");
  for (const format of ["avif", "webp"]) {
    const source = picture?.querySelector<HTMLSourceElement>(`source[type="image/${format}"]`);
    if (source) {
      source.srcset = image.sources
        .filter((candidate) => candidate.format === format)
        .map((candidate) => `${candidate.url} ${String(candidate.width)}w`)
        .join(", ");
    }
  }
  img.src = image.sources.find((candidate) => candidate.format === "webp" && candidate.width >= 960)?.url ?? image.url;
  img.alt = image.alt;
}
