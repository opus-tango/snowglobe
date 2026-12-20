import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_OVERLAY_SCREEN_PREFERENCE,
  buildOverlayScreensState,
  computeDisplayLayoutPreview,
  formatScreenSummary,
  formatScreensButtonCount,
  normalizeDisplays,
  parseStoredOverlayScreenPreference,
  resolveSelectedDisplayIds,
  sanitizeOverlayScreenPreference,
  toggleDisplayInPreference,
  type RawDisplayInput,
} from "./overlay-screens.js";

const SAMPLE_DISPLAYS: RawDisplayInput[] = [
  {
    id: 202,
    label: "DELL U2720Q",
    internal: false,
    bounds: { x: 1920, y: 0, width: 2560, height: 1440 },
    scaleFactor: 1.5,
  },
  {
    id: 101,
    label: "",
    internal: true,
    bounds: { x: 0, y: 0, width: 1536, height: 864 },
    scaleFactor: 1.25,
  },
  {
    id: 303,
    label: "   ",
    internal: false,
    bounds: { x: -1920, y: 120, width: 1920, height: 1080 },
    scaleFactor: 1,
  },
];

describe("normalizeDisplays", () => {
  it("sorts primary display first, then left-to-right and top-to-bottom, computing labels and physical resolution", () => {
    const normalized = normalizeDisplays(SAMPLE_DISPLAYS, 101);
    assert.deepEqual(
      normalized.map((d) => ({
        id: d.id,
        index: d.index,
        label: d.label,
        isPrimary: d.isPrimary,
        pixelWidth: d.pixelWidth,
        pixelHeight: d.pixelHeight,
      })),
      [
        {
          id: 101,
          index: 1,
          label: "Built-in Display",
          isPrimary: true,
          pixelWidth: 1920,
          pixelHeight: 1080,
        },
        {
          id: 303,
          index: 2,
          label: "Display 2",
          isPrimary: false,
          pixelWidth: 1920,
          pixelHeight: 1080,
        },
        {
          id: 202,
          index: 3,
          label: "DELL U2720Q",
          isPrimary: false,
          pixelWidth: 3840,
          pixelHeight: 2160,
        },
      ],
    );
  });
});

describe("sanitizeOverlayScreenPreference & parseStoredOverlayScreenPreference", () => {
  it("validates primary, all, and custom modes and deduplicates display IDs", () => {
    assert.deepEqual(
      sanitizeOverlayScreenPreference({ mode: "all", displayIds: [1, 2] }),
      { mode: "all", displayIds: [] },
    );

    assert.deepEqual(
      sanitizeOverlayScreenPreference({
        mode: "custom",
        displayIds: [202, 101, 202, "bad", Number.NaN, 1.5],
      }),
      { mode: "custom", displayIds: [202, 101] },
    );
  });

  it("falls back to primary-only preference on malformed or missing JSON", () => {
    assert.deepEqual(
      parseStoredOverlayScreenPreference(null),
      DEFAULT_OVERLAY_SCREEN_PREFERENCE,
    );
    assert.deepEqual(
      parseStoredOverlayScreenPreference("{not valid json"),
      DEFAULT_OVERLAY_SCREEN_PREFERENCE,
    );
    assert.deepEqual(
      parseStoredOverlayScreenPreference(JSON.stringify({ mode: "bogus" })),
      DEFAULT_OVERLAY_SCREEN_PREFERENCE,
    );
  });
});

describe("resolveSelectedDisplayIds", () => {
  const screens = normalizeDisplays(SAMPLE_DISPLAYS, 101);

  it("resolves primary, all, and custom display sets in deterministic screen order", () => {
    assert.deepEqual(
      resolveSelectedDisplayIds(screens, { mode: "primary", displayIds: [] }),
      [101],
    );
    assert.deepEqual(
      resolveSelectedDisplayIds(screens, { mode: "all", displayIds: [] }),
      [101, 303, 202],
    );
    assert.deepEqual(
      resolveSelectedDisplayIds(screens, {
        mode: "custom",
        displayIds: [202, 999, 303],
      }),
      [303, 202],
    );
  });

  it("returns empty array when no displays are connected or custom list is empty", () => {
    assert.deepEqual(
      resolveSelectedDisplayIds([], { mode: "primary", displayIds: [] }),
      [],
    );
    assert.deepEqual(
      resolveSelectedDisplayIds(screens, { mode: "custom", displayIds: [] }),
      [],
    );
  });
});

describe("toggleDisplayInPreference", () => {
  const screens = normalizeDisplays(SAMPLE_DISPLAYS, 101);

  it("adds a secondary screen when toggling from primary mode", () => {
    const result = toggleDisplayInPreference(
      screens,
      { mode: "primary", displayIds: [] },
      202,
    );
    assert.equal(result.added, true);
    assert.deepEqual(result.preference, {
      mode: "custom",
      displayIds: [101, 202],
    });
  });

  it("removes a single screen when toggling from all mode", () => {
    const result = toggleDisplayInPreference(
      screens,
      { mode: "all", displayIds: [] },
      303,
    );
    assert.equal(result.added, false);
    assert.deepEqual(result.preference, {
      mode: "custom",
      displayIds: [101, 202],
    });
  });

  it("allows unchecking the last remaining screen and ignores unknown IDs", () => {
    const cleared = toggleDisplayInPreference(
      screens,
      { mode: "primary", displayIds: [] },
      101,
    );
    assert.equal(cleared.added, false);
    assert.deepEqual(cleared.preference, {
      mode: "custom",
      displayIds: [],
    });

    const unchanged = toggleDisplayInPreference(
      screens,
      cleared.preference,
      9999,
    );
    assert.equal(unchanged.added, false);
    assert.deepEqual(unchanged.preference, cleared.preference);
  });
});

describe("buildOverlayScreensState & formatting helpers", () => {
  it("tracks open, enabled, selected, and active display IDs accurately", () => {
    const activeState = buildOverlayScreensState(
      SAMPLE_DISPLAYS,
      101,
      { mode: "custom", displayIds: [101, 202] },
      true,
    );
    assert.equal(activeState.open, true);
    assert.equal(activeState.enabled, true);
    assert.deepEqual(activeState.selectedDisplayIds, [101, 202]);
    assert.deepEqual(activeState.activeDisplayIds, [101, 202]);
    assert.equal(formatScreensButtonCount(activeState), "2/3");
    assert.equal(formatScreenSummary(activeState), "Active on 2 of 3 screens");

    const disabledState = buildOverlayScreensState(
      SAMPLE_DISPLAYS,
      101,
      { mode: "all", displayIds: [] },
      false,
    );
    assert.equal(disabledState.open, false);
    assert.equal(disabledState.enabled, false);
    assert.deepEqual(disabledState.selectedDisplayIds, [101, 303, 202]);
    assert.deepEqual(disabledState.activeDisplayIds, []);
    assert.equal(formatScreensButtonCount(disabledState), "3/3");
    assert.equal(
      formatScreenSummary(disabledState),
      "Overlay off · All 3 screens selected",
    );

    const singleState = buildOverlayScreensState(
      [SAMPLE_DISPLAYS[1]!],
      101,
      { mode: "primary", displayIds: [] },
      true,
    );
    assert.equal(formatScreensButtonCount(singleState), null);
    assert.equal(formatScreenSummary(singleState), "Active on primary screen");
  });
});

describe("computeDisplayLayoutPreview", () => {
  it("scales and centers multi-monitor arrangements including negative coordinates inside the stage", () => {
    const screens = normalizeDisplays(SAMPLE_DISPLAYS, 101);
    const items = computeDisplayLayoutPreview(screens, 240, 64, 4);

    assert.equal(items.length, 3);
    for (const item of items) {
      assert.ok(item.x >= 0 && item.x + item.width <= 240);
      assert.ok(item.y >= 0 && item.y + item.height <= 64);
      assert.ok(item.width >= 14 && item.height >= 12);
    }

    const leftScreen = items.find((i) => i.id === 303)!;
    const centerScreen = items.find((i) => i.id === 101)!;
    const rightScreen = items.find((i) => i.id === 202)!;
    assert.ok(leftScreen.x < centerScreen.x);
    assert.ok(centerScreen.x < rightScreen.x);
  });
});
