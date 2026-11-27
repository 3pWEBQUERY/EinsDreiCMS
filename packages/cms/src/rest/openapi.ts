/**
 * OpenAPI-3.1-Beschreibung der REST-Schnittstelle, erzeugt aus der Konfiguration.
 * Daraus lassen sich z. B. Swift-Typen für iOS-Apps ableiten (swift-openapi-generator).
 */
import { localizedText } from "../i18n/ui.js";
import type { CmsConfig } from "../config/define.js";
import { optionValue, type Field, type Fields } from "../config/fields.js";

type Schema = Record<string, unknown>;

function nullable(schema: Schema): Schema {
  return { anyOf: [schema, { type: "null" }] };
}

function pascal(slug: string): string {
  return slug
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

function fieldSchema(definition: Field, mode: "output" | "input"): Schema {
  const description = definition.label ? { description: definition.label } : {};
  switch (definition.type) {
    case "text":
      return nullable({
        type: "string",
        ...(definition.minLength === undefined ? {} : { minLength: definition.minLength }),
        ...(definition.maxLength === undefined ? {} : { maxLength: definition.maxLength }),
        ...description,
      });
    case "richText":
      return nullable({ $ref: "#/components/schemas/RichTextDocument", ...description });
    case "number":
      return nullable({
        type: definition.integer ? "integer" : "number",
        ...(definition.min === undefined ? {} : { minimum: definition.min }),
        ...(definition.max === undefined ? {} : { maximum: definition.max }),
        ...description,
      });
    case "date":
      return nullable({ type: "string", format: definition.mode === "date" ? "date" : "date-time", ...description });
    case "select": {
      const values = { type: "string", enum: definition.options.map(optionValue) };
      return definition.hasMany ? { type: "array", items: values, uniqueItems: true, ...description } : nullable({ ...values, ...description });
    }
    case "checkbox":
      return { type: "boolean", ...description };
    case "relationship": {
      const id = { type: "string", format: "uuid", description: `ID eines Eintrags aus «${definition.to}»` };
      return definition.hasMany ? { type: "array", items: id, uniqueItems: true } : nullable(id);
    }
    case "image":
      return mode === "input"
        ? nullable({ type: "string", format: "uuid", description: "ID eines Bilds aus der Mediathek" })
        : nullable({ $ref: "#/components/schemas/MediaRef", ...description });
    case "blocks":
      return {
        type: "array",
        items: {
          oneOf: definition.blocks.map((block) =>
            objectSchema(block.fields, mode, {}, false, {
              id: { type: "string", format: "uuid" },
              type: { const: block.slug },
              version: { type: "integer", const: block.version },
            }),
          ),
        },
        ...(definition.maxBlocks === undefined ? {} : { maxItems: definition.maxBlocks }),
        ...description,
      };
    case "group":
      return objectSchema(definition.fields, mode, description);
    case "list":
      return {
        type: "array",
        items: objectSchema(definition.fields, mode, {}, true),
        ...(definition.maxRows === undefined ? {} : { maxItems: definition.maxRows }),
        ...description,
      };
  }
}

function objectSchema(fields: Fields, mode: "output" | "input", extra: Schema, withId = false, leading: Record<string, Schema> = {}): Schema {
  const properties: Record<string, Schema> = { ...leading };
  if (withId) {
    properties.id = { type: "string", format: "uuid" };
  }
  for (const [name, definition] of Object.entries(fields)) {
    properties[name] = fieldSchema(definition, mode);
  }
  return {
    type: "object",
    properties,
    additionalProperties: false,
    ...(mode === "output" ? { required: Object.keys(properties) } : {}),
    ...extra,
  };
}

const errorResponse = { $ref: "#/components/responses/Error" };
const status = { type: "string", enum: ["draft", "published"] };

export function buildOpenApi(config: CmsConfig, options: { title: string; serverUrl: string }): Schema {
  const schemas: Record<string, Schema> = {
    RichTextDocument: {
      type: "object",
      description: "Tiptap-/ProseMirror-Dokument",
      properties: { type: { const: "doc" }, content: { type: "array", items: { type: "object" } } },
      required: ["type", "content"],
    },
    MediaRef: {
      type: "object",
      description: "Bild aus der Mediathek mit Bildgrössen (AVIF/WebP) und Fokuspunkt",
      properties: {
        id: { type: "string", format: "uuid" },
        url: { type: "string" },
        alt: { type: "string" },
        width: { type: "integer" },
        height: { type: "integer" },
        mimeType: { type: "string" },
        focalPoint: {
          type: "object",
          properties: { x: { type: "number", minimum: 0, maximum: 1 }, y: { type: "number", minimum: 0, maximum: 1 } },
          required: ["x", "y"],
        },
        sources: {
          type: "array",
          items: {
            type: "object",
            properties: {
              format: { type: "string", enum: ["avif", "webp"] },
              width: { type: "integer" },
              height: { type: "integer" },
              url: { type: "string" },
            },
            required: ["format", "width", "height", "url"],
          },
        },
      },
      required: ["id", "url", "alt", "width", "height", "mimeType", "focalPoint", "sources"],
    },
    Error: {
      type: "object",
      properties: {
        error: {
          type: "object",
          properties: {
            code: { type: "string" },
            message: { type: "string" },
            issues: { type: "array", items: { type: "object", properties: { path: { type: "string" }, message: { type: "string" } } } },
          },
          required: ["code", "message"],
        },
      },
      required: ["error"],
    },
  };
  const paths: Record<string, Schema> = {};
  const localeParams = [
    { name: "locale", in: "query", schema: { type: "string" } },
    { name: "fallback", in: "query", schema: { type: "boolean", default: true } },
  ];
  const idParam = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
  const writeBody = (name: string) => ({
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          properties: {
            data: { $ref: `#/components/schemas/${name}Input` },
            status,
            locale: { type: "string" },
            expectedUpdatedAt: nullable({
              type: "string",
              format: "date-time",
              description: "Geladener Versionsstand (updatedAt). Weicht er ab: 409 edit_conflict statt Überschreiben.",
            }),
          },
          required: ["data"],
        },
      },
    },
  });
  const draftParam = { name: "draft", in: "query", description: "Arbeitsstand mit Entwurf (nur Bearbeitende)", schema: { type: "boolean" } };
  const draftProps = {
    publishedAt: nullable({ type: "string", format: "date-time" }),
    hasDraft: { type: "boolean", description: "Es gibt unveröffentlichte Änderungen" },
    draftUpdatedAt: nullable({ type: "string", format: "date-time" }),
  };
  schemas.VersionList = {
    type: "object",
    properties: {
      docs: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            number: { type: "integer" },
            authorId: nullable({ type: "string", format: "uuid" }),
            createdAt: { type: "string", format: "date-time" },
          },
          required: ["id", "number", "authorId", "createdAt"],
        },
      },
    },
    required: ["docs"],
  };
  const versionIdParam = { name: "versionId", in: "path", required: true, schema: { type: "string", format: "uuid" } };
  const ok = (ref: string) => ({ description: "OK", content: { "application/json": { schema: { $ref: ref } } } });
  const errors = { "401": errorResponse, "403": errorResponse, "404": errorResponse, "422": errorResponse, "429": errorResponse };

  for (const collection of config.collections) {
    const name = pascal(collection.slug);
    schemas[`${name}Doc`] = objectSchema(collection.fields, "output", {
      properties: {
        id: { type: "string", format: "uuid" },
        status,
        authorId: nullable({ type: "string", format: "uuid" }),
        createdAt: { type: "string", format: "date-time" },
        updatedAt: { type: "string", format: "date-time" },
        deletedAt: nullable({ type: "string", format: "date-time" }),
        ...draftProps,
        ...(objectSchema(collection.fields, "output", {}).properties as Schema),
      },
    });
    (schemas[`${name}Doc`] as { required: string[] }).required = Object.keys(
      (schemas[`${name}Doc`] as { properties: Schema }).properties,
    );
    schemas[`${name}Input`] = objectSchema(collection.fields, "input", {});
    schemas[`${name}List`] = {
      type: "object",
      properties: {
        docs: { type: "array", items: { $ref: `#/components/schemas/${name}Doc` } },
        totalDocs: { type: "integer" },
        limit: { type: "integer" },
        page: { type: "integer" },
        totalPages: { type: "integer" },
        hasPrevPage: { type: "boolean" },
        hasNextPage: { type: "boolean" },
      },
      required: ["docs", "totalDocs", "limit", "page", "totalPages", "hasPrevPage", "hasNextPage"],
    };
    const label = localizedText(collection.labels?.plural, "de") ?? collection.slug;
    paths[`/${collection.slug}`] = {
      get: {
        operationId: `list${name}`,
        summary: `${label} auflisten`,
        tags: [label],
        parameters: [
          { name: "where", in: "query", description: 'Filter als JSON, z. B. {"title":{"contains":"x"}}', schema: { type: "string" } },
          { name: "sort", in: "query", description: "Feldpfade, mit - absteigend, durch Komma getrennt", schema: { type: "string" } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 500, default: 20 } },
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "status", in: "query", schema: status },
          { name: "trash", in: "query", schema: { type: "string", enum: ["exclude", "include", "only"] } },
          ...localeParams,
        ],
        responses: { "200": ok(`#/components/schemas/${name}List`), ...errors },
      },
      post: {
        operationId: `create${name}`,
        summary: `${localizedText(collection.labels?.singular, "de") ?? collection.slug} anlegen`,
        tags: [label],
        requestBody: writeBody(name),
        responses: { "201": ok(`#/components/schemas/${name}Doc`), ...errors },
      },
    };
    paths[`/${collection.slug}/{id}`] = {
      get: {
        operationId: `get${name}`,
        tags: [label],
        parameters: [idParam, ...localeParams, draftParam, { name: "trash", in: "query", schema: { type: "string", enum: ["include"] } }],
        responses: { "200": ok(`#/components/schemas/${name}Doc`), ...errors },
      },
      patch: {
        operationId: `update${name}`,
        summary: "Speichern; ohne status=published bleibt der veröffentlichte Stand sichtbar (Änderung als Entwurf)",
        tags: [label],
        parameters: [idParam],
        requestBody: writeBody(name),
        responses: { "200": ok(`#/components/schemas/${name}Doc`), ...errors },
      },
      delete: {
        operationId: `delete${name}`,
        summary: "In den Papierkorb legen; mit permanent=true endgültig löschen (nur aus dem Papierkorb)",
        tags: [label],
        parameters: [idParam, { name: "permanent", in: "query", schema: { type: "boolean" } }],
        responses: { "204": { description: "Gelöscht" }, ...errors },
      },
    };
    paths[`/${collection.slug}/{id}/restore`] = {
      post: {
        operationId: `restore${name}`,
        summary: "Aus dem Papierkorb zurückholen",
        tags: [label],
        parameters: [idParam],
        responses: { "200": ok(`#/components/schemas/${name}Doc`), ...errors },
      },
    };
    paths[`/${collection.slug}/{id}/unpublish`] = {
      post: {
        operationId: `unpublish${name}`,
        summary: "Von der Website nehmen",
        tags: [label],
        parameters: [idParam],
        responses: { "200": ok(`#/components/schemas/${name}Doc`), ...errors },
      },
    };
    paths[`/${collection.slug}/{id}/draft`] = {
      delete: {
        operationId: `discard${name}Draft`,
        summary: "Entwurf verwerfen",
        tags: [label],
        parameters: [idParam],
        responses: { "200": ok(`#/components/schemas/${name}Doc`), ...errors },
      },
    };
    paths[`/${collection.slug}/{id}/versions`] = {
      get: {
        operationId: `list${name}Versions`,
        summary: "Versionsverlauf, neueste zuerst",
        tags: [label],
        parameters: [idParam],
        responses: { "200": ok("#/components/schemas/VersionList"), ...errors },
      },
    };
    paths[`/${collection.slug}/{id}/versions/{versionId}/restore`] = {
      post: {
        operationId: `restore${name}Version`,
        summary: "Frühere Version als Entwurf zurückholen",
        tags: [label],
        parameters: [idParam, versionIdParam],
        responses: { "200": ok(`#/components/schemas/${name}Doc`), ...errors },
      },
    };
  }

  for (const global of config.globals) {
    const name = pascal(global.slug);
    schemas[`${name}Global`] = objectSchema(global.fields, "output", {
      properties: {
        status,
        createdAt: nullable({ type: "string", format: "date-time" }),
        updatedAt: nullable({ type: "string", format: "date-time" }),
        ...draftProps,
        ...(objectSchema(global.fields, "output", {}).properties as Schema),
      },
    });
    (schemas[`${name}Global`] as { required: string[] }).required = Object.keys(
      (schemas[`${name}Global`] as { properties: Schema }).properties,
    );
    schemas[`${name}Input`] = objectSchema(global.fields, "input", {});
    paths[`/globals/${global.slug}`] = {
      get: {
        operationId: `get${name}`,
        tags: ["Einzeleinträge"],
        parameters: [...localeParams, draftParam],
        responses: { "200": ok(`#/components/schemas/${name}Global`), ...errors },
      },
      patch: {
        operationId: `update${name}`,
        tags: ["Einzeleinträge"],
        requestBody: writeBody(name),
        responses: { "200": ok(`#/components/schemas/${name}Global`), ...errors },
      },
    };
    paths[`/globals/${global.slug}/draft`] = {
      delete: {
        operationId: `discard${name}Draft`,
        summary: "Entwurf verwerfen",
        tags: ["Einzeleinträge"],
        responses: { "200": ok(`#/components/schemas/${name}Global`), ...errors },
      },
    };
    paths[`/globals/${global.slug}/versions`] = {
      get: {
        operationId: `list${name}Versions`,
        tags: ["Einzeleinträge"],
        responses: { "200": ok("#/components/schemas/VersionList"), ...errors },
      },
    };
    paths[`/globals/${global.slug}/versions/{versionId}/restore`] = {
      post: {
        operationId: `restore${name}Version`,
        tags: ["Einzeleinträge"],
        parameters: [versionIdParam],
        responses: { "200": ok(`#/components/schemas/${name}Global`), ...errors },
      },
    };
  }

  const authBody = (properties: Schema, required: string[]) => ({
    required: true,
    content: { "application/json": { schema: { type: "object", properties, required } } },
  });
  paths["/auth/login"] = {
    post: {
      operationId: "login",
      summary: "Anmelden. Mit mode=token erhält eine App ein Zugriffstoken statt eines Cookies.",
      tags: ["Anmeldung"],
      security: [],
      requestBody: authBody(
        { email: { type: "string" }, password: { type: "string" }, mode: { type: "string", enum: ["cookie", "token"] } },
        ["email", "password"],
      ),
      responses: { "200": { description: "Angemeldet oder zweiter Schritt nötig" }, "401": errorResponse, "429": errorResponse },
    },
  };
  paths["/auth/login/2fa"] = {
    post: {
      operationId: "loginTwoFactor",
      tags: ["Anmeldung"],
      security: [],
      requestBody: authBody(
        { challenge: { type: "string" }, code: { type: "string" }, mode: { type: "string", enum: ["cookie", "token"] } },
        ["challenge", "code"],
      ),
      responses: { "200": { description: "Angemeldet" }, "401": errorResponse, "422": errorResponse, "429": errorResponse },
    },
  };
  paths["/auth/logout"] = { post: { operationId: "logout", tags: ["Anmeldung"], responses: { "204": { description: "Abgemeldet" } } } };
  paths["/auth/me"] = { get: { operationId: "me", tags: ["Anmeldung"], responses: { "200": { description: "Angemeldeter Benutzer und Rechte" }, "401": errorResponse } } };

  return {
    openapi: "3.1.0",
    info: { title: `${options.title} – EinsDrei-CMS`, version: "1" },
    servers: [{ url: options.serverUrl }],
    security: [{ cookieAuth: [] }, { bearerAuth: [] }],
    paths,
    components: {
      schemas,
      responses: {
        Error: { description: "Fehler", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
      },
      securitySchemes: {
        cookieAuth: { type: "apiKey", in: "cookie", name: "einsdrei_session" },
        bearerAuth: { type: "http", scheme: "bearer", description: "App-Zugriffstoken (beginnt mit ed_)" },
      },
    },
  };
}
