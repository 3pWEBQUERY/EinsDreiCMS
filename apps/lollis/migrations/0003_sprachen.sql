-- EinsDrei-CMS Migration 0003_sprachen
-- Erzeugt am 2026-11-27T20:14:29.202Z aus der Konfiguration. Vor dem Einchecken prüfen.
-- ACHTUNG: «pages.title», «pages.intro», «pages.content», «pages.seo_title», «pages.seo_description», «pages.seo_image_id» werden übersetzbar: Die Werte gehen als Sprache «de» nach «pages_locales».
-- ACHTUNG: «profiles.tagline», «profiles.description», «profiles.details_origin», «profiles.details_languages» werden übersetzbar: Die Werte gehen als Sprache «de» nach «profiles_locales».
-- ACHTUNG: «services.name», «services.note» werden übersetzbar: Die Werte gehen als Sprache «de» nach «services_locales».
-- ACHTUNG: «faqs.question», «faqs.answer» werden übersetzbar: Die Werte gehen als Sprache «de» nach «faqs_locales».
-- ACHTUNG: «jobs.title», «jobs.body» werden übersetzbar: Die Werte gehen als Sprache «de» nach «jobs_locales».
-- ACHTUNG: «company.country», «company.phone_note» werden übersetzbar: Die Werte gehen als Sprache «de» nach «company_locales».
-- ACHTUNG: «promotions.happy_hour_title», «promotions.happy_hour_hours», «promotions.notice» werden übersetzbar: Die Werte gehen als Sprache «de» nach «promotions_locales».
-- ACHTUNG: «age_gate.title», «age_gate.text», «age_gate.confirm_label», «age_gate.leave_label» werden übersetzbar: Die Werte gehen als Sprache «de» nach «age_gate_locales».

DROP INDEX "pages_seo_image_id_idx";

ALTER TABLE "pages" DROP CONSTRAINT "pages_seo_image_id_fkey";

DROP INDEX "profiles_services_parent_id_position_idx";

DROP INDEX "profiles_extras_parent_id_position_idx";

DROP INDEX "company_opening_hours_parent_id_position_idx";

DROP INDEX "promotions_happy_hour_offers_parent_id_position_idx";

DROP INDEX "promotions_price_notes_parent_id_position_idx";

DROP INDEX "navigation_main_parent_id_position_idx";

DROP INDEX "navigation_footer_parent_id_position_idx";

CREATE TABLE "pages_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "title" text,
  "intro" text,
  "content" jsonb,
  "seo_title" text,
  "seo_description" text,
  "seo_image_id" uuid,
  CONSTRAINT "pages_locales_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "profiles_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "tagline" text,
  "description" jsonb,
  "details_origin" text,
  "details_languages" text,
  CONSTRAINT "profiles_locales_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "profiles_services" ADD COLUMN "locale" text DEFAULT 'de' NOT NULL;

ALTER TABLE "profiles_services" ALTER COLUMN "locale" DROP DEFAULT;

ALTER TABLE "profiles_extras" ADD COLUMN "locale" text DEFAULT 'de' NOT NULL;

ALTER TABLE "profiles_extras" ALTER COLUMN "locale" DROP DEFAULT;

CREATE TABLE "services_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "name" text,
  "note" text,
  CONSTRAINT "services_locales_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "faqs_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "question" text,
  "answer" jsonb,
  CONSTRAINT "faqs_locales_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "jobs_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "title" text,
  "body" jsonb,
  CONSTRAINT "jobs_locales_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "company_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "country" text,
  "phone_note" text,
  CONSTRAINT "company_locales_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "company_opening_hours" ADD COLUMN "locale" text DEFAULT 'de' NOT NULL;

ALTER TABLE "company_opening_hours" ALTER COLUMN "locale" DROP DEFAULT;

CREATE TABLE "promotions_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "happy_hour_title" text,
  "happy_hour_hours" text,
  "notice" text,
  CONSTRAINT "promotions_locales_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "promotions_happy_hour_offers" ADD COLUMN "locale" text DEFAULT 'de' NOT NULL;

ALTER TABLE "promotions_happy_hour_offers" ALTER COLUMN "locale" DROP DEFAULT;

ALTER TABLE "promotions_price_notes" ADD COLUMN "locale" text DEFAULT 'de' NOT NULL;

ALTER TABLE "promotions_price_notes" ALTER COLUMN "locale" DROP DEFAULT;

ALTER TABLE "navigation_main" ADD COLUMN "locale" text DEFAULT 'de' NOT NULL;

ALTER TABLE "navigation_main" ALTER COLUMN "locale" DROP DEFAULT;

ALTER TABLE "navigation_footer" ADD COLUMN "locale" text DEFAULT 'de' NOT NULL;

ALTER TABLE "navigation_footer" ALTER COLUMN "locale" DROP DEFAULT;

CREATE TABLE "age_gate_locales" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "locale" text NOT NULL,
  "title" text,
  "text" text,
  "confirm_label" text,
  "leave_label" text,
  CONSTRAINT "age_gate_locales_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pages_locales_parent_id_locale_key" ON "pages_locales" ("parent_id", "locale");

CREATE INDEX "pages_locales_locale_seo_image_id_idx" ON "pages_locales" ("locale", "seo_image_id");

CREATE UNIQUE INDEX "profiles_locales_parent_id_locale_key" ON "profiles_locales" ("parent_id", "locale");

CREATE INDEX "profiles_services_parent_id_locale_position_idx" ON "profiles_services" ("parent_id", "locale", "position");

CREATE INDEX "profiles_extras_parent_id_locale_position_idx" ON "profiles_extras" ("parent_id", "locale", "position");

CREATE UNIQUE INDEX "services_locales_parent_id_locale_key" ON "services_locales" ("parent_id", "locale");

CREATE UNIQUE INDEX "faqs_locales_parent_id_locale_key" ON "faqs_locales" ("parent_id", "locale");

CREATE UNIQUE INDEX "jobs_locales_parent_id_locale_key" ON "jobs_locales" ("parent_id", "locale");

CREATE UNIQUE INDEX "company_locales_parent_id_locale_key" ON "company_locales" ("parent_id", "locale");

CREATE INDEX "company_opening_hours_parent_id_locale_position_idx" ON "company_opening_hours" ("parent_id", "locale", "position");

CREATE UNIQUE INDEX "promotions_locales_parent_id_locale_key" ON "promotions_locales" ("parent_id", "locale");

CREATE INDEX "promotions_happy_hour_offers_parent_id_locale_position_idx" ON "promotions_happy_hour_offers" ("parent_id", "locale", "position");

CREATE INDEX "promotions_price_notes_parent_id_locale_position_idx" ON "promotions_price_notes" ("parent_id", "locale", "position");

CREATE INDEX "navigation_main_parent_id_locale_position_idx" ON "navigation_main" ("parent_id", "locale", "position");

CREATE INDEX "navigation_footer_parent_id_locale_position_idx" ON "navigation_footer" ("parent_id", "locale", "position");

CREATE UNIQUE INDEX "age_gate_locales_parent_id_locale_key" ON "age_gate_locales" ("parent_id", "locale");

INSERT INTO "pages_locales" ("id", "parent_id", "locale", "title", "intro", "content", "seo_title", "seo_description", "seo_image_id")
SELECT uuidv7(), "id", 'de', "title", "intro", "content", "seo_title", "seo_description", "seo_image_id" FROM "pages"
ON CONFLICT ("parent_id", "locale") DO UPDATE SET "title" = EXCLUDED."title", "intro" = EXCLUDED."intro", "content" = EXCLUDED."content", "seo_title" = EXCLUDED."seo_title", "seo_description" = EXCLUDED."seo_description", "seo_image_id" = EXCLUDED."seo_image_id";

INSERT INTO "profiles_locales" ("id", "parent_id", "locale", "tagline", "description", "details_origin", "details_languages")
SELECT uuidv7(), "id", 'de', "tagline", "description", "details_origin", "details_languages" FROM "profiles"
ON CONFLICT ("parent_id", "locale") DO UPDATE SET "tagline" = EXCLUDED."tagline", "description" = EXCLUDED."description", "details_origin" = EXCLUDED."details_origin", "details_languages" = EXCLUDED."details_languages";

INSERT INTO "services_locales" ("id", "parent_id", "locale", "name", "note")
SELECT uuidv7(), "id", 'de', "name", "note" FROM "services"
ON CONFLICT ("parent_id", "locale") DO UPDATE SET "name" = EXCLUDED."name", "note" = EXCLUDED."note";

INSERT INTO "faqs_locales" ("id", "parent_id", "locale", "question", "answer")
SELECT uuidv7(), "id", 'de', "question", "answer" FROM "faqs"
ON CONFLICT ("parent_id", "locale") DO UPDATE SET "question" = EXCLUDED."question", "answer" = EXCLUDED."answer";

INSERT INTO "jobs_locales" ("id", "parent_id", "locale", "title", "body")
SELECT uuidv7(), "id", 'de', "title", "body" FROM "jobs"
ON CONFLICT ("parent_id", "locale") DO UPDATE SET "title" = EXCLUDED."title", "body" = EXCLUDED."body";

INSERT INTO "company_locales" ("id", "parent_id", "locale", "country", "phone_note")
SELECT uuidv7(), "id", 'de', "country", "phone_note" FROM "company"
ON CONFLICT ("parent_id", "locale") DO UPDATE SET "country" = EXCLUDED."country", "phone_note" = EXCLUDED."phone_note";

INSERT INTO "promotions_locales" ("id", "parent_id", "locale", "happy_hour_title", "happy_hour_hours", "notice")
SELECT uuidv7(), "id", 'de', "happy_hour_title", "happy_hour_hours", "notice" FROM "promotions"
ON CONFLICT ("parent_id", "locale") DO UPDATE SET "happy_hour_title" = EXCLUDED."happy_hour_title", "happy_hour_hours" = EXCLUDED."happy_hour_hours", "notice" = EXCLUDED."notice";

INSERT INTO "age_gate_locales" ("id", "parent_id", "locale", "title", "text", "confirm_label", "leave_label")
SELECT uuidv7(), "id", 'de', "title", "text", "confirm_label", "leave_label" FROM "age_gate"
ON CONFLICT ("parent_id", "locale") DO UPDATE SET "title" = EXCLUDED."title", "text" = EXCLUDED."text", "confirm_label" = EXCLUDED."confirm_label", "leave_label" = EXCLUDED."leave_label";

ALTER TABLE "pages" DROP COLUMN "title";

ALTER TABLE "pages" DROP COLUMN "intro";

ALTER TABLE "pages" DROP COLUMN "content";

ALTER TABLE "pages" DROP COLUMN "seo_title";

ALTER TABLE "pages" DROP COLUMN "seo_description";

ALTER TABLE "pages" DROP COLUMN "seo_image_id";

ALTER TABLE "profiles" DROP COLUMN "tagline";

ALTER TABLE "profiles" DROP COLUMN "description";

ALTER TABLE "profiles" DROP COLUMN "details_origin";

ALTER TABLE "profiles" DROP COLUMN "details_languages";

ALTER TABLE "services" DROP COLUMN "name";

ALTER TABLE "services" DROP COLUMN "note";

ALTER TABLE "faqs" DROP COLUMN "question";

ALTER TABLE "faqs" DROP COLUMN "answer";

ALTER TABLE "jobs" DROP COLUMN "title";

ALTER TABLE "jobs" DROP COLUMN "body";

ALTER TABLE "company" DROP COLUMN "country";

ALTER TABLE "company" DROP COLUMN "phone_note";

ALTER TABLE "promotions" DROP COLUMN "happy_hour_title";

ALTER TABLE "promotions" DROP COLUMN "happy_hour_hours";

ALTER TABLE "promotions" DROP COLUMN "notice";

ALTER TABLE "age_gate" DROP COLUMN "title";

ALTER TABLE "age_gate" DROP COLUMN "text";

ALTER TABLE "age_gate" DROP COLUMN "confirm_label";

ALTER TABLE "age_gate" DROP COLUMN "leave_label";

ALTER TABLE "pages_locales" ADD CONSTRAINT "pages_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "pages" ("id") ON DELETE CASCADE;

ALTER TABLE "pages_locales" ADD CONSTRAINT "pages_locales_seo_image_id_fkey" FOREIGN KEY ("seo_image_id") REFERENCES "einsdrei_media" ("id") ON DELETE SET NULL;

ALTER TABLE "profiles_locales" ADD CONSTRAINT "profiles_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "profiles" ("id") ON DELETE CASCADE;

ALTER TABLE "services_locales" ADD CONSTRAINT "services_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "services" ("id") ON DELETE CASCADE;

ALTER TABLE "faqs_locales" ADD CONSTRAINT "faqs_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "faqs" ("id") ON DELETE CASCADE;

ALTER TABLE "jobs_locales" ADD CONSTRAINT "jobs_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "jobs" ("id") ON DELETE CASCADE;

ALTER TABLE "company_locales" ADD CONSTRAINT "company_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "company" ("id") ON DELETE CASCADE;

ALTER TABLE "promotions_locales" ADD CONSTRAINT "promotions_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "promotions" ("id") ON DELETE CASCADE;

ALTER TABLE "age_gate_locales" ADD CONSTRAINT "age_gate_locales_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "age_gate" ("id") ON DELETE CASCADE;
