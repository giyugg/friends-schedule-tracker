import {
  DAYS,
  END_HOUR,
  SLOT_MINUTES,
  START_HOUR,
  inferCourseCategory,
  normalizeTime,
  timeToMinutes,
} from "./schedule-utils.ts";
import type {
  ColorKey,
  DayOfWeek,
  ScheduleCategory,
  ScheduleEntry,
  ScheduleModality,
  Section,
} from "./types.ts";

export interface PositionedTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ScheduleImportEngine = "pdf-text" | "ocr";

export type ScheduleImportMode = "append" | "replace";

export interface ParsedScheduleDraft {
  tempId: string;
  dayOfWeek: DayOfWeek;
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
  courseCode: string;
  instructor: string;
  location: string;
  category: ScheduleCategory;
  modality: ScheduleModality;
  colorOverride: ColorKey | "";
  warnings: string[];
}

export interface ParsedSchedulePage {
  pageNumber: number;
  engine: ScheduleImportEngine;
  ocrConfidence?: number;
  previewDataUrl?: string;
  detectedSectionCode: string | null;
  detectedSchoolYear: string | null;
  detectedWeeklyLoad: string | null;
  entries: ParsedScheduleDraft[];
  warnings: string[];
  rawText: string;
}

export interface DraftValidationIssue {
  tempId: string;
  severity: "error" | "warning";
  message: string;
}

export interface DraftValidationResult {
  issuesByTempId: Record<string, DraftValidationIssue[]>;
  errorCount: number;
  warningCount: number;
}

const DAY_HEADER_MAP: Array<{ day: DayOfWeek; full: string; short: string }> = [
  { day: 1, full: "MONDAY", short: "MON" },
  { day: 2, full: "TUESDAY", short: "TUE" },
  { day: 3, full: "WEDNESDAY", short: "WED" },
  { day: 4, full: "THURSDAY", short: "THU" },
  { day: 5, full: "FRIDAY", short: "FRI" },
  { day: 6, full: "SATURDAY", short: "SAT" },
];

const TIME_RANGE_REGEX =
  /(\d{1,2})\s*[:.;]\s*(\d{2})\s*(AM|PM)\s*[-–—~]\s*(\d{1,2})\s*[:.;]\s*(\d{2})\s*(AM|PM)/i;

const FOOTER_REGEX =
  /\b(conforme|submitted\s+by|approved\s+by|date\s+printed)\b/i;

const ONLINE_CLASS_REGEX = /\bonline\s*class\b/i;

const ROOM_HINT_REGEX =
  /\b(hall|lab|laboratory|rm\.?|room|bldg\.?|building|gym|court|field|acad|avr|comlab|valencia|pimentel|natividad|federizo|roces|carpio|alvarado|florencio|con|cict)\b/i;

interface TextLine {
  y: number;
  height: number;
  text: string;
  items: PositionedTextItem[];
}

function cleanWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeCodeKey(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function to24HourTime(
  rawHour: string,
  rawMinute: string,
  rawPeriod: string
): string | null {
  const hour12 = Number(rawHour);
  const minute = Number(rawMinute);
  if (
    !Number.isInteger(hour12) ||
    !Number.isInteger(minute) ||
    hour12 < 1 ||
    hour12 > 12 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  const period = rawPeriod.toUpperCase();
  let hour24 = hour12 % 12;
  if (period === "PM") hour24 += 12;
  return `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function clampAndSnapTime(
  time24: string
): { value: string; adjusted: boolean } {
  const mins = timeToMinutes(time24);
  const minAllowed = START_HOUR * 60;
  const maxAllowed = END_HOUR * 60;
  const clamped = Math.min(maxAllowed, Math.max(minAllowed, mins));
  const snapped = Math.round(clamped / SLOT_MINUTES) * SLOT_MINUTES;
  const h = Math.floor(snapped / 60);
  const m = snapped % 60;
  const formatted = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return { value: formatted, adjusted: snapped !== mins };
}

function groupIntoLines(items: readonly PositionedTextItem[]): TextLine[] {
  const filtered = items
    .map((item) => ({ ...item, text: cleanWhitespace(item.text) }))
    .filter((item) => item.text.length > 0);

  if (filtered.length === 0) return [];

  const sorted = [...filtered].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: TextLine[] = [];

  for (const item of sorted) {
    const itemCenterY = item.y + item.height / 2;
    const last = lines[lines.length - 1];
    if (last) {
      const lastCenterY = last.y + last.height / 2;
      const tolerance = Math.max(4, Math.max(last.height, item.height) * 0.65);
      if (Math.abs(itemCenterY - lastCenterY) <= tolerance) {
        last.items.push(item);
        last.y = Math.min(last.y, item.y);
        last.height = Math.max(last.height, item.height);
        continue;
      }
    }
    lines.push({
      y: item.y,
      height: Math.max(item.height, 8),
      text: item.text,
      items: [item],
    });
  }

  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.text = cleanWhitespace(line.items.map((i) => i.text).join(" "));
  }

  return lines;
}

interface HeaderDetection {
  dayColumns: Array<{
    day: DayOfWeek;
    centerX: number;
    minX: number;
    maxX: number;
  }>;
  headerBottomY: number;
  headerTopY: number;
}

function detectDayHeaderColumns(
  items: readonly PositionedTextItem[]
): HeaderDetection | null {
  const normalizedItems = items
    .map((item) => ({
      item,
      upper: cleanWhitespace(item.text).toUpperCase().replace(/[^A-Z]/g, ""),
    }))
    .filter((entry) => entry.upper.length > 0);

  // Match full day names first; fall back to 3-letter abbreviations
  const candidatesByDay = new Map<DayOfWeek, PositionedTextItem[]>();

  for (const { day, full, short } of DAY_HEADER_MAP) {
    const fullMatches = normalizedItems
      .filter((entry) => entry.upper === full)
      .map((entry) => entry.item);

    if (fullMatches.length > 0) {
      candidatesByDay.set(day, fullMatches);
    } else {
      const shortMatches = normalizedItems
        .filter((entry) => entry.upper === short)
        .map((entry) => entry.item);
      if (shortMatches.length > 0) {
        candidatesByDay.set(day, shortMatches);
      }
    }
  }

  if (candidatesByDay.size < 3) {
    return null;
  }

  // Pick the horizontal band (Y) that contains the most day headers
  const allCandidates = Array.from(candidatesByDay.entries()).flatMap(
    ([day, list]) => list.map((item) => ({ day, item }))
  );

  let bestBand: Array<{ day: DayOfWeek; item: PositionedTextItem }> = [];
  for (const anchor of allCandidates) {
    const tol = Math.max(12, anchor.item.height * 1.5);
    const bandByDay = new Map<DayOfWeek, PositionedTextItem>();
    for (const candidate of allCandidates) {
      if (Math.abs(candidate.item.y - anchor.item.y) <= tol) {
        if (!bandByDay.has(candidate.day)) {
          bandByDay.set(candidate.day, candidate.item);
        }
      }
    }
    if (bandByDay.size > bestBand.length) {
      bestBand = Array.from(bandByDay.entries()).map(([day, item]) => ({
        day,
        item,
      }));
    }
  }

  if (bestBand.length < 3) {
    return null;
  }

  bestBand.sort((a, b) => a.item.x - b.item.x);

  const headerTopY = Math.min(...bestBand.map((b) => b.item.y));
  const headerBottomY = Math.max(
    ...bestBand.map((b) => b.item.y + b.item.height)
  );

  // Compute average spacing between consecutive day centers
  const centers = bestBand.map((b) => ({
    day: b.day,
    centerX: b.item.x + b.item.width / 2,
  }));

  const gaps: number[] = [];
  for (let i = 1; i < centers.length; i++) {
    gaps.push(centers[i].centerX - centers[i - 1].centerX);
  }
  const avgColWidth =
    gaps.length > 0
      ? gaps.reduce((sum, g) => sum + g, 0) / gaps.length
      : 100;

  // Check if there is a "TIME" header on the same row to refine left boundary
  const timeHeader = normalizedItems.find(
    (entry) =>
      entry.upper === "TIME" &&
      Math.abs(entry.item.y - headerTopY) <= Math.max(14, entry.item.height * 2)
  )?.item;

  const dayColumns = centers.map((col, idx) => {
    let minX: number;
    if (idx === 0) {
      if (timeHeader && timeHeader.x < col.centerX) {
        const timeRight = timeHeader.x + timeHeader.width;
        minX = Math.max(timeRight + 4, col.centerX - avgColWidth * 0.52);
      } else {
        minX = col.centerX - avgColWidth * 0.5;
      }
    } else {
      minX = (centers[idx - 1].centerX + col.centerX) / 2;
    }

    const maxX =
      idx === centers.length - 1
        ? col.centerX + avgColWidth * 0.55
        : (col.centerX + centers[idx + 1].centerX) / 2;

    return {
      day: col.day,
      centerX: col.centerX,
      minX,
      maxX,
    };
  });

  return {
    dayColumns,
    headerTopY,
    headerBottomY,
  };
}

function extractHeaderMetadata(headerLines: readonly TextLine[]): {
  detectedSectionCode: string | null;
  detectedSchoolYear: string | null;
  detectedWeeklyLoad: string | null;
} {
  let detectedSectionCode: string | null = null;
  let detectedSchoolYear: string | null = null;
  let detectedWeeklyLoad: string | null = null;

  for (const line of headerLines) {
    const text = line.text;

    if (!detectedSectionCode) {
      const secMatch = text.match(
        /\bSection\s*:\s*([A-Z0-9][A-Z0-9\s\-]{1,24}?)(?=\s+(?:College|Program|School\s+Year|Year\s+Level|Weekly\s+Load)\s*:|$)/i
      );
      if (secMatch?.[1]) {
        detectedSectionCode = cleanWhitespace(secMatch[1]);
      }
    }

    if (!detectedSchoolYear) {
      const syMatch = text.match(
        /\bSchool\s+Year\s*:\s*(.+?)(?=\s+(?:Weekly\s+Load|Section|College|Program)\s*:|$)/i
      );
      if (syMatch?.[1]) {
        detectedSchoolYear = cleanWhitespace(syMatch[1]);
      }
    }

    if (!detectedWeeklyLoad) {
      const loadMatch = text.match(/\bWeekly\s+Load\s*:\s*(.+)$/i);
      if (loadMatch?.[1]) {
        detectedWeeklyLoad = cleanWhitespace(loadMatch[1]);
      }
    }
  }

  return {
    detectedSectionCode,
    detectedSchoolYear,
    detectedWeeklyLoad,
  };
}

function looksLikeInstructorLine(line: string): boolean {
  if (ROOM_HINT_REGEX.test(line)) return false;
  if (ONLINE_CLASS_REGEX.test(line)) return false;
  // Standard BulSU format: "Flores, Mavel S." or "Bernaldez, Orlando R." or "Pulumbarit, Jaime"
  if (/^[A-Za-zÑñ.'\-\s]+,\s*[A-Za-zÑñ.'\-\s]+$/.test(line)) {
    return true;
  }
  return false;
}

function parseCardDetails(
  detailLines: readonly string[],
  detectedSectionCode: string | null
): {
  instructor: string;
  location: string;
  modality: ScheduleModality;
} {
  const sectionKey = detectedSectionCode
    ? normalizeCodeKey(detectedSectionCode)
    : null;

  const meaningful = detailLines
    .map(cleanWhitespace)
    .filter((line) => {
      if (!line) return false;
      if (sectionKey && normalizeCodeKey(line) === sectionKey) return false;
      return true;
    });

  const hasOnline = meaningful.some((line) => ONLINE_CLASS_REGEX.test(line));
  if (hasOnline) {
    const nonOnline = meaningful.filter(
      (line) => !ONLINE_CLASS_REGEX.test(line)
    );
    const instructor = nonOnline.join(" ").trim();
    return {
      instructor,
      location: "ONLINE CLASS",
      modality: "online",
    };
  }

  if (meaningful.length === 0) {
    return {
      instructor: "",
      location: "",
      modality: "ftf",
    };
  }

  let instructor = "";
  const locationParts: string[] = [];

  for (let i = 0; i < meaningful.length; i++) {
    const line = meaningful[i];
    if (!instructor && i === 0 && looksLikeInstructorLine(line)) {
      instructor = line;
    } else {
      locationParts.push(line);
    }
  }

  return {
    instructor,
    location: cleanWhitespace(locationParts.join(" ")),
    modality: "ftf",
  };
}

export function parseScheduleFromPositionedItems(
  items: readonly PositionedTextItem[],
  options: {
    pageNumber: number;
    engine: ScheduleImportEngine;
    ocrConfidence?: number;
    previewDataUrl?: string;
  }
): ParsedSchedulePage {
  const warnings: string[] = [];
  const allLines = groupIntoLines(items);
  const rawText = allLines.map((l) => l.text).join("\n");

  const header = detectDayHeaderColumns(items);
  if (!header) {
    warnings.push(
      "Could not detect MONDAY–SATURDAY column headers on this page. Check the file or add rows manually."
    );
    const meta = extractHeaderMetadata(allLines.slice(0, 12));
    return {
      pageNumber: options.pageNumber,
      engine: options.engine,
      ocrConfidence: options.ocrConfidence,
      previewDataUrl: options.previewDataUrl,
      ...meta,
      entries: [],
      warnings,
      rawText,
    };
  }

  const headerLines = allLines.filter((line) => line.y < header.headerTopY);
  const meta = extractHeaderMetadata(headerLines);

  // Detect footer Y boundary
  const footerLine = allLines.find(
    (line) => line.y > header.headerBottomY && FOOTER_REGEX.test(line.text)
  );
  const footerTopY = footerLine ? footerLine.y - 2 : Number.POSITIVE_INFINITY;

  const bodyItems = items.filter(
    (item) =>
      cleanWhitespace(item.text).length > 0 &&
      item.y > header.headerBottomY + 1 &&
      item.y < footerTopY
  );

  const entries: ParsedScheduleDraft[] = [];
  let draftCounter = 0;

  for (const col of header.dayColumns) {
    const colItems = bodyItems.filter((item) => {
      const cx = item.x + item.width / 2;
      return cx >= col.minX && cx < col.maxX;
    });

    const colLines = groupIntoLines(colItems);
    if (colLines.length === 0) continue;

    // Identify all lines containing a time range
    const timeLineIndices: number[] = [];
    for (let i = 0; i < colLines.length; i++) {
      if (TIME_RANGE_REGEX.test(colLines[i].text)) {
        timeLineIndices.push(i);
      }
    }

    for (let k = 0; k < timeLineIndices.length; k++) {
      const timeIdx = timeLineIndices[k];
      const prevTimeIdx = k > 0 ? timeLineIndices[k - 1] : -1;
      const nextTimeIdx =
        k + 1 < timeLineIndices.length
          ? timeLineIndices[k + 1]
          : colLines.length;

      const timeLineText = colLines[timeIdx].text;
      const match = timeLineText.match(TIME_RANGE_REGEX);
      if (!match) continue;

      const rawStart = to24HourTime(match[1], match[2], match[3]);
      const rawEnd = to24HourTime(match[4], match[5], match[6]);
      if (!rawStart || !rawEnd) continue;

      const rowWarnings: string[] = [];
      const startSnapped = clampAndSnapTime(rawStart);
      const endSnapped = clampAndSnapTime(rawEnd);
      if (startSnapped.adjusted || endSnapped.adjusted) {
        rowWarnings.push(
          `Time adjusted to 30-min grid (${rawStart}–${rawEnd} → ${startSnapped.value}–${endSnapped.value}).`
        );
      }

      // Course code is the line immediately above the time line (if available)
      const courseIdx = timeIdx - 1 > prevTimeIdx ? timeIdx - 1 : -1;
      const courseCode = courseIdx >= 0 ? colLines[courseIdx].text : "";
      if (!courseCode) {
        rowWarnings.push("Course code was not detected — please enter it.");
      }

      // Detail lines run from timeIdx + 1 up to the line before the next card's course code
      const detailEndIdx =
        k + 1 < timeLineIndices.length ? nextTimeIdx - 1 : colLines.length;
      const detailLines = colLines
        .slice(timeIdx + 1, Math.max(timeIdx + 1, detailEndIdx))
        .map((l) => l.text);

      const { instructor, location, modality } = parseCardDetails(
        detailLines,
        meta.detectedSectionCode
      );

      if (modality === "ftf" && !location) {
        rowWarnings.push("Room / location not detected.");
      }

      draftCounter += 1;
      entries.push({
        tempId: `p${options.pageNumber}-d${col.day}-${draftCounter}`,
        dayOfWeek: col.day,
        startTime: startSnapped.value,
        endTime: endSnapped.value,
        courseCode,
        instructor,
        location,
        category: inferCourseCategory(courseCode),
        modality,
        colorOverride: "",
        warnings: rowWarnings,
      });
    }
  }

  entries.sort(
    (a, b) =>
      a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)
  );

  if (entries.length === 0) {
    warnings.push(
      "No class blocks were detected on this page. You can still add classes manually below."
    );
  }

  if (
    options.engine === "ocr" &&
    typeof options.ocrConfidence === "number" &&
    options.ocrConfidence < 75
  ) {
    warnings.push(
      `OCR confidence was ${Math.round(options.ocrConfidence)}%. Double-check course codes, times, and names carefully.`
    );
  }

  return {
    pageNumber: options.pageNumber,
    engine: options.engine,
    ocrConfidence: options.ocrConfidence,
    previewDataUrl: options.previewDataUrl,
    ...meta,
    entries,
    warnings,
    rawText,
  };
}

export function matchSectionCode(
  detectedSectionCode: string | null,
  sections: readonly Pick<Section, "id" | "code">[]
): string | null {
  if (!detectedSectionCode || sections.length === 0) return null;

  const exact = sections.find(
    (s) =>
      cleanWhitespace(s.code).toUpperCase() ===
      cleanWhitespace(detectedSectionCode).toUpperCase()
  );
  if (exact) return exact.id;

  const normalizedTarget = normalizeCodeKey(detectedSectionCode);
  if (!normalizedTarget) return null;

  const loose = sections.find(
    (s) => normalizeCodeKey(s.code) === normalizedTarget
  );
  return loose?.id ?? null;
}

export function validateDraftEntries(
  drafts: readonly ParsedScheduleDraft[],
  existingSectionEntries: readonly Pick<
    ScheduleEntry,
    "id" | "day_of_week" | "start_time" | "end_time" | "course_code"
  >[],
  mode: ScheduleImportMode
): DraftValidationResult {
  const issuesByTempId: Record<string, DraftValidationIssue[]> = {};

  const pushIssue = (issue: DraftValidationIssue) => {
    if (!issuesByTempId[issue.tempId]) {
      issuesByTempId[issue.tempId] = [];
    }
    issuesByTempId[issue.tempId].push(issue);
  };

  for (const draft of drafts) {
    for (const w of draft.warnings) {
      pushIssue({ tempId: draft.tempId, severity: "warning", message: w });
    }

    if (!draft.courseCode.trim()) {
      pushIssue({
        tempId: draft.tempId,
        severity: "error",
        message: "Course code is required.",
      });
    }

    const startMins = timeToMinutes(draft.startTime);
    const endMins = timeToMinutes(draft.endTime);

    if (Number.isNaN(startMins) || Number.isNaN(endMins)) {
      pushIssue({
        tempId: draft.tempId,
        severity: "error",
        message: "Invalid start or end time.",
      });
      continue;
    }

    if (endMins <= startMins) {
      pushIssue({
        tempId: draft.tempId,
        severity: "error",
        message: "End time must be after start time.",
      });
    }
  }

  // Check internal overlaps among drafts on the same day
  for (let i = 0; i < drafts.length; i++) {
    const a = drafts[i];
    const aStart = timeToMinutes(a.startTime);
    const aEnd = timeToMinutes(a.endTime);
    if (Number.isNaN(aStart) || Number.isNaN(aEnd) || aEnd <= aStart) continue;

    for (let j = i + 1; j < drafts.length; j++) {
      const b = drafts[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      const bStart = timeToMinutes(b.startTime);
      const bEnd = timeToMinutes(b.endTime);
      if (Number.isNaN(bStart) || Number.isNaN(bEnd) || bEnd <= bStart) {
        continue;
      }

      if (aStart < bEnd && aEnd > bStart) {
        const dayLabel =
          DAYS.find((d) => d.value === a.dayOfWeek)?.short ?? "Day";
        pushIssue({
          tempId: a.tempId,
          severity: "error",
          message: `Overlaps with "${b.courseCode || "another draft"}" on ${dayLabel} (${b.startTime}–${b.endTime}).`,
        });
        pushIssue({
          tempId: b.tempId,
          severity: "error",
          message: `Overlaps with "${a.courseCode || "another draft"}" on ${dayLabel} (${a.startTime}–${a.endTime}).`,
        });
      }
    }
  }

  // Check overlaps against existing DB entries when appending
  if (mode === "append") {
    for (const draft of drafts) {
      const dStart = timeToMinutes(draft.startTime);
      const dEnd = timeToMinutes(draft.endTime);
      if (Number.isNaN(dStart) || Number.isNaN(dEnd) || dEnd <= dStart) {
        continue;
      }

      const conflict = existingSectionEntries.find((existing) => {
        if (existing.day_of_week !== draft.dayOfWeek) return false;
        const eStart = timeToMinutes(existing.start_time);
        const eEnd = timeToMinutes(existing.end_time);
        return dStart < eEnd && dEnd > eStart;
      });

      if (conflict) {
        pushIssue({
          tempId: draft.tempId,
          severity: "error",
          message: `Overlaps existing "${conflict.course_code}" (${normalizeTime(conflict.start_time)}–${normalizeTime(conflict.end_time)}). Switch to Replace or adjust time.`,
        });
      }
    }
  }

  let errorCount = 0;
  let warningCount = 0;
  for (const list of Object.values(issuesByTempId)) {
    for (const issue of list) {
      if (issue.severity === "error") errorCount += 1;
      else warningCount += 1;
    }
  }

  return {
    issuesByTempId,
    errorCount,
    warningCount,
  };
}
