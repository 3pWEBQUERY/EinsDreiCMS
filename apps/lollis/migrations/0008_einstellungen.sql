-- EinsDrei-CMS Migration 0008_einstellungen
-- Erzeugt am 2026-11-28T09:15:01.471Z aus der Konfiguration. Vor dem Einchecken prüfen.

CREATE TABLE "site_settings" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "singleton" boolean DEFAULT true NOT NULL,
  "brand_site_name" text,
  "brand_logo_light_id" uuid,
  "brand_logo_dark_id" uuid,
  "brand_favicon_id" uuid,
  "seo_title_suffix" text,
  "seo_share_image_id" uuid,
  "seo_no_index" boolean DEFAULT false NOT NULL,
  "colors_accent_light" text,
  "colors_accent_dark" text,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "site_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "site_settings_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "seo_description" text,
  CONSTRAINT "site_settings_locales_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "site_settings_social" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "network" text,
  "url" text,
  "label" text,
  CONSTRAINT "site_settings_social_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "site_settings_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "site_settings_versions_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_status_check" CHECK ("status" IN ('draft', 'published'));

ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_singleton_check" CHECK ("singleton");

CREATE UNIQUE INDEX "site_settings_singleton_key" ON "site_settings" ("singleton");

CREATE INDEX "site_settings_brand_logo_light_id_idx" ON "site_settings" ("brand_logo_light_id");

CREATE INDEX "site_settings_brand_logo_dark_id_idx" ON "site_settings" ("brand_logo_dark_id");

CREATE INDEX "site_settings_brand_favicon_id_idx" ON "site_settings" ("brand_favicon_id");

CREATE INDEX "site_settings_seo_share_image_id_idx" ON "site_settings" ("seo_share_image_id");

CREATE UNIQUE INDEX "site_settings_locales_parent_id_locale_key" ON "site_settings_locales" ("parent_id", "locale");

ALTER TABLE "site_settings_social" ADD CONSTRAINT "site_settings_social_network_check" CHECK ("network" IN ('instagram', 'facebook', 'tiktok', 'x', 'youtube', 'linkedin', 'whatsapp', 'telegram', 'other'));

CREATE INDEX "site_settings_social_parent_id_position_idx" ON "site_settings_social" ("parent_id", "position");

CREATE UNIQUE INDEX "site_settings_versions_parent_id_number_key" ON "site_settings_versions" ("parent_id", "number");

ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_brand_logo_light_id_fkey" FOREIGN KEY ("brand_logo_light_id") REFERENCES "einsdrei_media" ("id") ON DELETE SET NULL;

ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_brand_logo_dark_id_fkey" FOREIGN KEY ("brand_logo_dark_id") REFERENCES "einsdrei_media" ("id") ON DELETE SET NULL;

ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_brand_favicon_id_fkey" FOREIGN KEY ("brand_favicon_id") REFERENCES "einsdrei_media" ("id") ON DELETE SET NULL;

ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_seo_share_image_id_fkey" FOREIGN KEY ("seo_share_image_id") REFERENCES "einsdrei_media" ("id") ON DELETE SET NULL;

ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "site_settings_locales" ADD CONSTRAINT "site_settings_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "site_settings" ("id") ON DELETE CASCADE;

ALTER TABLE "site_settings_social" ADD CONSTRAINT "site_settings_social_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "site_settings" ("id") ON DELETE CASCADE;

ALTER TABLE "site_settings_versions" ADD CONSTRAINT "site_settings_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "site_settings" ("id") ON DELETE CASCADE;

ALTER TABLE "site_settings_versions" ADD CONSTRAINT "site_settings_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;
