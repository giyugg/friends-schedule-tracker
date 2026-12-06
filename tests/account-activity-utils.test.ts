import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  compareAccountsBySort,
  formatExactManilaTimestamp,
  formatRelativeLastSignIn,
  getSignInRecencyTone,
  type SortableAccountLike,
} from "../lib/account-activity-utils.ts";

const NOW_ISO = "2026-12-06T04:00:00.000Z"; // Dec 6, 2026 12:00 PM PHT
const NOW_MS = Date.parse(NOW_ISO);

describe("formatRelativeLastSignIn", () => {
  it("returns 'Never logged in' for null, undefined, or invalid dates", () => {
    assert.equal(formatRelativeLastSignIn(null, NOW_MS), "Never logged in");
    assert.equal(formatRelativeLastSignIn(undefined, NOW_MS), "Never logged in");
    assert.equal(formatRelativeLastSignIn("not-a-date", NOW_MS), "Never logged in");
  });

  it("formats sub-minute, minute, hour, day, and week differences", () => {
    assert.equal(
      formatRelativeLastSignIn("2026-12-06T03:59:30.000Z", NOW_MS),
      "Just now"
    );
    assert.equal(
      formatRelativeLastSignIn("2026-12-06T03:45:00.000Z", NOW_MS),
      "15m ago"
    );
    assert.equal(
      formatRelativeLastSignIn("2026-12-06T01:00:00.000Z", NOW_MS),
      "3h ago"
    );
    assert.equal(
      formatRelativeLastSignIn("2026-12-03T04:00:00.000Z", NOW_MS),
      "3d ago"
    );
    assert.equal(
      formatRelativeLastSignIn("2026-11-20T04:00:00.000Z", NOW_MS),
      "2w ago"
    );
  });

  it("formats timestamps 30+ days old as Manila dates (omitting same year, including prior year)", () => {
    assert.equal(
      formatRelativeLastSignIn("2026-10-14T02:00:00.000Z", NOW_MS),
      "Oct 14"
    );
    assert.equal(
      formatRelativeLastSignIn("2025-10-14T02:00:00.000Z", NOW_MS),
      "Oct 14, 2025"
    );
  });

  it("clamps slight future skew to 'Just now'", () => {
    assert.equal(
      formatRelativeLastSignIn("2026-12-06T04:00:10.000Z", NOW_MS),
      "Just now"
    );
  });
});

describe("formatExactManilaTimestamp", () => {
  it("returns fallback text when timestamp is null or invalid", () => {
    assert.equal(formatExactManilaTimestamp(null), "Has not signed in yet");
    assert.equal(formatExactManilaTimestamp("bad"), "Has not signed in yet");
  });

  it("formats valid timestamps in Asia/Manila time with PHT suffix", () => {
    const formatted = formatExactManilaTimestamp("2026-12-06T02:15:00.000Z");
    assert.match(formatted, /Dec 6, 2026/);
    assert.match(formatted, /10:15/);
    assert.match(formatted, /AM/);
    assert.ok(formatted.endsWith(" PHT"));
  });
});

describe("getSignInRecencyTone", () => {
  it("classifies recency buckets accurately", () => {
    assert.equal(getSignInRecencyTone(null, NOW_MS), "never");
    assert.equal(
      getSignInRecencyTone("2026-12-05T10:00:00.000Z", NOW_MS),
      "recent"
    );
    assert.equal(
      getSignInRecencyTone("2026-11-25T04:00:00.000Z", NOW_MS),
      "normal"
    );
    assert.equal(
      getSignInRecencyTone("2026-10-01T04:00:00.000Z", NOW_MS),
      "stale"
    );
  });
});

describe("compareAccountsBySort", () => {
  const accounts: SortableAccountLike[] = [
    { displayName: "Zeke", lastSignInAt: "2026-12-05T00:00:00.000Z" },
    { displayName: "Anna", lastSignInAt: null },
    { displayName: "Mark", lastSignInAt: "2026-12-06T03:00:00.000Z" },
    { displayName: "Bea", lastSignInAt: null },
    { displayName: "Carl", lastSignInAt: "2026-11-01T00:00:00.000Z" },
  ];

  it("sorts alphabetically for 'name'", () => {
    const sorted = [...accounts].sort((a, b) =>
      compareAccountsBySort(a, b, "name")
    );
    assert.deepEqual(
      sorted.map((a) => a.displayName),
      ["Anna", "Bea", "Carl", "Mark", "Zeke"]
    );
  });

  it("sorts most recent first with never-logged-in last for 'recent'", () => {
    const sorted = [...accounts].sort((a, b) =>
      compareAccountsBySort(a, b, "recent")
    );
    assert.deepEqual(
      sorted.map((a) => a.displayName),
      ["Mark", "Zeke", "Carl", "Anna", "Bea"]
    );
  });

  it("sorts never-logged-in first then oldest first for 'least_recent'", () => {
    const sorted = [...accounts].sort((a, b) =>
      compareAccountsBySort(a, b, "least_recent")
    );
    assert.deepEqual(
      sorted.map((a) => a.displayName),
      ["Anna", "Bea", "Carl", "Zeke", "Mark"]
    );
  });
});
