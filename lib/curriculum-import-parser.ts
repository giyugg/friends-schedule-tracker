import { COLLEGES } from "./academic-catalog.ts";
import {
  inferCurriculumSubjectCategory,
  normalizeCourseCode,
  normalizeCourseCodeKey,
} from "./curriculum-utils.ts";
import type {
  PositionedTextItem,
  ScheduleImportEngine,
} from "./schedule-import-parser.ts";
import type { GradeSemesterType, ScheduleCategory } from "./types.ts";

export interface ParsedCurriculumSubjectDraft {
  tempId: string;
  courseCode: string;
  courseName: string;
  yearLevel: number;
  semesterType: GradeSemesterType;
  units: number;
  isAcademic: boolean;
  specialization: string | null;
  defaultCategory: ScheduleCategory;
}

export interface ParsedCurriculumPage {
  pageNumber: number;
  engine: ScheduleImportEngine;
  ocrConfidence?: number;
  previewDataUrl?: string;
  lines: string[];
  rawText: string;
}

export interface ParsedCurriculumResult {
  detectedProgramCode: string | null;
  detectedLabel: string | null;
  subjects: ParsedCurriculumSubjectDraft[];
  electiveTablesFound: number;
  warnings: string[];
}

export interface CurriculumValidationResult {
  issuesByTempId: Record<string, { errors: string[]; warnings: string[] }>;
  errorCount: number;
  warningCount: number;
}

/**
 * Group positioned PDF/OCR items into visual lines sorted top-to-bottom,
 * joining items left-to-right.
 */
export function positionedItemsToLines(items: PositionedTextItem[]): string[] {
  if (items.length === 0) return [];

  const sorted = [...items].sort((a, b) => {
    const yDiff = a.y - b.y;
    if (Math.abs(yDiff) > 4) return yDiff;
    return a.x - b.x;
  });

  const lines: { y: number; items: PositionedTextItem[] }[] = [];
  for (const item of sorted) {
    const text = item.text.trim();
    if (!text) continue;
    const tolerance = Math.max(5, Math.min(12, item.height * 0.6));
    const existing = lines.find((l) => Math.abs(l.y - item.y) <= tolerance);
    if (existing) {
      existing.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }

  return lines
    .sort((a, b) => a.y - b.y)
    .map((line) =>
      line.items
        .sort((a, b) => a.x - b.x)
        .map((i) => i.text.trim())
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter(Boolean);
}

export function buildParsedCurriculumPage(
  items: PositionedTextItem[],
  ctx: {
    pageNumber: number;
    engine: ScheduleImportEngine;
    ocrConfidence?: number;
    previewDataUrl?: string;
  }
): ParsedCurriculumPage {
  const lines = positionedItemsToLines(items);
  return {
    pageNumber: ctx.pageNumber,
    engine: ctx.engine,
    ocrConfidence: ctx.ocrConfidence,
    previewDataUrl: ctx.previewDataUrl,
    lines,
    rawText: lines.join("\n"),
  };
}

function detectProgramCodeFromText(fullText: string): string | null {
  const upper = fullText.toUpperCase();

  // First try exact full program name match from academic-catalog.ts
  for (const college of COLLEGES) {
    for (const program of college.programs) {
      if (upper.includes(program.name.toUpperCase())) {
        return program.code;
      }
    }
  }

  // Fallback: match program code token in header lines (first 15 lines)
  const headerLines = fullText
    .split("\n")
    .slice(0, 15)
    .join(" ")
    .toUpperCase();
  for (const college of COLLEGES) {
    for (const program of college.programs) {
      const escaped = program.code
        .toUpperCase()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`\\b${escaped}\\b`).test(headerLines)) {
        return program.code;
      }
    }
  }

  return null;
}

function detectLabelFromText(fullText: string): string | null {
  const implMatch = fullText.match(
    /\b(Implemented\s+(?:AY\s*)?\d{4}\s*[-–]\s*\d{4})\b/i
  );
  if (implMatch) {
    return implMatch[1].replace(/\s+/g, " ").trim();
  }
  const cmoMatch = fullText.match(/\b(CMO\s+No\.\s*\d+\s*s\.\s*\d{4})\b/i);
  if (cmoMatch) {
    return cmoMatch[1].replace(/\s+/g, " ").trim();
  }
  const revMatch = fullText.match(/\b(Revised\s+\d{4}(?:\s*[-–]\s*\d{4})?)\b/i);
  if (revMatch) {
    return revMatch[1].replace(/\s+/g, " ").trim();
  }
  return null;
}

function detectYearLevelHeading(line: string): number | null {
  const trimmed = line.trim();
  if (/^FIRST\s+YEAR\b/i.test(trimmed) || /^1ST\s+YEAR\b/i.test(trimmed)) {
    return 1;
  }
  if (/^SECOND\s+YEAR\b/i.test(trimmed) || /^2ND\s+YEAR\b/i.test(trimmed)) {
    return 2;
  }
  if (/^THIRD\s+YEAR\b/i.test(trimmed) || /^3RD\s+YEAR\b/i.test(trimmed)) {
    return 3;
  }
  if (/^FOURTH\s+YEAR\b/i.test(trimmed) || /^4TH\s+YEAR\b/i.test(trimmed)) {
    return 4;
  }
  if (/^FIFTH\s+YEAR\b/i.test(trimmed) || /^5TH\s+YEAR\b/i.test(trimmed)) {
    return 5;
  }
  return null;
}

function detectSemesterHeading(line: string): GradeSemesterType | null {
  const trimmed = line.trim();
  if (/^First\s+Semester\b/i.test(trimmed) || /^1st\s+Semester\b/i.test(trimmed)) {
    return "1st";
  }
  if (
    /^Second\s+Semester\b/i.test(trimmed) ||
    /^2nd\s+Semester\b/i.test(trimmed)
  ) {
    return "2nd";
  }
  if (/^(Midyear|Mid-Year|Summer)\b/i.test(trimmed)) {
    return "midyear";
  }
  return null;
}

function detectSpecializationTableHeader(line: string): string | null {
  const upper = line.toUpperCase();
  if (
    upper.includes("SPECIALIZATION COURSES") ||
    upper.includes("TRACK COURSES") ||
    upper.includes("ELECTIVE COURSES")
  ) {
    if (
      upper.includes("WEB AND MOBILE") ||
      upper.includes("WMAD") ||
      upper.includes("WMD")
    ) {
      return "WMAD";
    }
    if (
      upper.includes("DATA AND BUSINESS ANALYTICS") ||
      upper.includes("DATA & BUSINESS ANALYTICS") ||
      upper.includes("DBA")
    ) {
      return "DBA";
    }
    if (upper.includes("INFRASTRUCTURE SERVICES") || /\bIS\b/.test(upper)) {
      return "IS";
    }
  }
  return null;
}

// Matches a course code at the start of a line, e.g.:
// CC 102, IT 304W, PATHFit 1, PAL101, FL101, SSP 101d, CAP 301W, MST 101a, NSTP 10
const COURSE_CODE_PATTERN =
  /^((?:PATHFit|NSTP|CAP|SSP|MST|TCW|MMW|RPH|PCM|ARP|UTS|PAL|STS|RLW|ETH|AAP|FL|[A-Z]{2,6})\s*\d{1,4}[A-Za-z]?)\b/i;

// Matches the 4 numeric columns in a BulSU prospectus row:
// LAB_UNITS  LAB_HOURS  LEC_UNITS  LEC_HOURS  [PREREQ...]
// where LEC_UNITS may be parenthesized e.g. "(3)" for non-academic NSTP, or decimal e.g. "6.0"
const UNITS_COLUMNS_REGEX =
  /\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\(\d+(?:\.\d+)?\)|\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s+|$)/;

function isTableHeaderOrTotalLine(line: string): boolean {
  const upper = line.trim().toUpperCase();
  if (!upper) return true;
  if (/^TOTAL\b/.test(upper)) return true;
  if (/^COURSE\s*$/.test(upper) || /^CODE\s*$/.test(upper)) return true;
  if (upper.includes("COURSE CODE") && upper.includes("DESCRIPTIVE TITLE")) {
    return true;
  }
  if (
    upper.includes("DESCRIPTIVE TITLE") ||
    upper.includes("NO. OF LAB") ||
    upper.includes("NO. OF LEC") ||
    upper.includes("LAB UNITS") ||
    upper.includes("LEC UNITS") ||
    upper.includes("TOTAL HOURS MAJOR")
  ) {
    return true;
  }
  if (/^(PREREQ\.?|CO-REQ\.?|LAB|LEC|UNITS|HOURS|NO\. OF)+(\s+(PREREQ\.?|CO-REQ\.?|LAB|LEC|UNITS|HOURS|NO\. OF)+)*$/i.test(upper)) {
    return true;
  }
  return false;
}

function inferSpecializationFromCode(code: string): string | null {
  const clean = normalizeCourseCode(code);
  // e.g. IT 304W, IT 3112W, CAP 301W, CAP 401W
  if (/\d+W$/.test(clean)) return "WMAD";
  // e.g. IT 304D, IT 3112D, CAP 301D, CAP 401B (typo in BSIT PDF for DBA!)
  if (/\d+D$/.test(clean) || /^CAP\s*401B$/.test(clean)) return "DBA";
  // e.g. IT 304I, IT 3112I, CAP 301I, CAP 401I
  if (/\d+I$/.test(clean)) return "IS";
  return null;
}

function parseUnitsToken(raw: string): { value: number; isParenthesized: boolean } {
  const trimmed = raw.trim();
  const isParenthesized = trimmed.startsWith("(") && trimmed.endsWith(")");
  const num = Number.parseFloat(trimmed.replace(/[()]/g, ""));
  return {
    value: Number.isFinite(num) ? num : 0,
    isParenthesized,
  };
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/\u202f|\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractCodesFromText(text: string): string[] {
  const codes: string[] = [];
  const regex =
    /\b((?:PATHFit|NSTP|CAP|SSP|MST|TCW|MMW|RPH|PCM|ARP|UTS|PAL|STS|RLW|ETH|AAP|FL|[A-Z]{2,5})\s*\d{1,4}[A-Za-z]?)\b/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const candidate = normalizeCourseCode(match[1]);
    // Ignore year numbers like "2023" or "25"
    if (/^[A-Z]/.test(candidate)) {
      codes.push(candidate);
    }
  }
  return codes;
}

/**
 * Parse raw curriculum text (across all pages) into structured subjects.
 * Also works directly on plain OCR/PDF text for easy unit testing.
 */
export function parseCurriculumFromText(rawText: string): ParsedCurriculumResult {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\u202f|\u00a0/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  return parseCurriculumFromLines(lines);
}

export function parseCurriculumPages(
  pages: readonly ParsedCurriculumPage[]
): ParsedCurriculumResult {
  const allLines = pages.flatMap((p) => p.lines);
  return parseCurriculumFromLines(allLines);
}

export function parseCurriculumFromLines(
  lines: readonly string[]
): ParsedCurriculumResult {
  const fullText = lines.join("\n");
  const detectedProgramCode = detectProgramCodeFromText(fullText);
  const detectedLabel = detectLabelFromText(fullText);
  const warnings: string[] = [];

  // Pass 1: Extract specialization elective tables (e.g. Elective 1 -> UI/UX Design)
  const electivesByTrack = new Map<string, Map<number, string>>();
  let activeElectiveTrack: string | null = null;
  for (const line of lines) {
    const trackHeader = detectSpecializationTableHeader(line);
    if (trackHeader) {
      activeElectiveTrack = trackHeader;
      if (!electivesByTrack.has(trackHeader)) {
        electivesByTrack.set(trackHeader, new Map());
      }
      continue;
    }

    if (activeElectiveTrack) {
      const electiveMatch = line.match(/^Elective\s+(\d+)\s+(.+)$/i);
      if (electiveMatch) {
        const num = Number.parseInt(electiveMatch[1], 10);
        const title = cleanTitle(electiveMatch[2]);
        if (num > 0 && title) {
          electivesByTrack.get(activeElectiveTrack)!.set(num, title);
        }
        continue;
      }
      // If we hit a new year/semester heading, leave elective table mode
      if (detectYearLevelHeading(line) || detectSemesterHeading(line)) {
        activeElectiveTrack = null;
      }
    }
  }

  // Pass 2: Walk curriculum rows across years & semesters
  let currentYear = 1;
  let currentSemester: GradeSemesterType = "1st";
  let inElectiveSection = false;

  const subjects: ParsedCurriculumSubjectDraft[] = [];
  const seenKeys = new Set<string>();
  let counter = 1;

  // Buffers for multi-line / stacked cells (like IT 304W / IT 304D / IT 304I)
  let pendingCodes: string[] = [];
  let pendingTitleParts: string[] = [];

  const pushSubject = (params: {
    courseCode: string;
    courseName: string;
    yearLevel: number;
    semesterType: GradeSemesterType;
    labUnits: number;
    lecUnits: number;
    isAcademic: boolean;
    specialization: string | null;
  }) => {
    const code = normalizeCourseCode(params.courseCode);
    const key = normalizeCourseCodeKey(code);
    if (!key || seenKeys.has(key)) return;

    let finalTitle = cleanTitle(params.courseName);
    const spec = params.specialization ?? inferSpecializationFromCode(code);

    // Enrich "Specialization N WMAD/DBA/IS" with the elective title from pages 4–5
    const specElectiveMatch = finalTitle.match(
      /^Specialization\s+(\d+)\b/i
    );
    if (specElectiveMatch && spec) {
      const electiveNum = Number.parseInt(specElectiveMatch[1], 10);
      const electiveTitle = electivesByTrack.get(spec)?.get(electiveNum);
      if (electiveTitle) {
        finalTitle = `Specialization ${electiveNum}: ${electiveTitle}`;
      }
    }

    const totalUnits = Number((params.labUnits + params.lecUnits).toFixed(2));
    const safeUnits = totalUnits > 0 ? totalUnits : 3;

    const isNstp = /^NSTP\b/i.test(code);
    const isAcademic = isNstp ? false : params.isAcademic;

    seenKeys.add(key);
    subjects.push({
      tempId: `curr-${counter++}`,
      courseCode: code,
      courseName: finalTitle || code,
      yearLevel: params.yearLevel,
      semesterType: params.semesterType,
      units: safeUnits,
      isAcademic,
      specialization: spec,
      defaultCategory: inferCurriculumSubjectCategory(
        code,
        finalTitle,
        params.labUnits
      ),
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Stop parsing curriculum table rows once we enter trailing specialization elective tables
    if (detectSpecializationTableHeader(line)) {
      inElectiveSection = true;
      pendingCodes = [];
      pendingTitleParts = [];
      continue;
    }

    const yearHeading = detectYearLevelHeading(line);
    if (yearHeading !== null) {
      currentYear = yearHeading;
      inElectiveSection = false;
      pendingCodes = [];
      pendingTitleParts = [];
      continue;
    }

    const semHeading = detectSemesterHeading(line);
    if (semHeading !== null) {
      currentSemester = semHeading;
      inElectiveSection = false;
      pendingCodes = [];
      pendingTitleParts = [];
      continue;
    }

    if (inElectiveSection) continue;
    if (isTableHeaderOrTotalLine(line)) {
      pendingCodes = [];
      pendingTitleParts = [];
      continue;
    }

    // Check if this line contains the 4 numeric columns (labUnits, labHours, lecUnits, lecHours)
    const unitsMatch = line.match(UNITS_COLUMNS_REGEX);

    if (unitsMatch && unitsMatch.index !== undefined) {
      const beforeUnits = line.slice(0, unitsMatch.index).trim();
      const labUnits = parseUnitsToken(unitsMatch[1]).value;
      const lecParsed = parseUnitsToken(unitsMatch[3]);
      const lecUnits = lecParsed.value;
      const isAcademic = !lecParsed.isParenthesized;

      // Case A: We had stacked codes buffered on preceding lines (e.g. IT 304W / IT 304D / IT 304I)
      if (pendingCodes.length > 0) {
        // The line with units may start with the last code or title fragment
        const leadingCodeMatch = beforeUnits.match(COURSE_CODE_PATTERN);
        let titleSegment = beforeUnits;
        if (leadingCodeMatch) {
          const code = normalizeCourseCode(leadingCodeMatch[1]);
          if (!pendingCodes.includes(code)) {
            pendingCodes.push(code);
          }
          titleSegment = beforeUnits.slice(leadingCodeMatch[0].length).trim();
        }
        if (titleSegment) {
          pendingTitleParts.push(titleSegment);
        }

        const combinedTitle = cleanTitle(pendingTitleParts.join(" "));

        // Look ahead for any continuation lines that are pure Specialization / Project / Capstone titles
        // before the next course code or heading
        const lookaheadTitles: string[] = [];
        let j = i + 1;
        while (j < lines.length) {
          const nextLine = lines[j];
          if (
            detectYearLevelHeading(nextLine) ||
            detectSemesterHeading(nextLine) ||
            detectSpecializationTableHeader(nextLine) ||
            isTableHeaderOrTotalLine(nextLine) ||
            UNITS_COLUMNS_REGEX.test(nextLine) ||
            COURSE_CODE_PATTERN.test(nextLine)
          ) {
            break;
          }
          // Ignore pure prereq/coreq noise lines
          if (
            /^(NONE|INONE|IT\s*\d+|CAP\s*\d+|CC\s*\d+|SSP\s*\d+|T\d+)/i.test(
              nextLine
            )
          ) {
            j++;
            continue;
          }
          lookaheadTitles.push(nextLine);
          j++;
        }

        const fullTrackText = cleanTitle(
          [combinedTitle, ...lookaheadTitles].join(" ")
        );

        // Emit one subject per stacked code
        for (const code of pendingCodes) {
          const spec = inferSpecializationFromCode(code);
          const derivedTitle = deriveStackedTrackTitle(
            code,
            spec,
            fullTrackText
          );
          pushSubject({
            courseCode: code,
            courseName: derivedTitle,
            yearLevel: currentYear,
            semesterType: currentSemester,
            labUnits,
            lecUnits,
            isAcademic,
            specialization: spec,
          });
        }

        pendingCodes = [];
        pendingTitleParts = [];
        continue;
      }

      // Case B: Normal single-line subject row (code + title + units on same line)
      const codeMatch = beforeUnits.match(COURSE_CODE_PATTERN);
      if (codeMatch) {
        const code = normalizeCourseCode(codeMatch[1]);
        const title = cleanTitle(beforeUnits.slice(codeMatch[0].length));
        pushSubject({
          courseCode: code,
          courseName: title,
          yearLevel: currentYear,
          semesterType: currentSemester,
          labUnits,
          lecUnits,
          isAcademic,
          specialization: inferSpecializationFromCode(code),
        });
        continue;
      }

      // Case C: Multi-line wrapped title where previous line had the code + first part of title
      if (pendingTitleParts.length > 0) {
        const combined = cleanTitle([...pendingTitleParts, beforeUnits].join(" "));
        const wrappedCodeMatch = combined.match(COURSE_CODE_PATTERN);
        if (wrappedCodeMatch) {
          const code = normalizeCourseCode(wrappedCodeMatch[1]);
          const title = cleanTitle(combined.slice(wrappedCodeMatch[0].length));
          pushSubject({
            courseCode: code,
            courseName: title,
            yearLevel: currentYear,
            semesterType: currentSemester,
            labUnits,
            lecUnits,
            isAcademic,
            specialization: inferSpecializationFromCode(code),
          });
        }
        pendingTitleParts = [];
        continue;
      }
    }

    // No units on this line — could be:
    // 1. A stacked course code line (e.g. "IT 304W", "IT 304D", "IT 304I", "CAP 301W")
    // 2. The start of a wrapped single-subject row (e.g. "IT 207 Integrative Programming" followed by "and Technologies 1 3 2 2 ...")
    const standaloneCodeMatch = line.match(COURSE_CODE_PATTERN);
    if (standaloneCodeMatch) {
      const code = normalizeCourseCode(standaloneCodeMatch[1]);
      const rest = line.slice(standaloneCodeMatch[0].length).trim();

      // Ignore prereq/coreq overflow lines like "IT 208 / IT 206 /" or "IT 304W/IT"
      if (
        rest.startsWith("/") ||
        /^(?:IT|CC|CAP|SSP|MMW|NSTP)\s*\d+[A-Z]?\s*\//i.test(line) ||
        /^T\d+/i.test(line)
      ) {
        continue;
      }

      // If it's a pure code or a stacked specialization code (ending in W/D/I/B)
      if (!rest) {
        pendingCodes.push(code);
        continue;
      }

      // If we already have pendingCodes and this is another code + title fragment
      if (pendingCodes.length > 0 && inferSpecializationFromCode(code)) {
        pendingCodes.push(code);
        pendingTitleParts.push(rest);
        continue;
      }

      // Otherwise treat as start of a wrapped row (check if next 1-3 lines have units)
      const nextFewHaveUnits =
        (i + 1 < lines.length && UNITS_COLUMNS_REGEX.test(lines[i + 1])) ||
        (i + 2 < lines.length && UNITS_COLUMNS_REGEX.test(lines[i + 2])) ||
        (i + 3 < lines.length && UNITS_COLUMNS_REGEX.test(lines[i + 3]));

      if (nextFewHaveUnits) {
        if (inferSpecializationFromCode(code)) {
          pendingCodes.push(code);
          pendingTitleParts.push(rest);
        } else {
          pendingTitleParts = [line];
        }
        continue;
      }
    } else if (pendingCodes.length > 0 || pendingTitleParts.length > 0) {
      // Continuation line of a wrapped title or stacked track cell
      if (
        !/^(NONE|INONE|4th\s+year)/i.test(line) &&
        extractCodesFromText(line).length === 0
      ) {
        pendingTitleParts.push(line);
      }
    }
  }

  if (subjects.length === 0) {
    warnings.push(
      "No curriculum subjects could be automatically detected. You can still add subjects manually below."
    );
  }

  return {
    detectedProgramCode,
    detectedLabel,
    subjects,
    electiveTablesFound: electivesByTrack.size,
    warnings,
  };
}

function deriveStackedTrackTitle(
  code: string,
  spec: string | null,
  fullTrackText: string
): string {
  const cleaned = cleanTitle(fullTrackText);

  // Specialization N pattern: e.g. "Specialization 1 WMAD Specialization 1 DBA Specialization 1 IS"
  const specMatch = cleaned.match(/Specialization\s+(\d+)/i);
  if (specMatch) {
    return `Specialization ${specMatch[1]}${spec ? ` ${spec}` : ""}`;
  }

  // Project Management in IT pattern
  if (/Project\s+Management\s+in\s+IT/i.test(cleaned)) {
    return `Project Management in IT${spec ? ` (${spec})` : ""}`;
  }

  // Capstone Project & Research 1 / 2 pattern
  const capMatch = cleaned.match(/Capstone\s+Project\s*&\s*Research\s*(\d+)/i);
  if (capMatch) {
    return `Capstone Project & Research ${capMatch[1]}${spec ? ` (${spec})` : ""}`;
  }

  return cleaned || code;
}

export function validateCurriculumDrafts(
  drafts: readonly ParsedCurriculumSubjectDraft[]
): CurriculumValidationResult {
  const issuesByTempId: Record<string, { errors: string[]; warnings: string[] }> =
    {};
  let errorCount = 0;
  let warningCount = 0;

  const codeCounts = new Map<string, number>();
  for (const draft of drafts) {
    const key = normalizeCourseCodeKey(draft.courseCode);
    if (key) {
      codeCounts.set(key, (codeCounts.get(key) ?? 0) + 1);
    }
  }

  for (const draft of drafts) {
    const errors: string[] = [];
    const warnings: string[] = [];

    const code = draft.courseCode.trim();
    const title = draft.courseName.trim();
    const key = normalizeCourseCodeKey(code);

    if (!code) {
      errors.push("Course code is required.");
    } else if ((codeCounts.get(key) ?? 0) > 1) {
      errors.push(`Duplicate course code "${code}".`);
    }

    if (!title) {
      errors.push("Descriptive title is required.");
    }

    if (!Number.isFinite(draft.units) || draft.units <= 0 || draft.units > 30) {
      errors.push("Units must be between 0.5 and 30.");
    }

    if (draft.yearLevel < 1 || draft.yearLevel > 6) {
      errors.push("Year level must be between 1 and 6.");
    }

    if (/^Specialization\s+\d+/i.test(title)) {
      warnings.push(
        "Generic specialization placeholder — replace with elective title if known."
      );
    }

    if (errors.length > 0 || warnings.length > 0) {
      issuesByTempId[draft.tempId] = { errors, warnings };
      errorCount += errors.length;
      warningCount += warnings.length;
    }
  }

  return { issuesByTempId, errorCount, warningCount };
}
