-- EinsDrei-CMS Migration 0002_etappe3_inhaltsmodell
-- Erzeugt am 2026-11-27T18:12:16.783Z aus der Konfiguration. Vor dem Einchecken prüfen.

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

ALTER TABLE "pages" ADD COLUMN "intro" text;

ALTER TABLE "pages" ADD COLUMN "content" jsonb;

ALTER TABLE "pages" ADD COLUMN "seo_title" text;

ALTER TABLE "pages" ADD COLUMN "seo_description" text;

ALTER TABLE "pages" ADD COLUMN "seo_image_id" uuid;

ALTER TABLE "pages" ADD COLUMN "draft" jsonb;

ALTER TABLE "pages" ADD COLUMN "draft_updated_at" timestamp(3) with time zone;

ALTER TABLE "pages" ADD COLUMN "draft_author_id" uuid;

ALTER TABLE "pages" ADD COLUMN "published_at" timestamp(3) with time zone;

CREATE TABLE "pages_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "pages_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "profiles" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "name" text,
  "slug" text,
  "tagline" text,
  "portrait_id" uuid,
  "description" jsonb,
  "presence_from" date,
  "presence_until" date,
  "presence_announce" boolean DEFAULT false NOT NULL,
  "details_age" integer,
  "details_height" integer,
  "details_dress_size" text,
  "details_bust" text,
  "details_shoe_size" text,
  "details_origin" text,
  "details_languages" text,
  "details_tattoo" text,
  "details_piercing" text,
  "details_smoker" text,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "profiles_gallery" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "image_id" uuid,
  CONSTRAINT "profiles_gallery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "profiles_services" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "name" text,
  CONSTRAINT "profiles_services_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "profiles_extras" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "name" text,
  "price" integer,
  CONSTRAINT "profiles_extras_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "profiles_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "profiles_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "services" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "name" text,
  "category" text,
  "price" integer,
  "note" text,
  "order" integer,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "services_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "services_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "faqs" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "question" text,
  "answer" jsonb,
  "order" integer,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "faqs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "faqs_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "faqs_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "testimonials" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "author" text,
  "quote" text,
  "order" integer,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "testimonials_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "testimonials_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "testimonials_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "jobs" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "title" text,
  "body" jsonb,
  "order" integer,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "deleted_at" timestamp(3) with time zone,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "jobs_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "jobs_versions_pkey" PRIMARY KEY ("id")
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

CREATE TABLE "company" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "singleton" boolean DEFAULT true NOT NULL,
  "name" text,
  "street" text,
  "postal_code" text,
  "city" text,
  "country" text,
  "phone" text,
  "phone_note" text,
  "email" text,
  "map_image_id" uuid,
  "map_link" text,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "company_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "company_opening_hours" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "days" text,
  "from" text,
  "until" text,
  CONSTRAINT "company_opening_hours_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "company_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "company_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "promotions" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "singleton" boolean DEFAULT true NOT NULL,
  "happy_hour_active" boolean DEFAULT false NOT NULL,
  "happy_hour_title" text,
  "happy_hour_hours" text,
  "notice" text,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "promotions_happy_hour_offers" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "duration" text,
  "price" integer,
  CONSTRAINT "promotions_happy_hour_offers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "promotions_price_notes" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "text" text,
  CONSTRAINT "promotions_price_notes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "promotions_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "promotions_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "navigation" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "singleton" boolean DEFAULT true NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "navigation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "navigation_main" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "label" text,
  "href" text,
  CONSTRAINT "navigation_main_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "navigation_footer" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "position" integer NOT NULL,
  "label" text,
  "href" text,
  CONSTRAINT "navigation_footer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "navigation_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "navigation_versions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "age_gate" (
  "id" uuid NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "singleton" boolean DEFAULT true NOT NULL,
  "title" text,
  "text" text,
  "confirm_label" text,
  "leave_label" text,
  "leave_url" text,
  "days" integer,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  "draft" jsonb,
  "draft_updated_at" timestamp(3) with time zone,
  "draft_author_id" uuid,
  "published_at" timestamp(3) with time zone,
  CONSTRAINT "age_gate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "age_gate_versions" (
  "id" uuid NOT NULL,
  "parent_id" uuid NOT NULL,
  "number" integer NOT NULL,
  "snapshot" jsonb NOT NULL,
  "author_id" uuid,
  "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "age_gate_versions_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "einsdrei_media_folders" ADD CONSTRAINT "einsdrei_media_folders_name_check" CHECK (length(btrim("name")) > 0);

CREATE INDEX "einsdrei_media_folders_parent_id_idx" ON "einsdrei_media_folders" ("parent_id");

ALTER TABLE "einsdrei_media" ADD CONSTRAINT "einsdrei_media_focal_x_check" CHECK ("focal_x" BETWEEN 0 AND 1);

ALTER TABLE "einsdrei_media" ADD CONSTRAINT "einsdrei_media_focal_y_check" CHECK ("focal_y" BETWEEN 0 AND 1);

CREATE UNIQUE INDEX "einsdrei_media_storage_key_key" ON "einsdrei_media" ("storage_key");

CREATE INDEX "einsdrei_media_folder_id_idx" ON "einsdrei_media" ("folder_id");

CREATE INDEX "einsdrei_media_created_at_idx" ON "einsdrei_media" ("created_at");

CREATE INDEX "pages_seo_image_id_idx" ON "pages" ("seo_image_id");

CREATE UNIQUE INDEX "pages_versions_parent_id_number_key" ON "pages_versions" ("parent_id", "number");

ALTER TABLE "profiles" ADD CONSTRAINT "profiles_status_check" CHECK ("status" IN ('draft', 'published'));

ALTER TABLE "profiles" ADD CONSTRAINT "profiles_details_tattoo_check" CHECK ("details_tattoo" IN ('ja', 'nein'));

ALTER TABLE "profiles" ADD CONSTRAINT "profiles_details_piercing_check" CHECK ("details_piercing" IN ('ja', 'nein'));

ALTER TABLE "profiles" ADD CONSTRAINT "profiles_details_smoker_check" CHECK ("details_smoker" IN ('ja', 'nein'));

CREATE UNIQUE INDEX "profiles_slug_key" ON "profiles" ("slug");

CREATE INDEX "profiles_portrait_id_idx" ON "profiles" ("portrait_id");

CREATE INDEX "profiles_presence_from_idx" ON "profiles" ("presence_from");

CREATE INDEX "profiles_presence_until_idx" ON "profiles" ("presence_until");

CREATE INDEX "profiles_deleted_at_idx" ON "profiles" ("deleted_at");

CREATE INDEX "profiles_gallery_parent_id_position_idx" ON "profiles_gallery" ("parent_id", "position");

CREATE INDEX "profiles_gallery_image_id_idx" ON "profiles_gallery" ("image_id");

CREATE INDEX "profiles_services_parent_id_position_idx" ON "profiles_services" ("parent_id", "position");

CREATE INDEX "profiles_extras_parent_id_position_idx" ON "profiles_extras" ("parent_id", "position");

CREATE UNIQUE INDEX "profiles_versions_parent_id_number_key" ON "profiles_versions" ("parent_id", "number");

ALTER TABLE "services" ADD CONSTRAINT "services_status_check" CHECK ("status" IN ('draft', 'published'));

ALTER TABLE "services" ADD CONSTRAINT "services_category_check" CHECK ("category" IN ('visit', 'escort', 'travel', 'included'));

CREATE INDEX "services_category_idx" ON "services" ("category");

CREATE INDEX "services_order_idx" ON "services" ("order");

CREATE INDEX "services_deleted_at_idx" ON "services" ("deleted_at");

CREATE UNIQUE INDEX "services_versions_parent_id_number_key" ON "services_versions" ("parent_id", "number");

ALTER TABLE "faqs" ADD CONSTRAINT "faqs_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE INDEX "faqs_order_idx" ON "faqs" ("order");

CREATE INDEX "faqs_deleted_at_idx" ON "faqs" ("deleted_at");

CREATE UNIQUE INDEX "faqs_versions_parent_id_number_key" ON "faqs_versions" ("parent_id", "number");

ALTER TABLE "testimonials" ADD CONSTRAINT "testimonials_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE INDEX "testimonials_order_idx" ON "testimonials" ("order");

CREATE INDEX "testimonials_deleted_at_idx" ON "testimonials" ("deleted_at");

CREATE UNIQUE INDEX "testimonials_versions_parent_id_number_key" ON "testimonials_versions" ("parent_id", "number");

ALTER TABLE "jobs" ADD CONSTRAINT "jobs_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE INDEX "jobs_order_idx" ON "jobs" ("order");

CREATE INDEX "jobs_deleted_at_idx" ON "jobs" ("deleted_at");

CREATE UNIQUE INDEX "jobs_versions_parent_id_number_key" ON "jobs_versions" ("parent_id", "number");

ALTER TABLE "redirects" ADD CONSTRAINT "redirects_status_check" CHECK ("status" IN ('draft', 'published'));

CREATE UNIQUE INDEX "redirects_from_key" ON "redirects" ("from");

CREATE INDEX "redirects_deleted_at_idx" ON "redirects" ("deleted_at");

CREATE UNIQUE INDEX "redirects_versions_parent_id_number_key" ON "redirects_versions" ("parent_id", "number");

ALTER TABLE "company" ADD CONSTRAINT "company_status_check" CHECK ("status" IN ('draft', 'published'));

ALTER TABLE "company" ADD CONSTRAINT "company_singleton_check" CHECK ("singleton");

CREATE UNIQUE INDEX "company_singleton_key" ON "company" ("singleton");

CREATE INDEX "company_map_image_id_idx" ON "company" ("map_image_id");

CREATE INDEX "company_opening_hours_parent_id_position_idx" ON "company_opening_hours" ("parent_id", "position");

CREATE UNIQUE INDEX "company_versions_parent_id_number_key" ON "company_versions" ("parent_id", "number");

ALTER TABLE "promotions" ADD CONSTRAINT "promotions_status_check" CHECK ("status" IN ('draft', 'published'));

ALTER TABLE "promotions" ADD CONSTRAINT "promotions_singleton_check" CHECK ("singleton");

CREATE UNIQUE INDEX "promotions_singleton_key" ON "promotions" ("singleton");

CREATE INDEX "promotions_happy_hour_offers_parent_id_position_idx" ON "promotions_happy_hour_offers" ("parent_id", "position");

CREATE INDEX "promotions_price_notes_parent_id_position_idx" ON "promotions_price_notes" ("parent_id", "position");

CREATE UNIQUE INDEX "promotions_versions_parent_id_number_key" ON "promotions_versions" ("parent_id", "number");

ALTER TABLE "navigation" ADD CONSTRAINT "navigation_status_check" CHECK ("status" IN ('draft', 'published'));

ALTER TABLE "navigation" ADD CONSTRAINT "navigation_singleton_check" CHECK ("singleton");

CREATE UNIQUE INDEX "navigation_singleton_key" ON "navigation" ("singleton");

CREATE INDEX "navigation_main_parent_id_position_idx" ON "navigation_main" ("parent_id", "position");

CREATE INDEX "navigation_footer_parent_id_position_idx" ON "navigation_footer" ("parent_id", "position");

CREATE UNIQUE INDEX "navigation_versions_parent_id_number_key" ON "navigation_versions" ("parent_id", "number");

ALTER TABLE "age_gate" ADD CONSTRAINT "age_gate_status_check" CHECK ("status" IN ('draft', 'published'));

ALTER TABLE "age_gate" ADD CONSTRAINT "age_gate_singleton_check" CHECK ("singleton");

CREATE UNIQUE INDEX "age_gate_singleton_key" ON "age_gate" ("singleton");

CREATE UNIQUE INDEX "age_gate_versions_parent_id_number_key" ON "age_gate_versions" ("parent_id", "number");

ALTER TABLE "einsdrei_media_folders" ADD CONSTRAINT "einsdrei_media_folders_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "einsdrei_media_folders" ("id") ON DELETE CASCADE;

ALTER TABLE "einsdrei_media" ADD CONSTRAINT "einsdrei_media_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "einsdrei_media_folders" ("id") ON DELETE SET NULL;

ALTER TABLE "einsdrei_media" ADD CONSTRAINT "einsdrei_media_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "pages" ADD CONSTRAINT "pages_seo_image_id_fkey" FOREIGN KEY ("seo_image_id") REFERENCES "einsdrei_media" ("id") ON DELETE SET NULL;

ALTER TABLE "pages" ADD CONSTRAINT "pages_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "pages_versions" ADD CONSTRAINT "pages_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "pages" ("id") ON DELETE CASCADE;

ALTER TABLE "pages_versions" ADD CONSTRAINT "pages_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "profiles" ADD CONSTRAINT "profiles_portrait_id_fkey" FOREIGN KEY ("portrait_id") REFERENCES "einsdrei_media" ("id") ON DELETE SET NULL;

ALTER TABLE "profiles" ADD CONSTRAINT "profiles_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "profiles" ADD CONSTRAINT "profiles_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "profiles_gallery" ADD CONSTRAINT "profiles_gallery_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "profiles" ("id") ON DELETE CASCADE;

ALTER TABLE "profiles_gallery" ADD CONSTRAINT "profiles_gallery_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "einsdrei_media" ("id") ON DELETE SET NULL;

ALTER TABLE "profiles_services" ADD CONSTRAINT "profiles_services_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "profiles" ("id") ON DELETE CASCADE;

ALTER TABLE "profiles_extras" ADD CONSTRAINT "profiles_extras_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "profiles" ("id") ON DELETE CASCADE;

ALTER TABLE "profiles_versions" ADD CONSTRAINT "profiles_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "profiles" ("id") ON DELETE CASCADE;

ALTER TABLE "profiles_versions" ADD CONSTRAINT "profiles_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "services" ADD CONSTRAINT "services_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "services" ADD CONSTRAINT "services_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "services_versions" ADD CONSTRAINT "services_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "services" ("id") ON DELETE CASCADE;

ALTER TABLE "services_versions" ADD CONSTRAINT "services_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "faqs" ADD CONSTRAINT "faqs_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "faqs" ADD CONSTRAINT "faqs_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "faqs_versions" ADD CONSTRAINT "faqs_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "faqs" ("id") ON DELETE CASCADE;

ALTER TABLE "faqs_versions" ADD CONSTRAINT "faqs_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "testimonials" ADD CONSTRAINT "testimonials_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "testimonials" ADD CONSTRAINT "testimonials_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "testimonials_versions" ADD CONSTRAINT "testimonials_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "testimonials" ("id") ON DELETE CASCADE;

ALTER TABLE "testimonials_versions" ADD CONSTRAINT "testimonials_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "jobs" ADD CONSTRAINT "jobs_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "jobs" ADD CONSTRAINT "jobs_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "jobs_versions" ADD CONSTRAINT "jobs_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "jobs" ("id") ON DELETE CASCADE;

ALTER TABLE "jobs_versions" ADD CONSTRAINT "jobs_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "redirects" ADD CONSTRAINT "redirects_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "redirects" ADD CONSTRAINT "redirects_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "redirects_versions" ADD CONSTRAINT "redirects_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "redirects" ("id") ON DELETE CASCADE;

ALTER TABLE "redirects_versions" ADD CONSTRAINT "redirects_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "company" ADD CONSTRAINT "company_map_image_id_fkey" FOREIGN KEY ("map_image_id") REFERENCES "einsdrei_media" ("id") ON DELETE SET NULL;

ALTER TABLE "company" ADD CONSTRAINT "company_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "company" ADD CONSTRAINT "company_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "company_opening_hours" ADD CONSTRAINT "company_opening_hours_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "company" ("id") ON DELETE CASCADE;

ALTER TABLE "company_versions" ADD CONSTRAINT "company_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "company" ("id") ON DELETE CASCADE;

ALTER TABLE "company_versions" ADD CONSTRAINT "company_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "promotions" ADD CONSTRAINT "promotions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "promotions" ADD CONSTRAINT "promotions_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "promotions_happy_hour_offers" ADD CONSTRAINT "promotions_happy_hour_offers_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "promotions" ("id") ON DELETE CASCADE;

ALTER TABLE "promotions_price_notes" ADD CONSTRAINT "promotions_price_notes_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "promotions" ("id") ON DELETE CASCADE;

ALTER TABLE "promotions_versions" ADD CONSTRAINT "promotions_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "promotions" ("id") ON DELETE CASCADE;

ALTER TABLE "promotions_versions" ADD CONSTRAINT "promotions_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "navigation" ADD CONSTRAINT "navigation_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "navigation" ADD CONSTRAINT "navigation_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "navigation_main" ADD CONSTRAINT "navigation_main_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "navigation" ("id") ON DELETE CASCADE;

ALTER TABLE "navigation_footer" ADD CONSTRAINT "navigation_footer_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "navigation" ("id") ON DELETE CASCADE;

ALTER TABLE "navigation_versions" ADD CONSTRAINT "navigation_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "navigation" ("id") ON DELETE CASCADE;

ALTER TABLE "navigation_versions" ADD CONSTRAINT "navigation_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "age_gate" ADD CONSTRAINT "age_gate_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "age_gate" ADD CONSTRAINT "age_gate_draft_author_id_fkey" FOREIGN KEY ("draft_author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;

ALTER TABLE "age_gate_versions" ADD CONSTRAINT "age_gate_versions_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "age_gate" ("id") ON DELETE CASCADE;

ALTER TABLE "age_gate_versions" ADD CONSTRAINT "age_gate_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "einsdrei_users" ("id") ON DELETE SET NULL;
