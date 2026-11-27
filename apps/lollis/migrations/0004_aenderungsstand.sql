-- EinsDrei-CMS Migration 0004_aenderungsstand
-- Erzeugt am 2026-11-27T20:26:59.628Z aus der Konfiguration. Vor dem Einchecken prüfen.

CREATE TABLE "einsdrei_changes" (
  "key" text NOT NULL,
  "version" integer DEFAULT 0 NOT NULL,
  "changed_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "einsdrei_changes_pkey" PRIMARY KEY ("key")
);
