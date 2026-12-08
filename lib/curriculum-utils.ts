import {
  getProgramEntryByCode,
  normalizeSpecializationAlias,
} from "./academic-catalog.ts";
import { inferCourseCategory } from "./schedule-utils.ts";
import type {
  CurriculumSubject,
  GradeSemesterType,
  ProgramCurriculumWithSubjects,
  ScheduleCategory,
  ScheduleEntry,
  Section,
} from "./types.ts";

/**
 * Normalize a course code for display/storage:
 * collapses whitespace, trims, and uppercases (e.g. "it  311" -> "IT 311").
 */
export function normalizeCourseCode(code: string): string {
  return code.trim().replace(/\s+/g, " ").toUpperCase();
}

/**
 * Normalize a course code for fuzzy lookup against curriculum subjects:
 * strips trailing asterisks/punctuation and removes spaces so "IT 311*",
 * "IT 311", and "IT311" all map to "IT311".
 */
export function normalizeCourseCodeKey(code: string): string {
  return code
    .trim()
    .replace(/[*†‡]+$/g, "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
}

const BSIT_SPECIALIZATION_NUMBERS: Record<string, number> = {
  IT304: 1,
  IT305: 2,
  IT306: 3,
  IT307: 4,
  IT308: 5,
  IT401: 6,
  IT402: 7,
};

/**
 * Determine the Specialization / Elective number (1..7) for a subject,
 * either from its descriptive title ("Specialization 6: ...") or from
 * canonical BSIT specialization course codes (IT 304W/D/I -> 1 .. IT 402W/D/I -> 7).
 */
export function getSpecializationNumber(
  courseCode: string,
  courseName?: string | null
): number | null {
  if (courseName) {
    const match = courseName.match(/\b(?:Specialization|Elective)\s+(\d+)\b/i);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }

  const key = normalizeCourseCodeKey(courseCode);
  const codeMatch = key.match(/^(IT\d{3})[WDI]$/);
  if (codeMatch && codeMatch[1] in BSIT_SPECIALIZATION_NUMBERS) {
    return BSIT_SPECIALIZATION_NUMBERS[codeMatch[1]];
  }

  return null;
}

export function inferCurriculumSubjectCategory(
  courseCode: string,
  courseName?: string | null,
  labUnits = 0
): ScheduleCategory {
  const codeUpper = courseCode.trim().toUpperCase();
  const titleUpper = (courseName ?? "").trim().toUpperCase();

  if (
    codeUpper.startsWith("INTERN") ||
    titleUpper.includes("INTERNSHIP") ||
    titleUpper.includes("ON-THE-JOB TRAINING") ||
    titleUpper.includes("PRACTICUM")
  ) {
    return "internship";
  }

  if (
    codeUpper.startsWith("NSTP") ||
    codeUpper.startsWith("PATHFIT") ||
    codeUpper.startsWith("PE ") ||
    codeUpper.startsWith("SSP") ||
    codeUpper.startsWith("MST") ||
    codeUpper.startsWith("TCW") ||
    codeUpper.startsWith("MMW") ||
    codeUpper.startsWith("RPH") ||
    codeUpper.startsWith("PCM") ||
    codeUpper.startsWith("ARP") ||
    codeUpper.startsWith("UTS") ||
    codeUpper.startsWith("PAL") ||
    codeUpper.startsWith("STS") ||
    codeUpper.startsWith("RLW") ||
    codeUpper.startsWith("ETH") ||
    codeUpper.startsWith("AAP") ||
    codeUpper.startsWith("FL")
  ) {
    return "minor";
  }

  if (labUnits > 0) {
    return "major";
  }

  return inferCourseCategory(courseCode);
}

export function buildCurriculaByProgramMap(
  curricula: readonly ProgramCurriculumWithSubjects[]
): Map<string, ProgramCurriculumWithSubjects> {
  const map = new Map<string, ProgramCurriculumWithSubjects>();
  for (const curriculum of curricula) {
    const canonical =
      getProgramEntryByCode(curriculum.program_code)?.program.code ??
      curriculum.program_code.trim();
    map.set(canonical.toUpperCase(), curriculum);
  }
  return map;
}

export function getCurriculumForProgram(
  curricula: readonly ProgramCurriculumWithSubjects[],
  programCode: string | null | undefined
): ProgramCurriculumWithSubjects | null {
  if (!programCode) return null;
  const key = programCode.trim().toUpperCase();
  return (
    curricula.find((c) => c.program_code.trim().toUpperCase() === key) ?? null
  );
}

export function findCurriculumSubjectByCode(
  curriculum: ProgramCurriculumWithSubjects | null | undefined,
  courseCode: string | null | undefined
): CurriculumSubject | null {
  if (!curriculum || !courseCode) return null;
  const targetKey = normalizeCourseCodeKey(courseCode);
  if (!targetKey) return null;

  return (
    curriculum.subjects.find(
      (s) => normalizeCourseCodeKey(s.course_code) === targetKey
    ) ?? null
  );
}

/**
 * Resolve the display subject name for a schedule entry:
 * 1. Explicit `entry.course_name` stored on the entry wins.
 * 2. Otherwise look up by normalized `course_code` in the section's program curriculum.
 * 3. Returns null if no match is found.
 */
export function resolveScheduleEntryCourseName(
  entry: Pick<ScheduleEntry, "course_code" | "course_name">,
  section: Pick<Section, "program_code"> | null | undefined,
  curriculaByProgram: Map<string, ProgramCurriculumWithSubjects>
): string | null {
  const explicit = entry.course_name?.trim();
  if (explicit) return explicit;

  const programCode = section?.program_code?.trim().toUpperCase();
  if (!programCode) return null;

  const curriculum = curriculaByProgram.get(programCode);
  if (!curriculum) return null;

  const matched = findCurriculumSubjectByCode(curriculum, entry.course_code);
  return matched?.course_name ?? null;
}

const SEMESTER_ORDER: Record<GradeSemesterType, number> = {
  "1st": 1,
  "2nd": 2,
  midyear: 3,
};

export function formatCurriculumTermLabel(
  yearLevel: number,
  semesterType: GradeSemesterType
): string {
  const ord =
    yearLevel === 1
      ? "1st Year"
      : yearLevel === 2
        ? "2nd Year"
        : yearLevel === 3
          ? "3rd Year"
          : `${yearLevel}th Year`;
  const sem =
    semesterType === "1st"
      ? "1st Semester"
      : semesterType === "2nd"
        ? "2nd Semester"
        : "Midyear";
  return `${ord} — ${sem}`;
}

export interface CurriculumSubjectGroup {
  key: string;
  label: string;
  yearLevel: number;
  semesterType: GradeSemesterType;
  subjects: CurriculumSubject[];
}

export function sortCurriculumSubjects(
  subjects: readonly CurriculumSubject[],
  preferredSpecialization?: string | null
): CurriculumSubject[] {
  const prefSpec = normalizeSpecializationAlias(preferredSpecialization);

  return [...subjects].sort((a, b) => {
    if (a.year_level !== b.year_level) return a.year_level - b.year_level;
    const semDiff =
      SEMESTER_ORDER[a.semester_type] - SEMESTER_ORDER[b.semester_type];
    if (semDiff !== 0) return semDiff;

    if (prefSpec) {
      const aSpec = normalizeSpecializationAlias(a.specialization);
      const bSpec = normalizeSpecializationAlias(b.specialization);
      const aMatch = aSpec === prefSpec ? 0 : aSpec === null ? 1 : 2;
      const bMatch = bSpec === prefSpec ? 0 : bSpec === null ? 1 : 2;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }

    if (a.display_order !== b.display_order) {
      return a.display_order - b.display_order;
    }
    return a.course_code.localeCompare(b.course_code);
  });
}

export function filterAndGroupCurriculumSubjects(
  subjects: readonly CurriculumSubject[],
  options?: {
    query?: string;
    specialization?: string | null;
    prioritizeYearLevel?: number | null;
    prioritizeSemesterType?: GradeSemesterType | null;
  }
): CurriculumSubjectGroup[] {
  const q = (options?.query ?? "").trim().toLowerCase();
  const prefSpec = normalizeSpecializationAlias(options?.specialization);

  const filtered = q
    ? subjects.filter((s) => {
        const hay =
          `${s.course_code} ${s.course_name} ${s.specialization ?? ""}`.toLowerCase();
        return hay.includes(q);
      })
    : subjects;

  const sorted = sortCurriculumSubjects(filtered, prefSpec);

  const groupMap = new Map<string, CurriculumSubjectGroup>();
  for (const subject of sorted) {
    const key = `${subject.year_level}-${subject.semester_type}`;
    let group = groupMap.get(key);
    if (!group) {
      group = {
        key,
        label: formatCurriculumTermLabel(
          subject.year_level,
          subject.semester_type
        ),
        yearLevel: subject.year_level,
        semesterType: subject.semester_type,
        subjects: [],
      };
      groupMap.set(key, group);
    }
    group.subjects.push(subject);
  }

  const groups = Array.from(groupMap.values());

  // Optionally bubble matching year/semester group to the top
  const targetYear = options?.prioritizeYearLevel;
  const targetSem = options?.prioritizeSemesterType;
  if (targetYear) {
    groups.sort((a, b) => {
      const aExact =
        a.yearLevel === targetYear &&
        (!targetSem || a.semesterType === targetSem)
          ? 0
          : a.yearLevel === targetYear
            ? 1
            : 2;
      const bExact =
        b.yearLevel === targetYear &&
        (!targetSem || b.semesterType === targetSem)
          ? 0
          : b.yearLevel === targetYear
            ? 1
            : 2;
      if (aExact !== bExact) return aExact - bExact;
      if (a.yearLevel !== b.yearLevel) return a.yearLevel - b.yearLevel;
      return SEMESTER_ORDER[a.semesterType] - SEMESTER_ORDER[b.semesterType];
    });
  }

  return groups;
}
