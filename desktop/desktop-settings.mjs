import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

// Per-computer desktop preferences (window size/position, zoom, keep awake).
// No server data or credentials are ever stored here.
export const ZOOM_STEPS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
export const DEFAULT_SETTINGS = Object.freeze({ window: null, zoomFactor: 1, keepAwake: false });
export const MIN_WINDOW = Object.freeze({ width: 900, height: 640 });

const finite = (value) => typeof value === "number" && Number.isFinite(value);

export function normalizeSettings(raw) {
  const settings = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== "object") return settings;
  if (finite(raw.zoomFactor)) settings.zoomFactor = nearestZoom(raw.zoomFactor);
  if (typeof raw.keepAwake === "boolean") settings.keepAwake = raw.keepAwake;
  const win = raw.window;
  if (win && ["x", "y", "width", "height"].every((key) => finite(win[key]))) {
    settings.window = {
      x: Math.round(win.x), y: Math.round(win.y),
      width: Math.max(MIN_WINDOW.width, Math.round(win.width)),
      height: Math.max(MIN_WINDOW.height, Math.round(win.height)),
      maximized: win.maximized === true,
    };
  }
  return settings;
}

export function nearestZoom(value) {
  return ZOOM_STEPS.reduce((best, step) => (Math.abs(step - value) < Math.abs(best - value) ? step : best), 1);
}

/** Next zoom step in a direction (+1 / -1); 0 resets to 100%. */
export function stepZoom(current, direction) {
  if (direction === 0) return 1;
  const index = ZOOM_STEPS.indexOf(nearestZoom(current));
  return ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, index + Math.sign(direction)))];
}

/**
 * Saved bounds are reused only when the window's title bar would still be
 * reachable on a connected display (monitors get unplugged at the counter).
 */
export function fitBounds(saved, workAreas) {
  if (!saved || !Array.isArray(workAreas) || !workAreas.length) return null;
  const titleBar = { x: saved.x, y: saved.y, width: saved.width, height: 40 };
  const visible = workAreas.some((area) => {
    const overlapX = Math.min(titleBar.x + titleBar.width, area.x + area.width) - Math.max(titleBar.x, area.x);
    const overlapY = Math.min(titleBar.y + titleBar.height, area.y + area.height) - Math.max(titleBar.y, area.y);
    return overlapX >= 120 && overlapY >= 20;
  });
  if (!visible) return null;
  const area = workAreas.find((candidate) => saved.x >= candidate.x && saved.x < candidate.x + candidate.width) || workAreas[0];
  return {
    x: saved.x, y: saved.y,
    width: Math.min(saved.width, Math.max(MIN_WINDOW.width, area.width)),
    height: Math.min(saved.height, Math.max(MIN_WINDOW.height, area.height)),
  };
}

export function loadSettings(path) {
  try {
    return normalizeSettings(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(path, settings) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.tmp`;
  writeFileSync(temp, JSON.stringify(normalizeSettings(settings), null, 2), "utf8");
  renameSync(temp, path);
}
