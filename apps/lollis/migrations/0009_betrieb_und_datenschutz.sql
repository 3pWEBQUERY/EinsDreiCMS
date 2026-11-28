-- EinsDrei-CMS Migration 0009_betrieb_und_datenschutz
-- Erzeugt am 2026-11-28T14:37:53.261Z aus der Konfiguration. Vor dem Einchecken prüfen.

CREATE TABLE "einsdrei_audit_log" (
  "id" uuid NOT NULL,
  "actor_id" uuid,
  "kind" text NOT NULL,
  "slug" text NOT NULL,
  "entry_id" text,
  "title" text,
  "action" text NOT NULL,
  "locale" text,
  "details" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "einsdrei_audit_log_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "einsdrei_scheduled" (
  "id" uuid NOT NULL,
  "kind" text NOT NULL,
  "slug" text NOT NULL,
  "entry_id" text DEFAULT '' NOT NULL,
  "locale" text DEFAULT '' NOT NULL,
  "publish_at" timestamp(3) with time zone NOT NULL,
  "author_id" uuid,
  "error" text,
  "failed_at" timestamp(3) with time zone,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "einsdrei_scheduled_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "einsdrei_audit_log" ADD CONSTRAINT "einsdrei_audit_log_kind_check" CHECK ("kind" IN ('collection', 'global', 'media', 'user'));

CREATE INDEX "einsdrei_audit_log_created_at_idx" ON "einsdrei_audit_log" ("created_at");

CREATE INDEX "einsdrei_audit_log_slug_entry_id_idx" ON "einsdrei_audit_log" ("slug", "entry_id");

CREATE INDEX "einsdrei_audit_log_actor_id_idx" ON "einsdrei_audit_log" ("actor_id");

ALTER TABLE "einsdrei_scheduled" ADD CONSTRAINT "einsdrei_scheduled_kind_check" CHECK ("kind" IN ('collection', 'global'));

CREATE UNIQUE INDEX "einsdrei_scheduled_slug_entry_id_locale_key" ON "einsdrei_scheduled" ("slug", "entry_id", "locale");

CREATE INDEX "einsdrei_scheduled_publish_at_idx" ON "einsdrei_scheduled" ("publish_at");

ALTER TABLE "einsdrei_audit_log" ADD CONSTRAINT "einsdrei_audit_log_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "einsdrei_scheduled" ADD CONSTRAINT "einsdrei_scheduled_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;
