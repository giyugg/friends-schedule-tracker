import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSpecializationAlias } from "../lib/academic-catalog.ts";
import {
  buildCurriculaByProgramMap,
  filterAndGroupCurriculumSubjects,
  inferCurriculumSubjectCategory,
  normalizeCourseCodeKey,
  resolveScheduleEntryCourseName,
} from "../lib/curriculum-utils.ts";
import type {
  CurriculumSubject,
  ProgramCurriculumWithSubjects,
} from "../lib/types.ts";

function makeSubject(
  overrides: Partial<CurriculumSubject> &
    Pick<CurriculumSubject, "course_code" | "course_name">
): CurriculumSubject {
  return {
    id: overrides.id ?? overrides.course_code,
    curriculum_id: "curr-bsit",
    year_level: 1,
    semester_type: "1st",
    units: 3,
    is_academic: true,
    specialization: null,
    default_category: "major",
    display_order: 0,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

const sampleCurriculum: ProgramCurriculumWithSubjects = {
  id: "curr-bsit",
  program_code: "BSIT",
  label: "Implemented 2023-2024",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  subjects: [
    makeSubject({
      course_code: "CC 102",
      course_name: "Introduction to Computing",
      year_level: 1,
      semester_type: "1st",
    }),
    makeSubject({
      course_code: "IT 311",
      course_name: "Social and Professional Issues",
      year_level: 3,
      semester_type: "2nd",
    }),
    makeSubject({
      course_code: "IT 304W",
      course_name: "UI/UX Design",
      year_level: 3,
      semester_type: "1st",
      specialization: "WMAD",
    }),
    makeSubject({
      course_code: "IT 304D",
      course_name: "Fundamentals of Business Analytics",
      year_level: 3,
      semester_type: "1st",
      specialization: "DBA",
    }),
  ],
};

test("normalizeCourseCodeKey strips trailing asterisks and spaces", () => {
  assert.equal(normalizeCourseCodeKey("IT 311"), "IT311");
  assert.equal(normalizeCourseCodeKey("IT 311*"), "IT311");
  assert.equal(normalizeCourseCodeKey("  it311  "), "IT311");
});

test("resolveScheduleEntryCourseName resolves legacy null entries from curriculum", () => {
  const map = buildCurriculaByProgramMap([sampleCurriculum]);

  // Legacy entry without stored course_name resolves via BSIT curriculum
  assert.equal(
    resolveScheduleEntryCourseName(
      { course_code: "IT 311", course_name: null },
      { program_code: "BSIT" },
      map
    ),
    "Social and Professional Issues"
  );

  // Asterisk variant also resolves cleanly
  assert.equal(
    resolveScheduleEntryCourseName(
      { course_code: "IT 311*", course_name: null },
      { program_code: "BSIT" },
      map
    ),
    "Social and Professional Issues"
  );

  // Explicit course_name takes precedence over curriculum
  assert.equal(
    resolveScheduleEntryCourseName(
      { course_code: "IT 311", course_name: "Custom Override Name" },
      { program_code: "BSIT" },
      map
    ),
    "Custom Override Name"
  );

  // Program without curriculum returns null
  assert.equal(
    resolveScheduleEntryCourseName(
      { course_code: "IT 311", course_name: null },
      { program_code: "BSIS" },
      map
    ),
    null
  );
});

test("normalizeSpecializationAlias maps legacy WMD/BA codes to WMAD/DBA", () => {
  assert.equal(normalizeSpecializationAlias("wmd"), "WMAD");
  assert.equal(normalizeSpecializationAlias("BA"), "DBA");
  assert.equal(normalizeSpecializationAlias("IS"), "IS");
  assert.equal(normalizeSpecializationAlias(null), null);
});

test("filterAndGroupCurriculumSubjects prioritizes matching specialization and year/sem", () => {
  const groups = filterAndGroupCurriculumSubjects(sampleCurriculum.subjects, {
    specialization: "WMD",
    prioritizeYearLevel: 3,
    prioritizeSemesterType: "1st",
  });

  assert.equal(groups[0]?.key, "3-1st");
  assert.equal(groups[0]?.subjects[0]?.course_code, "IT 304W");
});

test("inferCurriculumSubjectCategory distinguishes internship, minor, and major", () => {
  assert.equal(
    inferCurriculumSubjectCategory("IT 405", "Internship (500 hours)", 0),
    "internship"
  );
  assert.equal(
    inferCurriculumSubjectCategory("NSTP 10", "ROTC/LTS/CWTS", 0),
    "minor"
  );
  assert.equal(
    inferCurriculumSubjectCategory("CC 102", "Introduction to Computing", 1),
    "major"
  );
});
