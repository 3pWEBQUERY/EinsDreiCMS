-- EinsDrei-CMS Migration 0006_module_formulare_blog
-- Erzeugt am 2026-11-27T21:24:33.956Z aus der Konfiguration. Vor dem Einchecken prüfen.

CREATE TABLE "forms" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "slug" text,
  "recipients" text,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "forms_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "forms_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "title" text,
  "intro" text,
  "submit_label" text,
  "success_message" text,
  CONSTRAINT "forms_locales_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "forms_fields" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "position" integer NOT NULL,
  "label" text,
  "type" text,
  "required" boolean DEFAULT false NOT NULL,
  "hint" text,
  "options" text,
  CONSTRAINT "forms_fields_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "forms_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "forms_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "form_submissions" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "subject" text,
  "form_id" uuid,
  "language" text,
  "email" text,
  "done" boolean DEFAULT false NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "form_submissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "form_submissions_values" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "label" text,
  "value" text,
  CONSTRAINT "form_submissions_values_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "form_submissions_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "form_submissions_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "posts" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "slug" text,
  "date" date,
  "category_id" uuid,
  "cover_id" uuid,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "posts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "posts_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "title" text,
  "excerpt" text,
  "body" jsonb,
  CONSTRAINT "posts_locales_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "posts_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "posts_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "post_categories" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "slug" text,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "post_categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "post_categories_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "name" text,
  CONSTRAINT "post_categories_locales_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "post_categories_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "post_categories_versions_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "forms" ADD CONSTRAINT "forms_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE UNIQUE INDEX "forms_slug_key" ON "forms" ("slug");

CREATE INDEX "forms_deleted_at_idx" ON "forms" ("deleted_at");

CREATE UNIQUE INDEX "forms_locales_parent_id_locale_key" ON "forms_locales" ("parent_id", "locale");

ALTER TABLE "forms_fields" ADD CONSTRAINT "forms_fields_type_check" CHECK ("type" IN ('text', 'email', 'tel', 'textarea', 'checkbox', 'select'));

CREATE INDEX "forms_fields_parent_id_locale_position_idx" ON "forms_fields" ("parent_id", "locale", "position");

CREATE UNIQUE INDEX "forms_versions_parent_id_number_key" ON "forms_versions" ("parent_id", "number");

ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE INDEX "form_submissions_form_id_idx" ON "form_submissions" ("form_id");

CREATE INDEX "form_submissions_deleted_at_idx" ON "form_submissions" ("deleted_at");

CREATE INDEX "form_submissions_values_parent_id_position_idx" ON "form_submissions_values" ("parent_id", "position");

CREATE UNIQUE INDEX "form_submissions_versions_parent_id_number_key" ON "form_submissions_versions" ("parent_id", "number");

ALTER TABLE "posts" ADD CONSTRAINT "posts_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE UNIQUE INDEX "posts_slug_key" ON "posts" ("slug");

CREATE INDEX "posts_date_idx" ON "posts" ("date");

CREATE INDEX "posts_category_id_idx" ON "posts" ("category_id");

CREATE INDEX "posts_cover_id_idx" ON "posts" ("cover_id");

CREATE INDEX "posts_deleted_at_idx" ON "posts" ("deleted_at");

CREATE UNIQUE INDEX "posts_locales_parent_id_locale_key" ON "posts_locales" ("parent_id", "locale");

CREATE UNIQUE INDEX "posts_versions_parent_id_number_key" ON "posts_versions" ("parent_id", "number");

ALTER TABLE "post_categories" ADD CONSTRAINT "post_categories_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE UNIQUE INDEX "post_categories_slug_key" ON "post_categories" ("slug");

CREATE INDEX "post_categories_deleted_at_idx" ON "post_categories" ("deleted_at");

CREATE UNIQUE INDEX "post_categories_locales_parent_id_locale_key" ON "post_categories_locales" ("parent_id", "locale");

CREATE UNIQUE INDEX "post_categories_versions_parent_id_number_key" ON "post_categories_versions" ("parent_id", "number");

ALTER TABLE "forms" ADD CONSTRAINT "forms_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "forms" ADD CONSTRAINT "forms_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "forms_locales" ADD CONSTRAINT "forms_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "forms" ("id") ON DELETE CASCADE;

ALTER TABLE "forms_fields" ADD CONSTRAINT "forms_fields_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "forms" ("id") ON DELETE CASCADE;

ALTER TABLE "forms_versions" ADD CONSTRAINT "forms_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "forms" ("id") ON DELETE CASCADE;

ALTER TABLE "forms_versions" ADD CONSTRAINT "forms_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "forms" ("id") ON DELETE SET NULL;

ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "form_submissions_values" ADD CONSTRAINT "form_submissions_values_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "form_submissions" ("id") ON DELETE CASCADE;

ALTER TABLE "form_submissions_versions" ADD CONSTRAINT "form_submissions_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "form_submissions" ("id") ON DELETE CASCADE;

ALTER TABLE "form_submissions_versions" ADD CONSTRAINT "form_submissions_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "posts" ADD CONSTRAINT "posts_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "post_categories" ("id") ON DELETE SET NULL;

ALTER TABLE "posts" ADD CONSTRAINT "posts_cover_id_fkey" FOREIGN KEY ("cover_id") REFERENCES "einsdrei_media" ("id") ON DELETE SET NULL;

ALTER TABLE "posts" ADD CONSTRAINT "posts_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "posts" ADD CONSTRAINT "posts_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "posts_locales" ADD CONSTRAINT "posts_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "posts" ("id") ON DELETE CASCADE;

ALTER TABLE "posts_versions" ADD CONSTRAINT "posts_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "posts" ("id") ON DELETE CASCADE;

ALTER TABLE "posts_versions" ADD CONSTRAINT "posts_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "post_categories" ADD CONSTRAINT "post_categories_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "post_categories" ADD CONSTRAINT "post_categories_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "post_categories_locales" ADD CONSTRAINT "post_categories_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "post_categories" ("id") ON DELETE CASCADE;

ALTER TABLE "post_categories_versions" ADD CONSTRAINT "post_categories_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "post_categories" ("id") ON DELETE CASCADE;

ALTER TABLE "post_categories_versions" ADD CONSTRAINT "post_categories_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;
