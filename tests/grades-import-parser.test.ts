import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  findMatchingGradeTerm,
  inferIsAcademic,
  normalizeGradeValue,
  parseGradesFromPositionedItems,
  validateGradeDrafts,
} from "../lib/grades-import-parser.ts";
import { computeEntriesStats, roundGwa2 } from "../lib/grades-utils.ts";
import type { PositionedTextItem } from "../lib/schedule-import-parser.ts";
import type { GradeEntry, GradeTermWithEntries } from "../lib/types.ts";

function makeGradeRow(
  y: number,
  cells: {
    code: string;
    title: string;
    units: string;
    final: string;
    reExam?: string;
    remarks?: string;
    faculty?: string;
  }
): PositionedTextItem[] {
  const row: PositionedTextItem[] = [
    { text: cells.code, x: 40, y, width: 45, height: 10 },
    { text: cells.title, x: 110, y, width: 140, height: 10 },
    { text: cells.units, x: 280, y, width: 12, height: 10 },
    { text: cells.final, x: 325, y, width: 24, height: 10 },
  ];
  if (cells.reExam) {
    row.push({ text: cells.reExam, x: 375, y, width: 24, height: 10 });
  }
  if (cells.remarks) {
    row.push({ text: cells.remarks, x: 430, y, width: 38, height: 10 });
  }
  if (cells.faculty) {
    row.push({ text: cells.faculty, x: 490, y, width: 95, height: 10 });
  }
  return row;
}

function buildBulsuReportOfGradesFixture(): PositionedTextItem[] {
  return [
    // Header
    { text: "REPORT OF GRADES", x: 210, y: 80, width: 160, height: 14 },
    { text: "Student No:", x: 40, y: 115, width: 55, height: 10 },
    { text: "2025009221", x: 100, y: 115, width: 65, height: 10 },
    { text: "Year Level:", x: 350, y: 145, width: 55, height: 10 },
    { text: "2nd Year", x: 410, y: 145, width: 45, height: 10 },
    { text: "1st Semester AY 2026-2027", x: 40, y: 170, width: 145, height: 11 },

    // Table headers
    { text: "CODE", x: 40, y: 192, width: 32, height: 10 },
    { text: "DESCRIPTIVE", x: 110, y: 192, width: 65, height: 10 },
    { text: "TITLE", x: 178, y: 192, width: 32, height: 10 },
    { text: "UNITS", x: 270, y: 192, width: 32, height: 10 },
    { text: "FINAL", x: 320, y: 192, width: 32, height: 10 },
    { text: "RE-EXAM", x: 365, y: 192, width: 45, height: 10 },
    { text: "REMARKS", x: 425, y: 192, width: 48, height: 10 },
    { text: "FACULTY", x: 490, y: 192, width: 45, height: 10 },

    // 8 subjects from sample PDF
    ...makeGradeRow(212, {
      code: "AAP 101",
      title: "Art Appreciation",
      units: "3",
      final: "1.25",
      remarks: "Passed",
      faculty: "Punzalan, Jovita",
    }),
    ...makeGradeRow(228, {
      code: "CC 105",
      title: "Data Structures and Algorithms",
      units: "3",
      final: "3.00",
      remarks: "Passed",
      faculty: "Reyes, Rosalyn P.",
    }),
    ...makeGradeRow(244, {
      code: "IS 202",
      title: "Professional Issues in Information Systems",
      units: "3",
      final: "1.00",
      remarks: "Passed",
      faculty: "Dela Cruz, Juan A.",
    }),
    ...makeGradeRow(260, {
      code: "IS 203",
      title: "IT Infrastructure and Network Technologies",
      units: "3",
      final: "1.25",
      remarks: "Passed",
      faculty: "Estrada, Erwin B.",
    }),
    ...makeGradeRow(276, {
      code: "IS 204",
      title: "Organization and Management Concepts",
      units: "3",
      final: "1.50",
      remarks: "Passed",
      faculty: "Victoriano, Jayson M.",
    }),
    ...makeGradeRow(292, {
      code: "PE 12",
      title: "PATHFit 3",
      units: "2",
      final: "1.25",
      remarks: "Passed",
      faculty: "De Guzman, Mark Anthony",
    }),
    ...makeGradeRow(308, {
      code: "SSP 101C",
      title: "Gender and Society",
      units: "3",
      final: "1.75",
      remarks: "Passed",
      faculty: "Arellano, Jorge",
    }),
    ...makeGradeRow(324, {
      code: "TCW 101",
      title: "The Contemporary World",
      units: "3",
      final: "2.00",
      remarks: "Passed",
      faculty: "Degaños, Aaron",
    }),

    // Footer summary
    { text: "Subjects: 8", x: 40, y: 348, width: 60, height: 10 },
    { text: "Units: 23", x: 110, y: 348, width: 50, height: 10 },
    { text: "Units passed: 23", x: 170, y: 348, width: 85, height: 10 },
    { text: "GWA:1.64", x: 520, y: 348, width: 55, height: 10 },
    {
      text: "System-generated copy for the student's reference.",
      x: 40,
      y: 374,
      width: 240,
      height: 10,
    },
  ];
}

describe("grades-import-parser", () => {
  it("parses all 8 subjects, term metadata, and exact GWA match from BulSU Report of Grades", () => {
    const result = parseGradesFromPositionedItems(
      buildBulsuReportOfGradesFixture(),
      { pageNumber: 1, engine: "pdf-text" }
    );

    assert.equal(result.detectedAcademicYear, "2026-2027");
    assert.equal(result.detectedSemesterType, "1st");
    assert.equal(result.detectedYearLevel, 2);
    assert.equal(result.reportedSubjects, 8);
    assert.equal(result.reportedUnits, 23);
    assert.equal(result.reportedGwa, 1.64);
    assert.equal(result.entries.length, 8);
    assert.equal(result.warnings.length, 0);

    // PE 12 should remain academic
    const pe = result.entries.find((e) => e.courseCode === "PE 12");
    assert.ok(pe);
    assert.equal(pe.courseName, "PATHFit 3");
    assert.equal(pe.units, "2");
    assert.equal(pe.gradeValue, "1.25");
    assert.equal(pe.isAcademic, true);

    // Cross-check computed GWA against PDF footer GWA (1.64)
    const synthetic: GradeEntry[] = result.entries.map((d, idx) => ({
      id: d.tempId,
      term_id: "t1",
      user_id: "u1",
      course_code: d.courseCode,
      course_name: d.courseName,
      units: Number(d.units),
      grade_value: d.gradeValue,
      is_academic: d.isAcademic,
      display_order: idx,
      created_at: "",
      updated_at: "",
    }));
    const stats = computeEntriesStats(synthetic);
    assert.equal(stats.academicUnits, 23);
    assert.ok(stats.rawGwa !== null);
    assert.equal(roundGwa2(stats.rawGwa), 1.64);
  });

  it("prefers RE-EXAM grade over FINAL with a review note and marks NSTP non-academic", () => {
    const items: PositionedTextItem[] = [
      { text: "2nd Semester AY 2025-2026", x: 40, y: 120, width: 150, height: 10 },
      { text: "CODE", x: 40, y: 150, width: 32, height: 10 },
      { text: "DESCRIPTIVE", x: 110, y: 150, width: 65, height: 10 },
      { text: "TITLE", x: 178, y: 150, width: 32, height: 10 },
      { text: "UNITS", x: 270, y: 150, width: 32, height: 10 },
      { text: "FINAL", x: 320, y: 150, width: 32, height: 10 },
      { text: "RE-EXAM", x: 365, y: 150, width: 45, height: 10 },
      { text: "REMARKS", x: 425, y: 150, width: 48, height: 10 },
      ...makeGradeRow(172, {
        code: "MATH 101",
        title: "College Algebra",
        units: "3",
        final: "4.00",
        reExam: "3.00",
        remarks: "Passed",
      }),
      ...makeGradeRow(190, {
        code: "NSTP 10",
        title: "Civic Welfare Training Service 1",
        units: "3",
        final: "1.25",
        remarks: "Passed",
      }),
    ];

    const result = parseGradesFromPositionedItems(items, {
      pageNumber: 1,
      engine: "pdf-text",
    });

    assert.equal(result.entries.length, 2);

    const math = result.entries[0];
    assert.equal(math.gradeValue, "3.00");
    assert.equal(math.isAcademic, true);
    assert.ok(math.warnings.some((w) => w.includes("RE-EXAM")));

    const nstp = result.entries[1];
    assert.equal(nstp.courseCode, "NSTP 10");
    assert.equal(nstp.isAcademic, false);
  });

  it("normalizes shorthand grades, infers academic flags, validates rows, and matches existing terms", () => {
    assert.equal(normalizeGradeValue("1"), "1.00");
    assert.equal(normalizeGradeValue("1.5"), "1.50");
    assert.equal(normalizeGradeValue("1,25"), "1.25");
    assert.equal(normalizeGradeValue("inc"), "INC");
    assert.equal(normalizeGradeValue("invalid"), null);

    assert.equal(inferIsAcademic("NSTP 11", "ROTC"), false);
    assert.equal(inferIsAcademic("PE 12", "PATHFit 3"), true);

    const validation = validateGradeDrafts([
      {
        tempId: "a",
        courseCode: "",
        courseName: "Missing Code",
        units: "0",
        gradeValue: "1.00",
        isAcademic: true,
        warnings: [],
      },
    ]);
    assert.equal(validation.errorCount, 2);

    const existingTerms: GradeTermWithEntries[] = [
      {
        id: "term-1",
        user_id: "u1",
        academic_year: "2026-2027",
        semester_type: "1st",
        year_level: 2,
        is_locked: true,
        locked_at: "2026-12-01T00:00:00Z",
        last_unlocked_at: null,
        created_at: "",
        updated_at: "",
        entries: [],
      },
    ];
    const matched = findMatchingGradeTerm(existingTerms, "2026-2027", "1st");
    assert.equal(matched?.id, "term-1");
    assert.equal(matched?.is_locked, true);
    assert.equal(
      findMatchingGradeTerm(existingTerms, "2026-2027", "2nd"),
      null
    );
  });
});
