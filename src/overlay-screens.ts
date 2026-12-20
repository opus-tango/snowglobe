import type {
  DisplayBounds,
  OverlayScreenInfo,
  OverlayScreenPreference,
  OverlayScreenSelectionMode,
  OverlayScreensState,
} from "./types.js";

export interface RawDisplayInput {
  id: number;
  label?: string;
  internal?: boolean;
  bounds: DisplayBounds;
  scaleFactor?: number;
}

export interface DisplayLayoutPreviewItem {
  id: number;
  index: number;
  isPrimary: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_OVERLAY_SCREEN_PREFERENCE: OverlayScreenPreference = {
  mode: "primary",
  displayIds: [],
};

function isSelectionMode(value: unknown): value is OverlayScreenSelectionMode {
  return value === "primary" || value === "all" || value === "custom";
}

function sanitizeDisplayIds(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set<number>();
  const result: number[] = [];
  for (const item of value) {
    if (typeof item === "number" && Number.isSafeInteger(item) && !seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
}

/** Validates and normalizes an untrusted `OverlayScreenPreference` payload. */
export function sanitizeOverlayScreenPreference(
  input: unknown,
): OverlayScreenPreference {
  if (!input || typeof input !== "object") {
    return { ...DEFAULT_OVERLAY_SCREEN_PREFERENCE, displayIds: [] };
  }
  const candidate = input as Record<string, unknown>;
  const mode: OverlayScreenSelectionMode = isSelectionMode(candidate.mode)
    ? candidate.mode
    : "primary";

  if (mode !== "custom") {
    return { mode, displayIds: [] };
  }

  return {
    mode: "custom",
    displayIds: sanitizeDisplayIds(candidate.displayIds),
  };
}

/** Parses persisted JSON screen preferences, falling back to primary-only on error. */
export function parseStoredOverlayScreenPreference(
  raw: string | null,
): OverlayScreenPreference {
  if (!raw) {
    return { ...DEFAULT_OVERLAY_SCREEN_PREFERENCE, displayIds: [] };
  }
  try {
    return sanitizeOverlayScreenPreference(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_OVERLAY_SCREEN_PREFERENCE, displayIds: [] };
  }
}

/**
 * Sorts connected displays deterministically (primary first, then left-to-right,
 * top-to-bottom, then by ID) and enriches them with friendly labels and physical resolution.
 */
export function normalizeDisplays(
  displays: readonly RawDisplayInput[],
  primaryDisplayId: number,
): OverlayScreenInfo[] {
  const sorted = [...displays].sort((a, b) => {
    const aPrimary = a.id === primaryDisplayId ? 0 : 1;
    const bPrimary = b.id === primaryDisplayId ? 0 : 1;
    if (aPrimary !== bPrimary) {
      return aPrimary - bPrimary;
    }
    if (a.bounds.x !== b.bounds.x) {
      return a.bounds.x - b.bounds.x;
    }
    if (a.bounds.y !== b.bounds.y) {
      return a.bounds.y - b.bounds.y;
    }
    return a.id - b.id;
  });

  return sorted.map((display, idx) => {
    const index = idx + 1;
    const scaleFactor =
      typeof display.scaleFactor === "number" &&
      Number.isFinite(display.scaleFactor) &&
      display.scaleFactor > 0
        ? display.scaleFactor
        : 1;
    const width = Math.max(1, Math.round(display.bounds.width));
    const height = Math.max(1, Math.round(display.bounds.height));
    const pixelWidth = Math.max(1, Math.round(display.bounds.width * scaleFactor));
    const pixelHeight = Math.max(1, Math.round(display.bounds.height * scaleFactor));
    const trimmedLabel =
      typeof display.label === "string" ? display.label.trim() : "";
    const label = trimmedLabel
      ? trimmedLabel
      : display.internal
        ? "Built-in Display"
        : `Display ${index}`;

    return {
      id: display.id,
      index,
      label,
      isPrimary: display.id === primaryDisplayId,
      internal: Boolean(display.internal),
      bounds: {
        x: Math.round(display.bounds.x),
        y: Math.round(display.bounds.y),
        width,
        height,
      },
      scaleFactor,
      pixelWidth,
      pixelHeight,
    };
  });
}

/** Resolves the ordered list of connected display IDs matching `preference`. */
export function resolveSelectedDisplayIds(
  screens: readonly OverlayScreenInfo[],
  preference: OverlayScreenPreference,
): number[] {
  if (screens.length === 0) {
    return [];
  }

  if (preference.mode === "all") {
    return screens.map((screen) => screen.id);
  }

  if (preference.mode === "primary") {
    const primary = screens.find((screen) => screen.isPrimary) ?? screens[0];
    return primary ? [primary.id] : [];
  }

  const wanted = new Set(preference.displayIds);
  return screens
    .filter((screen) => wanted.has(screen.id))
    .map((screen) => screen.id);
}

/**
 * Toggles a single display ID on or off, converting `"primary"` or `"all"` preferences
 * into an explicit `"custom"` display list while preserving screen order.
 */
export function toggleDisplayInPreference(
  screens: readonly OverlayScreenInfo[],
  preference: OverlayScreenPreference,
  displayId: number,
): { preference: OverlayScreenPreference; added: boolean } {
  const exists = screens.some((screen) => screen.id === displayId);
  if (!exists) {
    return { preference, added: false };
  }

  const currentSelected = resolveSelectedDisplayIds(screens, preference);
  const wasSelected = currentSelected.includes(displayId);

  const nextSet = new Set(currentSelected);
  if (wasSelected) {
    nextSet.delete(displayId);
  } else {
    nextSet.add(displayId);
  }

  const orderedIds = screens
    .filter((screen) => nextSet.has(screen.id))
    .map((screen) => screen.id);

  return {
    preference: {
      mode: "custom",
      displayIds: orderedIds,
    },
    added: !wasSelected,
  };
}

/** Computes the complete `OverlayScreensState` snapshot shared with the dashboard and tray. */
export function buildOverlayScreensState(
  displays: readonly RawDisplayInput[],
  primaryDisplayId: number,
  preference: OverlayScreenPreference,
  enabled: boolean,
): OverlayScreensState {
  const screens = normalizeDisplays(displays, primaryDisplayId);
  const selectedDisplayIds = resolveSelectedDisplayIds(screens, preference);
  const activeDisplayIds = enabled ? selectedDisplayIds : [];

  return {
    open: activeDisplayIds.length > 0,
    enabled,
    selectionMode: preference.mode,
    screens,
    selectedDisplayIds,
    activeDisplayIds,
  };
}

/**
 * Scales and centers connected displays' real bounding boxes into a compact stage
 * for the interactive multi-monitor layout preview.
 */
export function computeDisplayLayoutPreview(
  screens: readonly OverlayScreenInfo[],
  stageWidth: number,
  stageHeight: number,
  padding = 4,
): DisplayLayoutPreviewItem[] {
  if (screens.length === 0 || stageWidth <= 0 || stageHeight <= 0) {
    return [];
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const screen of screens) {
    minX = Math.min(minX, screen.bounds.x);
    minY = Math.min(minY, screen.bounds.y);
    maxX = Math.max(maxX, screen.bounds.x + screen.bounds.width);
    maxY = Math.max(maxY, screen.bounds.y + screen.bounds.height);
  }

  const totalWidth = Math.max(1, maxX - minX);
  const totalHeight = Math.max(1, maxY - minY);
  const availWidth = Math.max(1, stageWidth - padding * 2);
  const availHeight = Math.max(1, stageHeight - padding * 2);
  const scale = Math.min(availWidth / totalWidth, availHeight / totalHeight);

  const scaledWidth = totalWidth * scale;
  const scaledHeight = totalHeight * scale;
  const offsetX = (stageWidth - scaledWidth) / 2;
  const offsetY = (stageHeight - scaledHeight) / 2;
  const inset = screens.length > 1 ? 1.5 : 0;

  return screens.map((screen) => {
    const rawX = offsetX + (screen.bounds.x - minX) * scale;
    const rawY = offsetY + (screen.bounds.y - minY) * scale;
    const rawW = screen.bounds.width * scale;
    const rawH = screen.bounds.height * scale;

    const width = Math.max(14, rawW - inset * 2);
    const height = Math.max(12, rawH - inset * 2);

    return {
      id: screen.id,
      index: screen.index,
      isPrimary: screen.isPrimary,
      x: Math.round((rawX + inset) * 10) / 10,
      y: Math.round((rawY + inset) * 10) / 10,
      width: Math.round(width * 10) / 10,
      height: Math.round(height * 10) / 10,
    };
  });
}

/** Formats the concise count badge shown on the Screens button when multiple displays exist. */
export function formatScreensButtonCount(
  state: OverlayScreensState,
): string | null {
  if (state.screens.length <= 1) {
    return null;
  }
  const count = state.open
    ? state.activeDisplayIds.length
    : state.selectedDisplayIds.length;
  return `${count}/${state.screens.length}`;
}

/** Formats the status subtitle inside the Overlay Screens popover menu. */
export function formatScreenSummary(state: OverlayScreensState): string {
  const total = state.screens.length;
  if (total === 0) {
    return "No displays detected";
  }

  const selected = state.selectedDisplayIds.length;
  const active = state.activeDisplayIds.length;

  if (!state.enabled) {
    if (selected === 0) {
      return "Overlay off · No screens selected";
    }
    if (selected === total && total > 1) {
      return `Overlay off · All ${total} screens selected`;
    }
    if (selected === 1) {
      return "Overlay off · 1 screen selected";
    }
    return `Overlay off · ${selected} of ${total} screens selected`;
  }

  if (active === 0) {
    return "No screens selected";
  }
  if (total === 1) {
    return "Active on primary screen";
  }
  if (active === total) {
    return `Active on all ${total} screens`;
  }
  return `Active on ${active} of ${total} screens`;
}
