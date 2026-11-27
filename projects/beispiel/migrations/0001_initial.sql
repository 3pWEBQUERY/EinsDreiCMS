-- EinsDrei-CMS Migration 0001_initial
-- Erzeugt am 2026-11-27T21:41:03.769Z aus der Konfiguration. Vor dem Einchecken prüfen.

CREATE TABLE "einsdrei_users" (
  "id" uuid NOT NULL,
  "email" text NOT NULL,
  "name" text,
  "role" text NOT NULL,
  "password_hash" text,
  "totp_secret" text,
  "totp_enabled" boolean DEFAULT false NOT NULL,
  "totp_last_step" integer,
  "disabled_at" timestamp(3) with time zone,
  "last_login_at" timestamp(3) with time zone,
  "ui_locale" text,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "einsdrei_users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "einsdrei_sessions" (
  "id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "token_hash" text NOT NULL,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "last_seen_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp(3) with time zone NOT NULL,
  "ip" text,
  "user_agent" text,
  CONSTRAINT "einsdrei_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "einsdrei_auth_tokens" (
  "id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "token_hash" text NOT NULL,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp(3) with time zone NOT NULL,
  "used_at" timestamp(3) with time zone,
  CONSTRAINT "einsdrei_auth_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "einsdrei_api_tokens" (
  "id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "name" text NOT NULL,
  "token_hash" text NOT NULL,
  "token_prefix" text NOT NULL,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp(3) with time zone NOT NULL,
  "last_used_at" timestamp(3) with time zone,
  "revoked_at" timestamp(3) with time zone,
  CONSTRAINT "einsdrei_api_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "einsdrei_recovery_codes" (
  "id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "code_hash" text NOT NULL,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "used_at" timestamp(3) with time zone,
  CONSTRAINT "einsdrei_recovery_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "einsdrei_login_events" (
  "id" uuid NOT NULL,
  "user_id" uuid,
  "email" text NOT NULL,
  "success" boolean NOT NULL,
  "reason" text NOT NULL,
  "ip" text,
  "user_agent" text,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "einsdrei_login_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "einsdrei_rate_limits" (
  "key" text NOT NULL,
  "count" integer NOT NULL,
  "window_start" timestamp(3) with time zone NOT NULL,
  CONSTRAINT "einsdrei_rate_limits_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "einsdrei_media_folders" (
  "id" uuid NOT NULL,
  "name" text NOT NULL,
  "parent_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "einsdrei_media_folders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "einsdrei_media" (
  "id" uuid NOT NULL,
  "filename" text NOT NULL,
  "mime_type" text NOT NULL,
  "size" integer NOT NULL,
  "width" integer NOT NULL,
  "height" integer NOT NULL,
  "alt" text NOT NULL,
  "focal_x" double precision DEFAULT 0.5 NOT NULL,
  "focal_y" double precision DEFAULT 0.5 NOT NULL,
  "folder_id" uuid,
  "storage_key" text NOT NULL,
  "variants" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "einsdrei_media_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "einsdrei_changes" (
  "key" text NOT NULL,
  "version" integer DEFAULT 0 NOT NULL,
  "changed_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "einsdrei_changes_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "pages" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "title" text,
  "slug" text,
  "description" text,
  "content" jsonb,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "pages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pages_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "pages_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "redirects" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "from" text,
  "to" text,
  "permanent" boolean DEFAULT false NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "redirects_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "redirects_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "redirects_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "posts" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "title" text,
  "slug" text,
  "date" date,
  "category_id" uuid,
  "cover_id" uuid,
  "excerpt" text,
  "body" jsonb,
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
  "name" text,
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

CREATE TABLE "post_categories_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "post_categories_versions_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "einsdrei_users" ADD CONSTRAINT "einsdrei_users_role_check" CHECK ("role" IN ('admin', 'editor'));

ALTER TABLE "einsdrei_users" ADD CONSTRAINT "einsdrei_users_email_check" CHECK ("email" = lower("email"));

CREATE UNIQUE INDEX "einsdrei_users_email_key" ON "einsdrei_users" ("email");

CREATE UNIQUE INDEX "einsdrei_sessions_token_hash_key" ON "einsdrei_sessions" ("token_hash");

CREATE INDEX "einsdrei_sessions_user_id_idx" ON "einsdrei_sessions" ("user_id");

ALTER TABLE "einsdrei_auth_tokens" ADD CONSTRAINT "einsdrei_auth_tokens_kind_check" CHECK ("kind" IN ('invite', 'reset', 'two_factor'));

CREATE UNIQUE INDEX "einsdrei_auth_tokens_token_hash_key" ON "einsdrei_auth_tokens" ("token_hash");

CREATE INDEX "einsdrei_auth_tokens_user_id_idx" ON "einsdrei_auth_tokens" ("user_id");

CREATE UNIQUE INDEX "einsdrei_api_tokens_token_hash_key" ON "einsdrei_api_tokens" ("token_hash");

CREATE INDEX "einsdrei_api_tokens_user_id_idx" ON "einsdrei_api_tokens" ("user_id");

CREATE INDEX "einsdrei_recovery_codes_user_id_idx" ON "einsdrei_recovery_codes" ("user_id");

CREATE INDEX "einsdrei_login_events_created_at_idx" ON "einsdrei_login_events" ("created_at");

CREATE INDEX "einsdrei_login_events_user_id_idx" ON "einsdrei_login_events" ("user_id");

ALTER TABLE "einsdrei_media_folders" ADD CONSTRAINT "einsdrei_media_folders_name_check" CHECK (length(btrim("name")) > 0);

CREATE INDEX "einsdrei_media_folders_parent_id_idx" ON "einsdrei_media_folders" ("parent_id");

ALTER TABLE "einsdrei_media" ADD CONSTRAINT "einsdrei_media_focal_x_check" CHECK ("focal_x" BETWEEN 0 AND 1);

ALTER TABLE "einsdrei_media" ADD CONSTRAINT "einsdrei_media_focal_y_check" CHECK ("focal_y" BETWEEN 0 AND 1);

CREATE UNIQUE INDEX "einsdrei_media_storage_key_key" ON "einsdrei_media" ("storage_key");

CREATE INDEX "einsdrei_media_folder_id_idx" ON "einsdrei_media" ("folder_id");

CREATE INDEX "einsdrei_media_created_at_idx" ON "einsdrei_media" ("created_at");

ALTER TABLE "pages" ADD CONSTRAINT "pages_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE UNIQUE INDEX "pages_slug_key" ON "pages" ("slug");

CREATE INDEX "pages_deleted_at_idx" ON "pages" ("deleted_at");

CREATE UNIQUE INDEX "pages_versions_parent_id_number_key" ON "pages_versions" ("parent_id", "number");

ALTER TABLE "redirects" ADD CONSTRAINT "redirects_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE UNIQUE INDEX "redirects_from_key" ON "redirects" ("from");

CREATE INDEX "redirects_deleted_at_idx" ON "redirects" ("deleted_at");

CREATE UNIQUE INDEX "redirects_versions_parent_id_number_key" ON "redirects_versions" ("parent_id", "number");

ALTER TABLE "posts" ADD CONSTRAINT "posts_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE UNIQUE INDEX "posts_slug_key" ON "posts" ("slug");

CREATE INDEX "posts_date_idx" ON "posts" ("date");

CREATE INDEX "posts_category_id_idx" ON "posts" ("category_id");

CREATE INDEX "posts_cover_id_idx" ON "posts" ("cover_id");

CREATE INDEX "posts_deleted_at_idx" ON "posts" ("deleted_at");

CREATE UNIQUE INDEX "posts_versions_parent_id_number_key" ON "posts_versions" ("parent_id", "number");

ALTER TABLE "post_categories" ADD CONSTRAINT "post_categories_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE UNIQUE INDEX "post_categories_slug_key" ON "post_categories" ("slug");

CREATE INDEX "post_categories_deleted_at_idx" ON "post_categories" ("deleted_at");

CREATE UNIQUE INDEX "post_categories_versions_parent_id_number_key" ON "post_categories_versions" ("parent_id", "number");

ALTER TABLE "einsdrei_sessions" ADD CONSTRAINT "einsdrei_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "einsdrei_users" ("id") ON DELETE CASCADE;

ALTER TABLE "einsdrei_auth_tokens" ADD CONSTRAINT "einsdrei_auth_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "einsdrei_users" ("id") ON DELETE CASCADE;

ALTER TABLE "einsdrei_api_tokens" ADD CONSTRAINT "einsdrei_api_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "einsdrei_users" ("id") ON DELETE CASCADE;

ALTER TABLE "einsdrei_recovery_codes" ADD CONSTRAINT "einsdrei_recovery_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "einsdrei_users" ("id") ON DELETE CASCADE;

ALTER TABLE "einsdrei_login_events" ADD CONSTRAINT "einsdrei_login_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "einsdrei_media_folders" ADD CONSTRAINT "einsdrei_media_folders_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "einsdrei_media_folders" ("id") ON DELETE CASCADE;

ALTER TABLE "einsdrei_media" ADD CONSTRAINT "einsdrei_media_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "einsdrei_media_folders" ("id") ON DELETE SET NULL;

ALTER TABLE "einsdrei_media" ADD CONSTRAINT "einsdrei_media_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "pages" ADD CONSTRAINT "pages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "pages" ADD CONSTRAINT "pages_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "pages_versions" ADD CONSTRAINT "pages_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "pages" ("id") ON DELETE CASCADE;

ALTER TABLE "pages_versions" ADD CONSTRAINT "pages_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "redirects" ADD CONSTRAINT "redirects_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "redirects" ADD CONSTRAINT "redirects_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "redirects_versions" ADD CONSTRAINT "redirects_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "redirects" ("id") ON DELETE CASCADE;

ALTER TABLE "redirects_versions" ADD CONSTRAINT "redirects_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "posts" ADD CONSTRAINT "posts_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "post_categories" ("id") ON DELETE SET NULL;

ALTER TABLE "posts" ADD CONSTRAINT "posts_cover_id_fkey" FOREIGN KEY ("cover_id") REFERENCES "einsdrei_media" ("id") ON DELETE SET NULL;

ALTER TABLE "posts" ADD CONSTRAINT "posts_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "posts" ADD CONSTRAINT "posts_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "posts_versions" ADD CONSTRAINT "posts_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "posts" ("id") ON DELETE CASCADE;

ALTER TABLE "posts_versions" ADD CONSTRAINT "posts_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "post_categories" ADD CONSTRAINT "post_categories_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "post_categories" ADD CONSTRAINT "post_categories_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "post_categories_versions" ADD CONSTRAINT "post_categories_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "post_categories" ("id") ON DELETE CASCADE;

ALTER TABLE "post_categories_versions" ADD CONSTRAINT "post_categories_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;
