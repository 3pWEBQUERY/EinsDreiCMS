-- EinsDrei-CMS Migration 0007_eigene_inhaltstypen
-- Erzeugt am 2026-11-27T22:44:39.171Z aus der Konfiguration. Vor dem Einchecken prüfen.

CREATE TABLE "einsdrei_content_types" (
  "id" uuid NOT NULL,
  "slug" text NOT NULL,
  "kind" text NOT NULL,
  "definition" jsonb NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "einsdrei_content_types_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "einsdrei_schema_log" (
  "id" uuid NOT NULL,
  "slug" text NOT NULL,
  "action" text NOT NULL,
  "changes" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "statements" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "einsdrei_schema_log_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "einsdrei_content_types" ADD CONSTRAINT "einsdrei_content_types_kind_check" CHECK ("kind" IN ('collection', 'global'));

CREATE UNIQUE INDEX "einsdrei_content_types_slug_key" ON "einsdrei_content_types" ("slug");

ALTER TABLE "einsdrei_schema_log" ADD CONSTRAINT "einsdrei_schema_log_action_check" CHECK ("action" IN ('create', 'update', 'delete'));

CREATE INDEX "einsdrei_schema_log_slug_idx" ON "einsdrei_schema_log" ("slug");

CREATE INDEX "einsdrei_schema_log_created_at_idx" ON "einsdrei_schema_log" ("created_at");

ALTER TABLE "einsdrei_content_types" ADD CONSTRAINT "einsdrei_content_types_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "einsdrei_schema_log" ADD CONSTRAINT "einsdrei_schema_log_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;
