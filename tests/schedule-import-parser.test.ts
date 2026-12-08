import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  matchSectionCode,
  parseScheduleFromPositionedItems,
  validateDraftEntries,
  type PositionedTextItem,
} from "../lib/schedule-import-parser.ts";

function makeCard(
  x: number,
  startY: number,
  lines: string[]
): PositionedTextItem[] {
  return lines.map((text, idx) => ({
    text,
    x,
    y: startY + idx * 12,
    width: Math.max(20, text.length * 4.5),
    height: 10,
  }));
}

function buildBulsuBsis2BG1Fixture(): PositionedTextItem[] {
  const items: PositionedTextItem[] = [
    // Header metadata
    { text: "SECTION SCHEDULE", x: 220, y: 60, width: 150, height: 14 },
    { text: "Section:", x: 40, y: 120, width: 45, height: 10 },
    { text: "BSIS 2B-G1", x: 90, y: 120, width: 65, height: 10 },
    { text: "College:", x: 210, y: 120, width: 45, height: 10 },
    {
      text: "College of Information and Communications Technology",
      x: 260,
      y: 120,
      width: 190,
      height: 10,
    },
    { text: "School Year:", x: 460, y: 120, width: 60, height: 10 },
    {
      text: "2nd Semester AY 2026-2027",
      x: 525,
      y: 120,
      width: 120,
      height: 10,
    },
    { text: "Weekly Load:", x: 460, y: 136, width: 65, height: 10 },
    { text: "8 classes, 31 hrs", x: 530, y: 136, width: 85, height: 10 },

    // Table headers
    { text: "TIME", x: 40, y: 170, width: 35, height: 10 },
    { text: "MONDAY", x: 115, y: 170, width: 50, height: 10 },
    { text: "TUESDAY", x: 205, y: 170, width: 50, height: 10 },
    { text: "WEDNESDAY", x: 290, y: 170, width: 65, height: 10 },
    { text: "THURSDAY", x: 385, y: 170, width: 55, height: 10 },
    { text: "FRIDAY", x: 480, y: 170, width: 45, height: 10 },
    { text: "SATURDAY", x: 565, y: 170, width: 55, height: 10 },

    // Left TIME column labels (must be ignored by day columns)
    { text: "7:00 AM", x: 40, y: 200, width: 40, height: 10 },
    { text: "8:00 AM", x: 40, y: 240, width: 40, height: 10 },
    { text: "9:00 AM", x: 40, y: 280, width: 40, height: 10 },
    { text: "5:00 PM", x: 40, y: 560, width: 40, height: 10 },

    // MONDAY (4 classes)
    ...makeCard(110, 280, [
      "ETH 101",
      "9:00 AM - 10:30 AM",
      "BSIS 2B-G1",
      "ONLINE CLASS",
    ]),
    ...makeCard(110, 350, [
      "SSP 101D",
      "10:30 AM - 12:00 PM",
      "BSIS 2B-G1",
      "ONLINE CLASS",
    ]),
    ...makeCard(110, 420, [
      "IS 206",
      "12:00 PM - 2:00 PM",
      "BSIS 2B-G1",
      "Flores, Mavel S.",
      "ONLINE CLASS",
    ]),
    ...makeCard(110, 580, [
      "IS 208",
      "5:00 PM - 7:00 PM",
      "BSIS 2B-G1",
      "Bernaldez, Orlando R.",
      "ONLINE CLASS",
    ]),

    // TUESDAY (3 classes)
    ...makeCard(200, 220, [
      "IS 207",
      "7:00 AM - 10:00 AM",
      "BSIS 2B-G1",
      "Pulumbarit, Jaime",
      "ONLINE CLASS",
    ]),
    ...makeCard(200, 340, [
      "CC 106",
      "10:00 AM - 12:00 PM",
      "BSIS 2B-G1",
      "Osana, Rosalie",
      "ONLINE CLASS",
    ]),
    ...makeCard(200, 580, [
      "ETH 101",
      "5:00 PM - 6:30 PM",
      "BSIS 2B-G1",
      "ONLINE CLASS",
    ]),

    // WEDNESDAY (2 classes)
    ...makeCard(290, 220, [
      "IS 208",
      "7:00 AM - 10:00 AM",
      "BSIS 2B-G1",
      "Bernaldez, Orlando R.",
      "Pimentel Hall - CON",
      "AnaPhysio Rm",
    ]),
    ...makeCard(290, 480, [
      "IS 209",
      "2:00 PM - 4:00 PM",
      "BSIS 2B-G1",
      "Pulumbarit, Jaime",
      "ONLINE CLASS",
    ]),

    // THURSDAY (2 classes)
    ...makeCard(385, 340, [
      "IS 209",
      "10:00 AM - 1:00 PM",
      "BSIS 2B-G1",
      "Pulumbarit, Jaime",
      "Pimentel Hall - Prog",
      "Lab 3",
    ]),
    ...makeCard(385, 620, [
      "PE 13",
      "6:00 PM - 8:00 PM",
      "BSIS 2B-G1",
      "Esguerra, Jose Enrico",
      "Valencia Hall -",
      "VALENCIA A",
    ]),

    // FRIDAY (3 classes)
    ...makeCard(475, 340, [
      "IS 206",
      "10:00 AM - 1:00 PM",
      "BSIS 2B-G1",
      "Flores, Mavel S.",
      "ONLINE CLASS",
    ]),
    ...makeCard(475, 480, [
      "CC 106",
      "2:00 PM - 5:00 PM",
      "BSIS 2B-G1",
      "Osana, Rosalie",
      "ONLINE CLASS",
    ]),
    ...makeCard(475, 580, [
      "SSP 101D",
      "5:00 PM - 6:30 PM",
      "BSIS 2B-G1",
      "ONLINE CLASS",
    ]),

    // Footer (must be excluded)
    { text: "Conforme:", x: 40, y: 740, width: 60, height: 10 },
    { text: "Submitted by:", x: 240, y: 740, width: 70, height: 10 },
    { text: "EVALE, DIGNA S.", x: 250, y: 770, width: 90, height: 10 },
  ];

  return items;
}

describe("schedule-import-parser", () => {
  it("parses all 14 classes and metadata from the BulSU BSIS 2B-G1 schedule layout", () => {
    const result = parseScheduleFromPositionedItems(
      buildBulsuBsis2BG1Fixture(),
      { pageNumber: 1, engine: "pdf-text" }
    );

    assert.equal(result.detectedSectionCode, "BSIS 2B-G1");
    assert.equal(result.detectedSchoolYear, "2nd Semester AY 2026-2027");
    assert.equal(result.detectedWeeklyLoad, "8 classes, 31 hrs");
    assert.equal(result.entries.length, 14);
    assert.equal(result.warnings.length, 0);

    // Check Monday ETH 101 (no instructor, online, minor)
    const monEth = result.entries.find(
      (e) => e.dayOfWeek === 1 && e.courseCode === "ETH 101"
    );
    assert.ok(monEth);
    assert.equal(monEth.startTime, "09:00");
    assert.equal(monEth.endTime, "10:30");
    assert.equal(monEth.instructor, "");
    assert.equal(monEth.modality, "online");
    assert.equal(monEth.location, "ONLINE CLASS");
    assert.equal(monEth.category, "minor");

    // Check Wednesday IS 208 (FTF, multi-line wrapped room, major)
    const wedIs208 = result.entries.find(
      (e) => e.dayOfWeek === 3 && e.courseCode === "IS 208"
    );
    assert.ok(wedIs208);
    assert.equal(wedIs208.startTime, "07:00");
    assert.equal(wedIs208.endTime, "10:00");
    assert.equal(wedIs208.instructor, "Bernaldez, Orlando R.");
    assert.equal(wedIs208.modality, "ftf");
    assert.equal(wedIs208.location, "Pimentel Hall - CON AnaPhysio Rm");
    assert.equal(wedIs208.category, "major");

    // Check Thursday PE 13 (FTF, multi-line room, minor)
    const thuPe13 = result.entries.find(
      (e) => e.dayOfWeek === 4 && e.courseCode === "PE 13"
    );
    assert.ok(thuPe13);
    assert.equal(thuPe13.startTime, "18:00");
    assert.equal(thuPe13.endTime, "20:00");
    assert.equal(thuPe13.instructor, "Esguerra, Jose Enrico");
    assert.equal(thuPe13.modality, "ftf");
    assert.equal(thuPe13.location, "Valencia Hall - VALENCIA A");
    assert.equal(thuPe13.category, "minor");
  });

  it("matches detected section codes flexibly against existing sections", () => {
    const sections = [
      { id: "sec-1", code: "BSIS 2A-G1" },
      { id: "sec-2", code: "BSIS 2B-G1" },
    ];

    assert.equal(matchSectionCode("BSIS 2B-G1", sections), "sec-2");
    assert.equal(matchSectionCode("bsis 2b g1", sections), "sec-2");
    assert.equal(matchSectionCode("BSIT 3A-G2", sections), null);
    assert.equal(matchSectionCode(null, sections), null);
  });

  it("flags overlaps against existing DB entries in append mode but allows them in replace mode", () => {
    const parsed = parseScheduleFromPositionedItems(
      buildBulsuBsis2BG1Fixture(),
      { pageNumber: 1, engine: "pdf-text" }
    );

    const existing = [
      {
        id: "existing-1",
        day_of_week: 1 as const,
        start_time: "09:30:00",
        end_time: "11:00:00",
        course_code: "OLD 101",
      },
    ];

    const appendValidation = validateDraftEntries(
      parsed.entries,
      existing,
      "append"
    );
    assert.ok(appendValidation.errorCount >= 2); // overlaps ETH 101 & SSP 101D

    const replaceValidation = validateDraftEntries(
      parsed.entries,
      existing,
      "replace"
    );
    assert.equal(replaceValidation.errorCount, 0);
  });
});
