-- EinsDrei-CMS Migration 0001_initial
-- Erzeugt am 2026-11-27T16:52:51.713Z aus der Konfiguration. Vor dem Einchecken prüfen.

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

CREATE TABLE "pages" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "title" text,
  "slug" text,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  CONSTRAINT "pages_pkey" PRIMARY KEY ("id")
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

ALTER TABLE "pages" ADD CONSTRAINT "pages_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE UNIQUE INDEX "pages_slug_key" ON "pages" ("slug");

CREATE INDEX "pages_deleted_at_idx" ON "pages" ("deleted_at");

ALTER TABLE "einsdrei_sessions" ADD CONSTRAINT "einsdrei_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "einsdrei_users" ("id") ON DELETE CASCADE;

ALTER TABLE "einsdrei_auth_tokens" ADD CONSTRAINT "einsdrei_auth_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "einsdrei_users" ("id") ON DELETE CASCADE;

ALTER TABLE "einsdrei_api_tokens" ADD CONSTRAINT "einsdrei_api_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "einsdrei_users" ("id") ON DELETE CASCADE;

ALTER TABLE "einsdrei_recovery_codes" ADD CONSTRAINT "einsdrei_recovery_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "einsdrei_users" ("id") ON DELETE CASCADE;

ALTER TABLE "einsdrei_login_events" ADD CONSTRAINT "einsdrei_login_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "pages" ADD CONSTRAINT "pages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;
