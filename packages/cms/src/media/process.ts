/**
 * Bildverarbeitung: Ausrichtung nach EXIF, Metadaten entfernen (z. B. GPS-Position),
 * Bildgrössen in AVIF und WebP. Das Original wird ohne Metadaten neu gespeichert.
 */
import sharp, { type Metadata, type Sharp } from "sharp";
import { ValidationError } from "../errors.js";

export const IMAGE_WIDTHS = [320, 640, 960, 1280, 1920, 2560] as const;

const INPUT_FORMATS: Record<string, { mime: string; ext: string }> = {
  jpeg: { mime: "image/jpeg", ext: "jpg" },
  png: { mime: "image/png", ext: "png" },
  webp: { mime: "image/webp", ext: "webp" },
  heif: { mime: "image/avif", ext: "avif" },
};

export interface ProcessedFile {
  /** Teil des Speicherschlüssels nach `<id>/`. */
  name: string;
  body: Uint8Array;
  contentType: string;
}

export interface ProcessedVariant {
  format: "avif" | "webp";
  width: number;
  height: number;
  name: string;
  size: number;
}

export interface ProcessedImage {
  mimeType: string;
  width: number;
  height: number;
  original: ProcessedFile;
  variants: ProcessedVariant[];
  files: ProcessedFile[];
}

export async function processImage(input: Uint8Array): Promise<ProcessedImage> {
  let metadata: Metadata;
  try {
    metadata = await sharp(input, { failOn: "error" }).metadata();
  } catch {
    throw new ValidationError([{ path: "file", message: "Die Datei ist kein lesbares Bild." }]);
  }
  const format = metadata.format === "heif" && metadata.compression !== "av1" ? undefined : INPUT_FORMATS[metadata.format];
  if (!format) {
    throw new ValidationError([{ path: "file", message: "Erlaubt sind JPEG, PNG, WebP und AVIF." }]);
  }
  if ((metadata.pages ?? 1) > 1) {
    throw new ValidationError([{ path: "file", message: "Animierte Bilder werden nicht unterstützt." }]);
  }
  // Ausrichtung anwenden; ohne withMetadata() entfernt sharp EXIF, XMP und GPS-Angaben.
  const base = sharp(input, { failOn: "error" }).rotate();
  const originalBody = await encodeOriginal(base.clone(), metadata.format);
  const { width, height } = await sharp(originalBody).metadata();
  if (!width || !height) {
    throw new ValidationError([{ path: "file", message: "Bildgrösse unbekannt." }]);
  }

  const widths = [...new Set([...IMAGE_WIDTHS.filter((candidate) => candidate < width), Math.min(width, IMAGE_WIDTHS.at(-1) ?? width)])];
  const original: ProcessedFile = { name: `original.${format.ext}`, body: originalBody, contentType: format.mime };
  const files: ProcessedFile[] = [original];
  const variants: ProcessedVariant[] = [];
  for (const targetWidth of widths) {
    const resized = base.clone().resize({ width: targetWidth, withoutEnlargement: true });
    const avif = await resized.clone().avif({ quality: 55, effort: 2 }).toBuffer({ resolveWithObject: true });
    const webp = await resized.clone().webp({ quality: 78 }).toBuffer({ resolveWithObject: true });
    for (const [kind, output] of [
      ["avif", avif],
      ["webp", webp],
    ] as const) {
      const name = `${String(output.info.width)}.${kind}`;
      files.push({ name, body: new Uint8Array(output.data), contentType: `image/${kind}` });
      variants.push({ format: kind, width: output.info.width, height: output.info.height, name, size: output.data.byteLength });
    }
  }
  return {
    mimeType: format.mime,
    width,
    height,
    original,
    variants,
    files,
  };
}

async function encodeOriginal(image: Sharp, format: string | undefined): Promise<Uint8Array> {
  switch (format) {
    case "png":
      return new Uint8Array(await image.png({ compressionLevel: 9 }).toBuffer());
    case "webp":
      return new Uint8Array(await image.webp({ quality: 90 }).toBuffer());
    case "heif":
      return new Uint8Array(await image.avif({ quality: 70 }).toBuffer());
    default:
      return new Uint8Array(await image.jpeg({ quality: 90, mozjpeg: true }).toBuffer());
  }
}
