#!/usr/bin/env node
// Startet den Befehl aus dem gebauten Paket. Diese Datei liegt ausserhalb von dist/,
// damit pnpm den Befehl auch vor dem ersten Build verlinken kann.
import "../dist/cli/bin.js";
