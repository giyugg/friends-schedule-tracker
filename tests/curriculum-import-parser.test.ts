import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCurriculumFromText,
  validateCurriculumDrafts,
} from "../lib/curriculum-import-parser.ts";

const SAMPLE_BULSU_BSIT_TEXT = `
Republic of the Philippines
Bulacan State University
City of Malolos, Bulacan
College of Information and Communications Technology
BACHELOR OF SCIENCE IN INFORMATION TECHNOLOGY
(Based on CMO No. 25 s.2015)
Implemented 2023-2024

FIRST YEAR
First Semester
COURSE CODE DESCRIPTIVE TITLE LAB UNITS No. of Lab Hours LEC UNITS No. of Lec. Hours PREREQ. CO-REQ.
CC 102 Introduction to Computing 1 3 2 2 NONE NONE
CC 103 Computer Programming 1 1 3 2 2 NONE NONE
PATHFit 1 Physical Education I 0 0 2 2 NONE NONE
NSTP 10 ROTC/LTS/CWTS 0 0 (3) 3 NONE NONE
TOTAL: 2 6 21 24 Total Hours Major Subjects: 10

FIRST YEAR
Second Semester
IT 104 Discrete Mathematics 0 0 3 3 MMW101 NONE
NSTP 11 ROTC/LTS/CWTS 0 0 (3) 3 NSTP 10 NONE
TOTAL 3 9 17 20 Total Hours Major Subjects: 18

THIRD YEAR (Red: WMAD | Pink: DBA | Blue: IS)
First Semester
CC 107 Application Development
and Emerging Technologies 1 3 2 2 IT 206/IT 208 NONE
IT 304W
IT 304D
IT 304I
Specialization 1 WMAD
Specialization 1 DBA
Specialization 1 IS 1 3 2 2 IT 207 / IT 107 NONE
SSP 101d The Entrepreneurial Mind 0 0 3 3 NONE NONE

THIRD YEAR
Second Semester
IT 311 Social and Professional Issues 0 0 3 3 IT 206/ IT 208 NONE

FOURTH YEAR
Second Semester
IT 405 Internship (500 hours) 0 0 6.0 6 4th year Standing NONE

Data and Business Analytics Specialization Courses
Elective 1 Fundamentals of Business Analytics
Elective 2 Fundamentals of Enterprise Data Management

Infrastructure Services Specialization Courses
Elective 1 Fundamentals of Cybersecurity

Web and Mobile Applications Development Specialization Courses
Elective 1 UI/UX Design
`;

test("parseCurriculumFromText parses BulSU BSIT curriculum with NSTP, wrapped titles, and specialization electives", () => {
  const result = parseCurriculumFromText(SAMPLE_BULSU_BSIT_TEXT);

  assert.equal(result.detectedProgramCode, "BSIT");
  assert.equal(result.detectedLabel, "Implemented 2023-2024");
  assert.equal(result.electiveTablesFound, 3);

  const byCode = new Map(result.subjects.map((s) => [s.courseCode, s]));

  // Standard 1st year 1st sem major
  const cc102 = byCode.get("CC 102");
  assert.ok(cc102);
  assert.equal(cc102.courseName, "Introduction to Computing");
  assert.equal(cc102.yearLevel, 1);
  assert.equal(cc102.semesterType, "1st");
  assert.equal(cc102.units, 3);
  assert.equal(cc102.isAcademic, true);
  assert.equal(cc102.defaultCategory, "major");

  // Non-academic parenthesized NSTP units
  const nstp10 = byCode.get("NSTP 10");
  assert.ok(nstp10);
  assert.equal(nstp10.units, 3);
  assert.equal(nstp10.isAcademic, false);
  assert.equal(nstp10.defaultCategory, "minor");

  // Multi-line wrapped title
  const cc107 = byCode.get("CC 107");
  assert.ok(cc107);
  assert.equal(cc107.yearLevel, 3);
  assert.equal(cc107.semesterType, "1st");
  assert.match(cc107.courseName, /Application Development/i);

  // Stacked specialization rows enriched from trailing elective tables!
  const it304w = byCode.get("IT 304W");
  const it304d = byCode.get("IT 304D");
  const it304i = byCode.get("IT 304I");
  assert.ok(it304w && it304d && it304i);
  assert.equal(it304w.courseName, "Specialization 1: UI/UX Design");
  assert.equal(it304w.specialization, "WMAD");
  assert.equal(
    it304d.courseName,
    "Specialization 1: Fundamentals of Business Analytics"
  );
  assert.equal(it304d.specialization, "DBA");
  assert.equal(
    it304i.courseName,
    "Specialization 1: Fundamentals of Cybersecurity"
  );
  assert.equal(it304i.specialization, "IS");

  // IT 311 in 3rd Year 2nd Sem
  const it311 = byCode.get("IT 311");
  assert.ok(it311);
  assert.equal(it311.courseName, "Social and Professional Issues");
  assert.equal(it311.yearLevel, 3);
  assert.equal(it311.semesterType, "2nd");

  // 4th Year 2nd Sem 6-unit internship
  const it405 = byCode.get("IT 405");
  assert.ok(it405);
  assert.equal(it405.units, 6);
  assert.equal(it405.yearLevel, 4);
  assert.equal(it405.semesterType, "2nd");
  assert.equal(it405.defaultCategory, "internship");
});

test("validateCurriculumDrafts flags duplicate course codes and missing titles", () => {
  const validation = validateCurriculumDrafts([
    {
      tempId: "1",
      courseCode: "IT 311",
      courseName: "Social and Professional Issues",
      yearLevel: 3,
      semesterType: "2nd",
      units: 3,
      isAcademic: true,
      specialization: null,
      defaultCategory: "major",
    },
    {
      tempId: "2",
      courseCode: "IT311",
      courseName: "",
      yearLevel: 3,
      semesterType: "2nd",
      units: 3,
      isAcademic: true,
      specialization: null,
      defaultCategory: "major",
    },
  ]);

  assert.ok(validation.errorCount >= 3);
  assert.ok(validation.issuesByTempId["1"]?.errors.length === 1);
  assert.ok(validation.issuesByTempId["2"]?.errors.length === 2);
});
