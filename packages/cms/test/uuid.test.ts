import { describe, expect, it } from "vitest";
import { z } from "zod";
import { uuidv7 } from "../src/index.js";
import { isUuid } from "../src/uuid.js";

describe("UUID v7", () => {
  it("erzeugt gültige, zeitlich sortierbare UUIDs der Version 7", () => {
    const first = uuidv7(1_700_000_000_000);
    const second = uuidv7(1_700_000_000_001);
    expect(first[14]).toBe("7");
    expect(["8", "9", "a", "b"]).toContain(first[19]);
    expect(z.uuid().safeParse(first).success).toBe(true);
    expect(isUuid(first)).toBe(true);
    expect(first < second).toBe(true);
    expect(first.slice(0, 13).replace("-", "")).toBe((1_700_000_000_000).toString(16).padStart(12, "0"));
  });

  it("ist eindeutig", () => {
    const ids = new Set(Array.from({ length: 10_000 }, () => uuidv7()));
    expect(ids.size).toBe(10_000);
  });
});
