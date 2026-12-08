import { VALID_GRADE_VALUES } from "./grades-utils.ts";
import type {
  PositionedTextItem,
  ScheduleImportEngine,
} from "./schedule-import-parser.ts";
import type {
  GradeSemesterType,
  GradeTermWithEntries,
  GradeValue,
} from "./types.ts";

export interface ParsedGradeDraft {
  tempId: string;
  courseCode: string;
  courseName: string;
  units: string;
  gradeValue: GradeValue;
  isAcademic: boolean;
  warnings: string[];
}

export interface ParsedGradesPage {
  pageNumber: number;
  engine: ScheduleImportEngine;
  ocrConfidence?: number;
  previewDataUrl?: string;
  detectedAcademicYear: string | null;
  detectedSemesterType: GradeSemesterType | null;
  detectedYearLevel: number | null;
  reportedSubjects: number | null;
  reportedUnits: number | null;
  reportedGwa: number | null;
  entries: ParsedGradeDraft[];
  warnings: string[];
  rawText: string;
}

export interface GradeDraftValidationIssue {
  tempId: string;
  severity: "error" | "warning";
  message: string;
}

export interface GradeDraftValidationResult {
  issuesByTempId: Record<string, GradeDraftValidationIssue[]>;
  errorCount: number;
  warningCount: number;
}

interface TextLine {
  y: number;
  height: number;
  text: string;
  items: PositionedTextItem[];
}

const FOOTER_START_REGEX =
  /^(?:subjects\s*:|system-generated\s+copy|verify\s+this\s+copy)/i;

const NON_ACADEMIC_REGEX =
  /\b(nstp|cwts|rotc|lts)\b|national\s+service\s+training/i;

function cleanWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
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

export function normalizeGradeValue(raw: string): GradeValue | null {
  const cleaned = cleanWhitespace(raw).toUpperCase().replace(/,/g, ".");
  if (!cleaned) return null;

  if (VALID_GRADE_VALUES.has(cleaned as GradeValue)) {
    return cleaned as GradeValue;
  }

  // Handle shorthand numeric grades like "1", "1.0", "1.5", "2.0"
  const numMatch = /^(\d)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (numMatch) {
    const formatted = Number(cleaned).toFixed(2);
    if (VALID_GRADE_VALUES.has(formatted as GradeValue)) {
      return formatted as GradeValue;
    }
  }

  // Handle word-based special marks
  if (/^INC/.test(cleaned)) return "INC";
  if (/^DRP|^DROP/.test(cleaned)) return "DRP";
  if (/^FDA/.test(cleaned)) return "FDA";
  if (/^OG|^ON\s*GOING/.test(cleaned)) return "OG";
  if (/^UD|^UNOFF/.test(cleaned)) return "UD";

  return null;
}

export function inferIsAcademic(courseCode: string, courseName: string): boolean {
  return !(
    NON_ACADEMIC_REGEX.test(courseCode) || NON_ACADEMIC_REGEX.test(courseName)
  );
}

interface GradeTableHeader {
  lineIndex: number;
  headerBottomY: number;
  codeMaxX: number;
  titleMaxX: number;
  unitsMaxX: number;
  finalMaxX: number;
  reExamMaxX: number;
  hasReExam: boolean;
}

function detectTableHeader(lines: readonly TextLine[]): GradeTableHeader | null {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const upper = line.text.toUpperCase();
    if (!upper.includes("CODE") || !upper.includes("UNITS")) continue;
    if (!upper.includes("FINAL") && !upper.includes("GRADE")) continue;

    const findToken = (pattern: RegExp) =>
      line.items.find((item) => pattern.test(item.text.toUpperCase()));

    const codeItem = findToken(/^CODE$/);
    const titleItem = findToken(/^(DESCRIPTIVE|TITLE|SUBJECT|COURSE)$/);
    const unitsItem = findToken(/^UNITS?$/);
    const finalItem = findToken(/^(FINAL|GRADE)$/);
    const reExamItem = findToken(/^RE[-–]?EXAM$/);
    const remarksItem = findToken(/^REMARKS?$/);
    const facultyItem = findToken(/^FACULTY|INSTRUCTOR$/);

    if (!codeItem || !unitsItem || !finalItem) continue;

    const unitsCenter = unitsItem.x + unitsItem.width / 2;
    const finalCenter = finalItem.x + finalItem.width / 2;

    const codeMaxX = titleItem
      ? titleItem.x - 4
      : codeItem.x + Math.max(codeItem.width, 55);

    const titleMaxX = unitsItem.x - 8;
    const unitsMaxX = (unitsCenter + finalCenter) / 2;

    let finalMaxX: number;
    let reExamMaxX: number;

    if (reExamItem) {
      const reExamCenter = reExamItem.x + reExamItem.width / 2;
      finalMaxX = (finalCenter + reExamCenter) / 2;
      reExamMaxX = remarksItem
        ? remarksItem.x - 6
        : facultyItem
          ? facultyItem.x - 6
          : reExamItem.x + reExamItem.width + 30;
    } else {
      finalMaxX = remarksItem
        ? remarksItem.x - 6
        : facultyItem
          ? facultyItem.x - 6
          : finalItem.x + finalItem.width + 35;
      reExamMaxX = finalMaxX;
    }

    return {
      lineIndex: i,
      headerBottomY: line.y + line.height,
      codeMaxX,
      titleMaxX,
      unitsMaxX,
      finalMaxX,
      reExamMaxX,
      hasReExam: Boolean(reExamItem),
    };
  }

  return null;
}

function extractHeaderMetadata(headerLines: readonly TextLine[]): {
  detectedAcademicYear: string | null;
  detectedSemesterType: GradeSemesterType | null;
  detectedYearLevel: number | null;
} {
  let detectedAcademicYear: string | null = null;
  let detectedSemesterType: GradeSemesterType | null = null;
  let detectedYearLevel: number | null = null;

  for (const line of headerLines) {
    const text = line.text;

    if (!detectedYearLevel) {
      const ylMatch = /Year\s+Level\s*:\s*([1-6])(?:st|nd|rd|th)?/i.exec(text);
      if (ylMatch?.[1]) {
        detectedYearLevel = Number(ylMatch[1]);
      }
    }

    if (!detectedAcademicYear || !detectedSemesterType) {
      const semMatch =
        /(1st|2nd|midyear|summer)\s*(?:semester|sem\.?)?\s*(?:AY|A\.Y\.|SY)?\s*(\d{4})\s*[-–]\s*(\d{4})/i.exec(
          text
        );
      if (semMatch) {
        const rawSem = semMatch[1].toLowerCase();
        detectedSemesterType =
          rawSem === "1st" ? "1st" : rawSem === "2nd" ? "2nd" : "midyear";
        detectedAcademicYear = `${semMatch[2]}-${semMatch[3]}`;
      }
    }
  }

  return {
    detectedAcademicYear,
    detectedSemesterType,
    detectedYearLevel,
  };
}

function extractFooterSummary(footerLines: readonly TextLine[]): {
  reportedSubjects: number | null;
  reportedUnits: number | null;
  reportedGwa: number | null;
} {
  let reportedSubjects: number | null = null;
  let reportedUnits: number | null = null;
  let reportedGwa: number | null = null;

  for (const line of footerLines) {
    const text = line.text;
    if (reportedSubjects === null) {
      const m = /\bSubjects\s*:\s*(\d+)/i.exec(text);
      if (m?.[1]) reportedSubjects = Number(m[1]);
    }
    if (reportedUnits === null) {
      const m = /\bUnits\s*:\s*(\d+(?:\.\d+)?)/i.exec(text);
      if (m?.[1]) reportedUnits = Number(m[1]);
    }
    if (reportedGwa === null) {
      const m = /\bGWA\s*:\s*(\d+\.\d+)/i.exec(text);
      if (m?.[1]) reportedGwa = Number(m[1]);
    }
  }

  return {
    reportedSubjects,
    reportedUnits,
    reportedGwa,
  };
}

export function parseGradesFromPositionedItems(
  items: readonly PositionedTextItem[],
  options: {
    pageNumber: number;
    engine: ScheduleImportEngine;
    ocrConfidence?: number;
    previewDataUrl?: string;
  }
): ParsedGradesPage {
  const warnings: string[] = [];
  const allLines = groupIntoLines(items);
  const rawText = allLines.map((l) => l.text).join("\n");

  const header = detectTableHeader(allLines);
  if (!header) {
    const meta = extractHeaderMetadata(allLines.slice(0, 12));
    const summary = extractFooterSummary(allLines);
    warnings.push(
      "Could not detect the Report of Grades table headers (CODE, DESCRIPTIVE TITLE, UNITS, FINAL). Check the file or add rows manually."
    );
    return {
      pageNumber: options.pageNumber,
      engine: options.engine,
      ocrConfidence: options.ocrConfidence,
      previewDataUrl: options.previewDataUrl,
      ...meta,
      ...summary,
      entries: [],
      warnings,
      rawText,
    };
  }

  const headerLines = allLines.slice(0, header.lineIndex);
  const meta = extractHeaderMetadata(headerLines);

  const afterHeaderLines = allLines.slice(header.lineIndex + 1);
  const footerStartIdx = afterHeaderLines.findIndex((line) =>
    FOOTER_START_REGEX.test(line.text)
  );

  const bodyLines =
    footerStartIdx >= 0
      ? afterHeaderLines.slice(0, footerStartIdx)
      : afterHeaderLines;
  const footerLines =
    footerStartIdx >= 0 ? afterHeaderLines.slice(footerStartIdx) : [];

  const summary = extractFooterSummary(footerLines);

  const entries: ParsedGradeDraft[] = [];
  let rowCounter = 0;

  for (const line of bodyLines) {
    const codeTokens: string[] = [];
    const titleTokens: string[] = [];
    const unitsTokens: string[] = [];
    const finalTokens: string[] = [];
    const reExamTokens: string[] = [];

    for (const item of line.items) {
      const cx = item.x + item.width / 2;
      if (cx < header.codeMaxX) {
        codeTokens.push(item.text);
      } else if (cx < header.titleMaxX) {
        titleTokens.push(item.text);
      } else if (cx < header.unitsMaxX) {
        unitsTokens.push(item.text);
      } else if (cx < header.finalMaxX) {
        finalTokens.push(item.text);
      } else if (header.hasReExam && cx < header.reExamMaxX) {
        reExamTokens.push(item.text);
      }
    }

    const courseCode = cleanWhitespace(codeTokens.join(" "));
    const courseName = cleanWhitespace(titleTokens.join(" "));
    const rawUnits = cleanWhitespace(unitsTokens.join(" "));
    const rawFinal = cleanWhitespace(finalTokens.join(" "));
    const rawReExam = cleanWhitespace(reExamTokens.join(" "));

    // Continuation of a wrapped descriptive title on the previous row
    if (!courseCode && !rawUnits && !rawFinal && courseName && entries.length > 0) {
      const prev = entries[entries.length - 1];
      prev.courseName = cleanWhitespace(`${prev.courseName} ${courseName}`);
      prev.isAcademic = inferIsAcademic(prev.courseCode, prev.courseName);
      continue;
    }

    if (!courseCode && !rawFinal && !rawUnits) {
      continue;
    }

    const rowWarnings: string[] = [];

    // Parse units
    const unitsMatch = /\d+(?:\.\d+)?/.exec(rawUnits);
    const units = unitsMatch ? unitsMatch[0] : "3";
    if (!unitsMatch) {
      rowWarnings.push("Units not detected — defaulted to 3.");
    }

    // Parse FINAL & RE-EXAM grades (prefer RE-EXAM when valid)
    const parsedFinal = normalizeGradeValue(rawFinal);
    const parsedReExam = normalizeGradeValue(rawReExam);

    let gradeValue: GradeValue = "1.00";
    if (parsedReExam) {
      gradeValue = parsedReExam;
      rowWarnings.push(
        `Used RE-EXAM grade (${parsedReExam}) instead of FINAL (${parsedFinal ?? (rawFinal || "blank")}).`
      );
    } else if (parsedFinal) {
      gradeValue = parsedFinal;
    } else {
      rowWarnings.push(
        `Could not read grade "${rawFinal || "blank"}" — defaulted to 1.00. Please verify.`
      );
    }

    if (!courseCode) {
      rowWarnings.push("Course code was not detected — please enter it.");
    }

    rowCounter += 1;
    entries.push({
      tempId: `gp${options.pageNumber}-r${rowCounter}`,
      courseCode,
      courseName,
      units,
      gradeValue,
      isAcademic: inferIsAcademic(courseCode, courseName),
      warnings: rowWarnings,
    });
  }

  if (entries.length === 0) {
    warnings.push(
      "No subject rows were detected on this page. You can add rows manually below."
    );
  }

  if (
    options.engine === "ocr" &&
    typeof options.ocrConfidence === "number" &&
    options.ocrConfidence < 75
  ) {
    warnings.push(
      `OCR confidence was ${Math.round(options.ocrConfidence)}%. Double-check every course code, unit count, and grade.`
    );
  }

  return {
    pageNumber: options.pageNumber,
    engine: options.engine,
    ocrConfidence: options.ocrConfidence,
    previewDataUrl: options.previewDataUrl,
    ...meta,
    ...summary,
    entries,
    warnings,
    rawText,
  };
}

export function findMatchingGradeTerm(
  terms: readonly GradeTermWithEntries[],
  academicYear: string,
  semesterType: GradeSemesterType
): GradeTermWithEntries | null {
  const normalizedAy = academicYear.trim();
  return (
    terms.find(
      (t) =>
        t.academic_year.trim() === normalizedAy &&
        t.semester_type === semesterType
    ) ?? null
  );
}

export function validateGradeDrafts(
  drafts: readonly ParsedGradeDraft[]
): GradeDraftValidationResult {
  const issuesByTempId: Record<string, GradeDraftValidationIssue[]> = {};

  const pushIssue = (issue: GradeDraftValidationIssue) => {
    if (!issuesByTempId[issue.tempId]) {
      issuesByTempId[issue.tempId] = [];
    }
    issuesByTempId[issue.tempId].push(issue);
  };

  const seenCodes = new Map<string, string>();

  for (const draft of drafts) {
    for (const w of draft.warnings) {
      pushIssue({ tempId: draft.tempId, severity: "warning", message: w });
    }

    const code = draft.courseCode.trim();
    if (!code) {
      pushIssue({
        tempId: draft.tempId,
        severity: "error",
        message: "Course code is required.",
      });
    } else {
      const key = code.toUpperCase();
      if (seenCodes.has(key)) {
        pushIssue({
          tempId: draft.tempId,
          severity: "warning",
          message: `Duplicate course code "${code}" in this semester.`,
        });
      } else {
        seenCodes.set(key, draft.tempId);
      }
    }

    const unitsNum = Number(draft.units);
    if (!Number.isFinite(unitsNum) || unitsNum <= 0 || unitsNum > 30) {
      pushIssue({
        tempId: draft.tempId,
        severity: "error",
        message: "Units must be between 0.5 and 30.",
      });
    }

    if (!VALID_GRADE_VALUES.has(draft.gradeValue)) {
      pushIssue({
        tempId: draft.tempId,
        severity: "error",
        message: "Invalid grade value.",
      });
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
