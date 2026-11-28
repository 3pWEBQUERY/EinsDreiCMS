/**
 * Speicher für Mediendateien: lokal (Entwicklung, Tests) oder ein S3-kompatibler Bucket
 * (produktiv, z. B. Railway Buckets). Schlüssel sind relative Pfade wie `<id>/640.avif`.
 */
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";
import { CmsError } from "../errors.js";

export interface StoredFile {
  body: Uint8Array | ReadableStream<Uint8Array>;
  contentType: string | undefined;
  size: number | undefined;
}

export interface MediaStorage {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** `null`, wenn es die Datei nicht gibt. */
  get(key: string): Promise<StoredFile | null>;
  /** Fehlende Dateien gelten als gelöscht. */
  delete(keys: readonly string[]): Promise<void>;
  /** Gibt es die Datei? (Für Sicherungen: nur Neues kopieren.) Ohne diese Methode wird `get` verwendet. */
  has?(key: string): Promise<boolean>;
}

/** Gibt es die Datei? Nutzt `has`, sonst `get` (und verwirft den Inhalt). */
export async function storageHas(storage: MediaStorage, key: string): Promise<boolean> {
  if (storage.has) {
    return storage.has(key);
  }
  const file = await storage.get(key);
  if (file && file.body instanceof ReadableStream) {
    await file.body.cancel();
  }
  return file !== null;
}

const KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]*(?:\/[a-zA-Z0-9][a-zA-Z0-9._-]*)*$/;

export function assertStorageKey(key: string): void {
  if (!KEY_PATTERN.test(key) || key.includes("..")) {
    throw new CmsError(`Ungültiger Speicherschlüssel «${key}».`);
  }
}

const CONTENT_TYPES: Record<string, string> = {
  ".avif": "image/avif",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

/** Dateien in einem Ordner auf der Festplatte. */
export function localMediaStorage(directory: string): MediaStorage {
  const root = path.resolve(directory);
  const resolve = (key: string): string => {
    assertStorageKey(key);
    return path.join(root, ...key.split("/"));
  };
  return {
    async put(key, body) {
      const file = resolve(key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, body);
    },
    async get(key) {
      try {
        const body = new Uint8Array(await readFile(resolve(key)));
        return { body, contentType: CONTENT_TYPES[path.extname(key).toLowerCase()], size: body.byteLength };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          return null;
        }
        throw error;
      }
    },
    async has(key) {
      return stat(resolve(key)).then(
        (info) => info.isFile(),
        () => false,
      );
    },
    async delete(keys) {
      for (const key of keys) {
        await rm(resolve(key), { force: true });
      }
      // Leere Ordner der Medien aufräumen.
      for (const dir of new Set(keys.map((key) => path.dirname(resolve(key))))) {
        if (dir !== root) {
          await rm(dir, { recursive: false, force: true }).catch(() => undefined);
        }
      }
    },
  };
}

export interface S3StorageOptions {
  /** z. B. `https://t3.storageapi.dev` (Railway) */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Standard: `auto` */
  region?: string;
  /** Pfad-Adressierung (`endpoint/bucket/key`) statt `bucket.endpoint/key`. Standard: `false`. */
  forcePathStyle?: boolean;
}

/** S3-kompatibler Bucket (signiert mit AWS Signature V4). */
export function s3MediaStorage(options: S3StorageOptions): MediaStorage {
  const client = new AwsClient({
    accessKeyId: options.accessKeyId,
    secretAccessKey: options.secretAccessKey,
    service: "s3",
    region: options.region ?? "auto",
  });
  const endpoint = new URL(options.endpoint);
  const objectUrl = (key: string): string => {
    assertStorageKey(key);
    const encoded = key.split("/").map(encodeURIComponent).join("/");
    return options.forcePathStyle
      ? `${endpoint.origin}/${encodeURIComponent(options.bucket)}/${encoded}`
      : `${endpoint.protocol}//${options.bucket}.${endpoint.host}/${encoded}`;
  };
  const fail = async (response: Response, action: string): Promise<never> => {
    const text = await response.text().catch(() => "");
    throw new CmsError(`Medienspeicher: ${action} fehlgeschlagen (HTTP ${String(response.status)}). ${text.slice(0, 200)}`);
  };
  return {
    async put(key, body, contentType) {
      const response = await client.fetch(objectUrl(key), {
        method: "PUT",
        body,
        headers: { "content-type": contentType, "content-length": String(body.byteLength) },
      });
      if (!response.ok) {
        await fail(response, `Hochladen von «${key}»`);
      }
    },
    async get(key) {
      const response = await client.fetch(objectUrl(key), { method: "GET" });
      if (response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      if (!response.ok || !response.body) {
        return fail(response, `Lesen von «${key}»`);
      }
      const length = response.headers.get("content-length");
      return {
        body: response.body,
        contentType: response.headers.get("content-type") ?? undefined,
        size: length === null ? undefined : Number(length),
      };
    },
    async has(key) {
      const response = await client.fetch(objectUrl(key), { method: "HEAD" });
      await response.body?.cancel();
      if (response.status === 404) {
        return false;
      }
      if (!response.ok) {
        return fail(response, `Prüfen von «${key}»`);
      }
      return true;
    },
    async delete(keys) {
      for (const key of keys) {
        const response = await client.fetch(objectUrl(key), { method: "DELETE" });
        if (!response.ok && response.status !== 404) {
          await fail(response, `Löschen von «${key}»`);
        }
        await response.body?.cancel();
      }
    },
  };
}
