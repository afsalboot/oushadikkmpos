import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalizeSettings, stepZoom, nearestZoom, fitBounds, loadSettings, saveSettings, DEFAULT_SETTINGS } from "./desktop-settings.mjs";

test("normalizeSettings drops invalid values and enforces the minimum window", () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings({ zoomFactor: "big", keepAwake: "yes", window: { x: 1 } }), DEFAULT_SETTINGS);
  const settings = normalizeSettings({ zoomFactor: 1.27, keepAwake: true, window: { x: 10.4, y: 20, width: 300, height: 200, maximized: true } });
  assert.equal(settings.zoomFactor, 1.25);
  assert.equal(settings.keepAwake, true);
  assert.deepEqual(settings.window, { x: 10, y: 20, width: 900, height: 640, maximized: true });
});

test("zoom steps clamp at both ends and reset to 100%", () => {
  assert.equal(stepZoom(1, 1), 1.1);
  assert.equal(stepZoom(1, -1), 0.9);
  assert.equal(stepZoom(2, 1), 2);
  assert.equal(stepZoom(0.67, -1), 0.67);
  assert.equal(stepZoom(1.5, 0), 1);
  assert.equal(nearestZoom(5), 2);
});

test("fitBounds keeps windows on a connected display only", () => {
  const displays = [{ x: 0, y: 0, width: 1920, height: 1040 }];
  assert.deepEqual(fitBounds({ x: 100, y: 50, width: 1400, height: 900 }, displays), { x: 100, y: 50, width: 1400, height: 900 });
  // Second monitor unplugged: the saved position is off-screen.
  assert.equal(fitBounds({ x: 2100, y: 50, width: 1400, height: 900 }, displays), null);
  // Larger than the screen: shrink to the work area.
  assert.deepEqual(fitBounds({ x: 0, y: 0, width: 4000, height: 3000 }, displays), { x: 0, y: 0, width: 1920, height: 1040 });
  assert.equal(fitBounds(null, displays), null);
});

test("settings round-trip through disk and survive a corrupt file", () => {
  const dir = mkdtempSync(join(tmpdir(), "oushadhi-settings-"));
  const path = join(dir, "desktop-settings.json");
  assert.deepEqual(loadSettings(path), DEFAULT_SETTINGS);
  saveSettings(path, { zoomFactor: 1.1, keepAwake: true, window: { x: 5, y: 6, width: 1200, height: 800, maximized: false } });
  assert.deepEqual(loadSettings(path), { zoomFactor: 1.1, keepAwake: true, window: { x: 5, y: 6, width: 1200, height: 800, maximized: false } });
  assert.doesNotThrow(() => JSON.parse(readFileSync(path, "utf8")));
  writeFileSync(path, "{not json", "utf8");
  assert.deepEqual(loadSettings(path), DEFAULT_SETTINGS);
});
