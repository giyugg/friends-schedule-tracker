"use server";

import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DAYS, timeToMinutes } from "@/lib/schedule-utils";
import type {
  ColorKey,
  DayOfWeek,
  ScheduleCategory,
  ScheduleModality,
} from "@/lib/types";
import { revalidateSchedules } from "./revalidate";
import type { ActionResult } from "./types";

export async function saveScheduleEntryAction(input: {
  id?: string;
  sectionId: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  courseCode: string;
  courseName?: string;
  instructor: string;
  location: string;
  category: ScheduleCategory;
  modality: ScheduleModality;
  colorOverride: ColorKey | "";
}): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  const courseCode = input.courseCode.trim();
  if (!courseCode) {
    return { ok: false, error: "Course code / title is required." };
  }

  const startMins = timeToMinutes(input.startTime);
  const endMins = timeToMinutes(input.endTime);

  if (endMins <= startMins) {
    return { ok: false, error: "End time must be after start time." };
  }

  // Overlap check within the same section and day
  const { data: existing } = await supabase
    .from("schedule_entries")
    .select("id, course_code, start_time, end_time")
    .eq("section_id", input.sectionId)
    .eq("day_of_week", input.dayOfWeek);

  const conflict = (existing ?? []).find((row) => {
    if (input.id && row.id === input.id) return false;
    const rowStart = timeToMinutes(row.start_time);
    const rowEnd = timeToMinutes(row.end_time);
    return startMins < rowEnd && endMins > rowStart;
  });

  if (conflict) {
    return {
      ok: false,
      error: `Time overlaps with "${conflict.course_code}" (${conflict.start_time.slice(0, 5)}–${conflict.end_time.slice(0, 5)}).`,
    };
  }

  const trimmedCourseName = input.courseName?.trim() || null;
  const payload: Record<string, unknown> = {
    section_id: input.sectionId,
    day_of_week: input.dayOfWeek,
    start_time: input.startTime,
    end_time: input.endTime,
    course_code: courseCode,
    instructor: input.instructor.trim() || null,
    location:
      input.modality === "online"
        ? "ONLINE CLASS"
        : input.location.trim() || null,
    category: input.category,
    modality: input.modality,
    color_override: input.colorOverride || null,
  };
  if (input.courseName !== undefined) {
    payload.course_name = trimmedCourseName;
  }

  if (input.id) {
    const { error } = await supabase
      .from("schedule_entries")
      .update(payload)
      .eq("id", input.id);
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await supabase.from("schedule_entries").insert(payload);
    if (error) return { ok: false, error: error.message };
  }

  revalidateSchedules();
  return {
    ok: true,
    message: input.id ? "Class updated." : "Class added to schedule.",
  };
}

export async function deleteScheduleEntryAction(
  entryId: string
): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  const { error } = await supabase
    .from("schedule_entries")
    .delete()
    .eq("id", entryId);

  if (error) return { ok: false, error: error.message };

  revalidateSchedules();
  return { ok: true, message: "Class removed." };
}

export interface BulkScheduleEntryInput {
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  courseCode: string;
  courseName?: string;
  instructor: string;
  location: string;
  category: ScheduleCategory;
  modality: ScheduleModality;
  colorOverride: ColorKey | "";
}

export async function bulkSaveScheduleEntriesAction(input: {
  sectionId: string;
  mode: "append" | "replace";
  entries: BulkScheduleEntryInput[];
}): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();

  if (!input.sectionId) {
    return { ok: false, error: "Please select a target section." };
  }

  if (!input.entries || input.entries.length === 0) {
    return { ok: false, error: "Add at least one class before saving." };
  }

  // Verify section exists
  const { data: section, error: sectionError } = await supabase
    .from("sections")
    .select("id, code")
    .eq("id", input.sectionId)
    .single();

  if (sectionError || !section) {
    return { ok: false, error: "Target section not found." };
  }

  // Validate each entry
  const normalizedEntries: Array<{
    dayOfWeek: DayOfWeek;
    startTime: string;
    endTime: string;
    startMins: number;
    endMins: number;
    courseCode: string;
    courseName: string | null;
    instructor: string | null;
    location: string | null;
    category: ScheduleCategory;
    modality: ScheduleModality;
    colorOverride: ColorKey | null;
  }> = [];

  for (let i = 0; i < input.entries.length; i++) {
    const item = input.entries[i];
    const courseCode = item.courseCode.trim();
    if (!courseCode) {
      return {
        ok: false,
        error: `Row ${i + 1} is missing a course code / title.`,
      };
    }

    if (item.dayOfWeek < 1 || item.dayOfWeek > 6) {
      return {
        ok: false,
        error: `"${courseCode}" has an invalid day of week.`,
      };
    }

    const startMins = timeToMinutes(item.startTime);
    const endMins = timeToMinutes(item.endTime);
    if (Number.isNaN(startMins) || Number.isNaN(endMins) || endMins <= startMins) {
      return {
        ok: false,
        error: `"${courseCode}" must have an end time after its start time.`,
      };
    }

    normalizedEntries.push({
      dayOfWeek: item.dayOfWeek,
      startTime: item.startTime,
      endTime: item.endTime,
      startMins,
      endMins,
      courseCode,
      courseName: item.courseName?.trim() || null,
      instructor: item.instructor.trim() || null,
      location:
        item.modality === "online"
          ? "ONLINE CLASS"
          : item.location.trim() || null,
      category: item.category,
      modality: item.modality,
      colorOverride: item.colorOverride || null,
    });
  }

  // Check internal overlaps within the incoming batch
  for (let i = 0; i < normalizedEntries.length; i++) {
    const a = normalizedEntries[i];
    for (let j = i + 1; j < normalizedEntries.length; j++) {
      const b = normalizedEntries[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      if (a.startMins < b.endMins && a.endMins > b.startMins) {
        const dayLabel =
          DAYS.find((d) => d.value === a.dayOfWeek)?.label ?? "that day";
        return {
          ok: false,
          error: `"${a.courseCode}" overlaps with "${b.courseCode}" on ${dayLabel}.`,
        };
      }
    }
  }

  // Fetch existing entries for overlap checks (append) or backup (replace)
  const { data: existingRows, error: fetchError } = await supabase
    .from("schedule_entries")
    .select(
      "section_id, day_of_week, start_time, end_time, course_code, instructor, location, category, modality, color_override"
    )
    .eq("section_id", input.sectionId);

  if (fetchError) {
    return { ok: false, error: fetchError.message };
  }

  if (input.mode === "append") {
    for (const incoming of normalizedEntries) {
      const conflict = (existingRows ?? []).find((row) => {
        if (row.day_of_week !== incoming.dayOfWeek) return false;
        const rowStart = timeToMinutes(row.start_time);
        const rowEnd = timeToMinutes(row.end_time);
        return incoming.startMins < rowEnd && incoming.endMins > rowStart;
      });
      if (conflict) {
        const dayLabel =
          DAYS.find((d) => d.value === incoming.dayOfWeek)?.label ?? "that day";
        return {
          ok: false,
          error: `"${incoming.courseCode}" on ${dayLabel} overlaps with existing "${conflict.course_code}" (${conflict.start_time.slice(0, 5)}–${conflict.end_time.slice(0, 5)}).`,
        };
      }
    }
  }

  const payloads = normalizedEntries.map((entry) => ({
    section_id: input.sectionId,
    day_of_week: entry.dayOfWeek,
    start_time: entry.startTime,
    end_time: entry.endTime,
    course_code: entry.courseCode,
    ...(entry.courseName ? { course_name: entry.courseName } : {}),
    instructor: entry.instructor,
    location: entry.location,
    category: entry.category,
    modality: entry.modality,
    color_override: entry.colorOverride,
  }));

  if (input.mode === "replace") {
    const { error: deleteError } = await supabase
      .from("schedule_entries")
      .delete()
      .eq("section_id", input.sectionId);

    if (deleteError) {
      return { ok: false, error: deleteError.message };
    }

    const { error: insertError } = await supabase
      .from("schedule_entries")
      .insert(payloads);

    if (insertError) {
      // Best-effort rollback of previous rows if insert failed
      if (existingRows && existingRows.length > 0) {
        await supabase.from("schedule_entries").insert(existingRows);
      }
      return { ok: false, error: insertError.message };
    }
  } else {
    const { error: insertError } = await supabase
      .from("schedule_entries")
      .insert(payloads);

    if (insertError) {
      return { ok: false, error: insertError.message };
    }
  }

  revalidateSchedules();
  const count = payloads.length;
  return {
    ok: true,
    message:
      input.mode === "replace"
        ? `Replaced ${section.code} schedule with ${count} class${count === 1 ? "" : "es"}.`
        : `Imported ${count} class${count === 1 ? "" : "es"} into ${section.code}.`,
  };
}
