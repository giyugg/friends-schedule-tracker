export type AccountSortMode = "name" | "recent" | "least_recent";

export type SignInRecencyTone = "recent" | "normal" | "stale" | "never";

const MANILA_TIME_ZONE = "Asia/Manila";
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const MONTH_MS = 30 * DAY_MS;

function parseTimestampMs(isoString: string | null | undefined): number | null {
  if (!isoString) return null;
  const ms = Date.parse(isoString);
  return Number.isNaN(ms) ? null : ms;
}

function getManilaYear(ms: number): string {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    timeZone: MANILA_TIME_ZONE,
  }).format(new Date(ms));
}

/**
 * Formats a Supabase `last_sign_in_at` ISO timestamp as a concise relative string
 * (or short Manila date once 30+ days old). Returns `"Never logged in"` when absent.
 */
export function formatRelativeLastSignIn(
  isoString: string | null | undefined,
  nowMs: number
): string {
  const signInMs = parseTimestampMs(isoString);
  if (signInMs === null) {
    return "Never logged in";
  }

  const diffMs = Math.max(0, nowMs - signInMs);

  if (diffMs < MINUTE_MS) {
    return "Just now";
  }
  if (diffMs < HOUR_MS) {
    const mins = Math.floor(diffMs / MINUTE_MS);
    return `${mins}m ago`;
  }
  if (diffMs < DAY_MS) {
    const hours = Math.floor(diffMs / HOUR_MS);
    return `${hours}h ago`;
  }
  if (diffMs < WEEK_MS) {
    const days = Math.floor(diffMs / DAY_MS);
    return `${days}d ago`;
  }
  if (diffMs < MONTH_MS) {
    const weeks = Math.floor(diffMs / WEEK_MS);
    return `${weeks}w ago`;
  }

  const sameYear = getManilaYear(signInMs) === getManilaYear(nowMs);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone: MANILA_TIME_ZONE,
  }).format(new Date(signInMs));
}

/**
 * Formats a `last_sign_in_at` timestamp as an exact `Asia/Manila` date/time for tooltips.
 */
export function formatExactManilaTimestamp(
  isoString: string | null | undefined
): string {
  const signInMs = parseTimestampMs(isoString);
  if (signInMs === null) {
    return "Has not signed in yet";
  }

  const formatted = new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: MANILA_TIME_ZONE,
  }).format(new Date(signInMs));

  return `${formatted} PHT`;
}

/**
 * Classifies how recently an account signed in for subtle visual styling.
 */
export function getSignInRecencyTone(
  isoString: string | null | undefined,
  nowMs: number
): SignInRecencyTone {
  const signInMs = parseTimestampMs(isoString);
  if (signInMs === null) return "never";

  const diffMs = Math.max(0, nowMs - signInMs);
  if (diffMs <= DAY_MS) return "recent";
  if (diffMs <= MONTH_MS) return "normal";
  return "stale";
}

export interface SortableAccountLike {
  displayName: string;
  lastSignInAt: string | null | undefined;
}

/**
 * Comparator for sorting accounts by name, most recently active, or least recently active.
 */
export function compareAccountsBySort(
  a: SortableAccountLike,
  b: SortableAccountLike,
  sortMode: AccountSortMode
): number {
  const nameCmp = a.displayName.localeCompare(b.displayName);
  if (sortMode === "name") {
    return nameCmp;
  }

  const aMs = parseTimestampMs(a.lastSignInAt);
  const bMs = parseTimestampMs(b.lastSignInAt);

  if (sortMode === "recent") {
    if (aMs === null && bMs === null) return nameCmp;
    if (aMs === null) return 1;
    if (bMs === null) return -1;
    if (bMs !== aMs) return bMs - aMs;
    return nameCmp;
  }

  // "least_recent": never logged in first, then oldest sign-in first
  if (aMs === null && bMs === null) return nameCmp;
  if (aMs === null) return -1;
  if (bMs === null) return 1;
  if (aMs !== bMs) return aMs - bMs;
  return nameCmp;
}
