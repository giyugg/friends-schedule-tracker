"use server";

import { requireAdmin } from "@/lib/auth";
import { getProgramEntryByCode, normalizeSpecialization } from "@/lib/academic-catalog";
import {
  inferCurriculumSubjectCategory,
  normalizeCourseCode,
  normalizeCourseCodeKey,
} from "@/lib/curriculum-utils";
import { createClient } from "@/lib/supabase/server";
import type { GradeSemesterType, ScheduleCategory } from "@/lib/types";
import { revalidateCurricula } from "./revalidate";
import type { ActionResult } from "./types";

const VALID_SEMESTERS = new Set<GradeSemesterType>(["1st", "2nd", "midyear"]);
const VALID_CATEGORIES = new Set<ScheduleCategory>([
  "major",
  "minor",
  "internship",
  "other",
]);

function resolveCanonicalProgramCode(raw: string): string | null {
  const entry = getProgramEntryByCode(raw);
  return entry ? entry.program.code : null;
}

export interface CurriculumSubjectInput {
  id?: string;
  courseCode: string;
  courseName: string;
  yearLevel: number;
  semesterType: GradeSemesterType;
  units: number;
  isAcademic: boolean;
  specialization?: string | null;
  defaultCategory?: ScheduleCategory;
  displayOrder?: number;
}

export async function saveCurriculumMetaAction(input: {
  programCode: string;
  label: string;
}): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  const programCode = resolveCanonicalProgramCode(input.programCode);
  if (!programCode) {
    return { ok: false, error: "Please select a valid academic program." };
  }

  const label = input.label.trim() || null;

  const { error } = await supabase
    .from("program_curricula")
    .upsert(
      {
        program_code: programCode,
        label,
      },
      { onConflict: "program_code" }
    );

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidateCurricula();
  return { ok: true, message: `Saved ${programCode} curriculum details.` };
}

export async function saveCurriculumSubjectAction(input: {
  programCode: string;
  curriculumLabel?: string;
  subject: CurriculumSubjectInput;
}): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  const programCode = resolveCanonicalProgramCode(input.programCode);
  if (!programCode) {
    return { ok: false, error: "Please select a valid academic program." };
  }

  const courseCode = normalizeCourseCode(input.subject.courseCode);
  const courseName = input.subject.courseName.trim();
  if (!courseCode) {
    return { ok: false, error: "Course code is required." };
  }
  if (!courseName) {
    return { ok: false, error: "Subject descriptive title is required." };
  }

  const yearLevel = Math.round(Number(input.subject.yearLevel));
  if (!Number.isFinite(yearLevel) || yearLevel < 1 || yearLevel > 6) {
    return { ok: false, error: "Year level must be between 1 and 6." };
  }

  if (!VALID_SEMESTERS.has(input.subject.semesterType)) {
    return { ok: false, error: "Invalid semester type." };
  }

  const units = Number(input.subject.units);
  if (!Number.isFinite(units) || units <= 0 || units > 30) {
    return { ok: false, error: "Units must be between 0.5 and 30." };
  }

  const specialization = normalizeSpecialization(input.subject.specialization);
  const defaultCategory: ScheduleCategory =
    input.subject.defaultCategory &&
    VALID_CATEGORIES.has(input.subject.defaultCategory)
      ? input.subject.defaultCategory
      : inferCurriculumSubjectCategory(courseCode, courseName);

  // Ensure parent curriculum row exists
  const { data: existingCurriculum } = await supabase
    .from("program_curricula")
    .select("id")
    .eq("program_code", programCode)
    .maybeSingle();

  let curriculumId = existingCurriculum?.id as string | undefined;
  if (!curriculumId) {
    const { data: created, error: createErr } = await supabase
      .from("program_curricula")
      .insert({
        program_code: programCode,
        label: input.curriculumLabel?.trim() || null,
      })
      .select("id")
      .single();

    if (createErr || !created) {
      return {
        ok: false,
        error: createErr?.message ?? "Failed to create curriculum.",
      };
    }
    curriculumId = created.id;
  }

  const payload = {
    curriculum_id: curriculumId,
    course_code: courseCode,
    course_name: courseName,
    year_level: yearLevel,
    semester_type: input.subject.semesterType,
    units,
    is_academic: Boolean(input.subject.isAcademic),
    specialization,
    default_category: defaultCategory,
    display_order:
      typeof input.subject.displayOrder === "number"
        ? input.subject.displayOrder
        : 0,
  };

  if (input.subject.id) {
    const { error } = await supabase
      .from("curriculum_subjects")
      .update(payload)
      .eq("id", input.subject.id);
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await supabase
      .from("curriculum_subjects")
      .insert(payload);
    if (error) {
      if (error.code === "23505") {
        return {
          ok: false,
          error: `"${courseCode}" already exists in the ${programCode} curriculum.`,
        };
      }
      return { ok: false, error: error.message };
    }
  }

  revalidateCurricula();
  return {
    ok: true,
    message: input.subject.id
      ? `Updated ${courseCode}.`
      : `Added ${courseCode} to ${programCode} curriculum.`,
  };
}

export async function deleteCurriculumSubjectAction(
  subjectId: string
): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  const { error } = await supabase
    .from("curriculum_subjects")
    .delete()
    .eq("id", subjectId);

  if (error) return { ok: false, error: error.message };

  revalidateCurricula();
  return { ok: true, message: "Subject removed from curriculum." };
}

export async function bulkSaveCurriculumAction(input: {
  programCode: string;
  label: string;
  mode: "replace" | "merge";
  subjects: CurriculumSubjectInput[];
}): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  const programCode = resolveCanonicalProgramCode(input.programCode);
  if (!programCode) {
    return { ok: false, error: "Please select a valid academic program." };
  }

  if (!input.subjects || input.subjects.length === 0) {
    return { ok: false, error: "Add at least one subject before saving." };
  }

  // Validate and deduplicate incoming subjects
  const seenKeys = new Set<string>();
  const normalizedRows: Array<{
    course_code: string;
    course_name: string;
    year_level: number;
    semester_type: GradeSemesterType;
    units: number;
    is_academic: boolean;
    specialization: string | null;
    default_category: ScheduleCategory;
    display_order: number;
  }> = [];

  for (let i = 0; i < input.subjects.length; i++) {
    const item = input.subjects[i];
    const courseCode = normalizeCourseCode(item.courseCode);
    const courseName = item.courseName.trim();
    const key = normalizeCourseCodeKey(courseCode);

    if (!courseCode || !key) {
      return { ok: false, error: `Row ${i + 1} is missing a course code.` };
    }
    if (!courseName) {
      return {
        ok: false,
        error: `Row ${i + 1} (${courseCode}) is missing a descriptive title.`,
      };
    }
    if (seenKeys.has(key)) {
      return {
        ok: false,
        error: `Duplicate course code "${courseCode}" in import list.`,
      };
    }
    seenKeys.add(key);

    const yearLevel = Math.round(Number(item.yearLevel));
    if (!Number.isFinite(yearLevel) || yearLevel < 1 || yearLevel > 6) {
      return {
        ok: false,
        error: `"${courseCode}" has an invalid year level.`,
      };
    }

    if (!VALID_SEMESTERS.has(item.semesterType)) {
      return {
        ok: false,
        error: `"${courseCode}" has an invalid semester.`,
      };
    }

    const units = Number(item.units);
    if (!Number.isFinite(units) || units <= 0 || units > 30) {
      return {
        ok: false,
        error: `"${courseCode}" must have units between 0.5 and 30.`,
      };
    }

    const specialization = normalizeSpecialization(item.specialization);
    const defaultCategory: ScheduleCategory =
      item.defaultCategory && VALID_CATEGORIES.has(item.defaultCategory)
        ? item.defaultCategory
        : inferCurriculumSubjectCategory(courseCode, courseName);

    normalizedRows.push({
      course_code: courseCode,
      course_name: courseName,
      year_level: yearLevel,
      semester_type: item.semesterType,
      units,
      is_academic: Boolean(item.isAcademic),
      specialization,
      default_category: defaultCategory,
      display_order: i,
    });
  }

  // Upsert parent program_curricula row
  const { data: curriculum, error: currErr } = await supabase
    .from("program_curricula")
    .upsert(
      {
        program_code: programCode,
        label: input.label.trim() || null,
      },
      { onConflict: "program_code" }
    )
    .select("id")
    .single();

  if (currErr || !curriculum) {
    return {
      ok: false,
      error: currErr?.message ?? "Failed to save curriculum header.",
    };
  }

  const curriculumId = curriculum.id as string;
  const payloads = normalizedRows.map((row) => ({
    ...row,
    curriculum_id: curriculumId,
  }));

  if (input.mode === "replace") {
    const { data: backupRows } = await supabase
      .from("curriculum_subjects")
      .select(
        "curriculum_id, course_code, course_name, year_level, semester_type, units, is_academic, specialization, default_category, display_order"
      )
      .eq("curriculum_id", curriculumId);

    const { error: deleteErr } = await supabase
      .from("curriculum_subjects")
      .delete()
      .eq("curriculum_id", curriculumId);

    if (deleteErr) {
      return { ok: false, error: deleteErr.message };
    }

    const { error: insertErr } = await supabase
      .from("curriculum_subjects")
      .insert(payloads);

    if (insertErr) {
      if (backupRows && backupRows.length > 0) {
        await supabase.from("curriculum_subjects").insert(backupRows);
      }
      return { ok: false, error: insertErr.message };
    }
  } else {
    const { error: upsertErr } = await supabase
      .from("curriculum_subjects")
      .upsert(payloads, { onConflict: "curriculum_id,course_code" });

    if (upsertErr) {
      return { ok: false, error: upsertErr.message };
    }
  }

  revalidateCurricula();
  const count = payloads.length;
  return {
    ok: true,
    message:
      input.mode === "replace"
        ? `Saved ${programCode} curriculum with ${count} subject${count === 1 ? "" : "s"}.`
        : `Merged ${count} subject${count === 1 ? "" : "s"} into ${programCode} curriculum.`,
  };
}

export async function deleteCurriculumAction(
  curriculumId: string
): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  const { error } = await supabase
    .from("program_curricula")
    .delete()
    .eq("id", curriculumId);

  if (error) return { ok: false, error: error.message };

  revalidateCurricula();
  return { ok: true, message: "Curriculum deleted." };
}
