import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoQrPayload, parseDemoQrPayload } from "../src/utils/demoQr.ts";

test("generated demo tags round-trip without losing their species code", () => {
  for (const code of ["PL-NIAH-001", "a1", "X".repeat(40)]) {
    assert.equal(parseDemoQrPayload(createDemoQrPayload(code)), code);
  }
});

test("scan input rejects URLs, other tag namespaces, and malformed identifiers", () => {
  for (const payload of ["", "https://example.invalid/plant/1", "javascript:alert(1)", "neuon:plant:1", "neuon:demo:species:", "neuon:demo:species:../1", "neuon:demo:species:A B", "neuon:demo:species:A?x=1", "neuon:demo:species:" + "X".repeat(41)]) {
    assert.equal(parseDemoQrPayload(payload), null);
  }
});

test("generation rejects identifiers that scanning would not accept", () => {
  for (const code of ["", "A B", "../1", "X".repeat(41)]) {
    assert.throws(() => createDemoQrPayload(code), /Invalid demo species code/);
  }
});
