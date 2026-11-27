-- EinsDrei-CMS Migration 0005_sprache_verwaltung
-- Erzeugt am 2026-11-27T20:35:32.629Z aus der Konfiguration. Vor dem Einchecken prüfen.

ALTER TABLE "einsdrei_users" ADD COLUMN "ui_locale" text;
