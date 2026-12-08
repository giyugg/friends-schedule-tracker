"use client";

import { useMemo, useState } from "react";
import { FileUp, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import {
  deleteScheduleEntryAction,
  saveScheduleEntryAction,
} from "@/app/actions/admin/schedules";
import type { ActionResult } from "@/app/actions/admin/types";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { SubjectCombobox } from "@/components/ui/subject-combobox";
import { ScheduleImportModal } from "./schedule-import-modal";
import { getCurriculumForProgram } from "@/lib/curriculum-utils";
import {
  COLOR_PRESETS,
  DAYS,
  formatTime12h,
  getEntryColorClasses,
  inferCourseCategory,
  normalizeTime,
  resolveColorKey,
  TIME_OPTIONS,
} from "@/lib/schedule-utils";
import type {
  ColorKey,
  CurriculumSubject,
  DayOfWeek,
  ProgramCurriculumWithSubjects,
  ScheduleCategory,
  ScheduleEntry,
  ScheduleModality,
  SectionWithMembers,
  Semester,
} from "@/lib/types";

interface SchedulesTabProps {
  activeSemester: Semester | null;
  sections: SectionWithMembers[];
  entries: ScheduleEntry[];
  curricula: ProgramCurriculumWithSubjects[];
  initialSectionId?: string;
  isPending: boolean;
  runAction: (fn: () => Promise<ActionResult>) => void;
}

export function SchedulesTab({
  activeSemester,
  sections,
  entries,
  curricula,
  initialSectionId,
  isPending,
  runAction,
}: SchedulesTabProps) {
  const [schedSectionId, setSchedSectionId] = useState(() =>
    initialSectionId && sections.some((s) => s.id === initialSectionId)
      ? initialSectionId
      : (sections[0]?.id ?? "")
  );
  const [schedDay, setSchedDay] = useState<DayOfWeek>(1);
  const [editingEntryId, setEditingEntryId] = useState<string | undefined>();
  const [courseCode, setCourseCode] = useState("");
  const [courseName, setCourseName] = useState("");
  const [instructor, setInstructor] = useState("");
  const [location, setLocation] = useState("ONLINE CLASS");
  const [startTime, setStartTime] = useState("07:00");
  const [endTime, setEndTime] = useState("09:00");
  const [category, setCategory] = useState<ScheduleCategory>("major");
  const [modality, setModality] = useState<ScheduleModality>("online");
  const [colorOverride, setColorOverride] = useState<ColorKey | "">("");
  const [pendingDeleteEntry, setPendingDeleteEntry] =
    useState<ScheduleEntry | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const handleModalityChange = (next: ScheduleModality) => {
    setModality(next);
    if (next === "online") {
      setLocation("ONLINE CLASS");
    } else if (location.trim().toUpperCase() === "ONLINE CLASS") {
      setLocation("");
    }
  };

  const handleCourseCodeChange = (next: string) => {
    setCourseCode(next);
    if (!next.trim()) return;
    setCategory(inferCourseCategory(next));
  };

  const handleSelectCurriculumSubject = (subject: CurriculumSubject) => {
    setCourseCode(subject.course_code);
    setCourseName(subject.course_name);
    setCategory(subject.default_category);
  };

  const activeSchedSectionId = sections.some((s) => s.id === schedSectionId)
    ? schedSectionId
    : (sections[0]?.id ?? "");

  const activeSection = useMemo(
    () => sections.find((s) => s.id === activeSchedSectionId) ?? null,
    [sections, activeSchedSectionId]
  );

  const activeCurriculum = useMemo(
    () => getCurriculumForProgram(curricula, activeSection?.program_code),
    [curricula, activeSection?.program_code]
  );

  const filteredEntries = useMemo(
    () =>
      entries
        .filter(
          (e) =>
            e.section_id === activeSchedSectionId && e.day_of_week === schedDay
        )
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [entries, activeSchedSectionId, schedDay]
  );

  const resetScheduleForm = () => {
    setEditingEntryId(undefined);
    setCourseCode("");
    setCourseName("");
    setInstructor("");
    setLocation("ONLINE CLASS");
    setStartTime("07:00");
    setEndTime("09:00");
    setCategory("major");
    setModality("online");
    setColorOverride("");
  };

  const loadEntryForEdit = (entry: ScheduleEntry) => {
    setEditingEntryId(entry.id);
    setSchedSectionId(entry.section_id);
    setSchedDay(entry.day_of_week);
    setCourseCode(entry.course_code);
    setCourseName(entry.course_name ?? "");
    setInstructor(entry.instructor ?? "");
    setLocation(
      entry.modality === "online" ? "ONLINE CLASS" : (entry.location ?? "")
    );
    setStartTime(normalizeTime(entry.start_time));
    setEndTime(normalizeTime(entry.end_time));
    setCategory(entry.category);
    setModality(entry.modality);
    setColorOverride(entry.color_override ?? "");
  };

  const previewColorKey = resolveColorKey(
    category,
    modality,
    colorOverride || null
  );

  if (!activeSemester || sections.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {!activeSemester
            ? "Create a semester first in the Semesters tab."
            : `Add at least one section to "${activeSemester.name}" in the Sections & Rosters tab first.`}
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Form Column */}
      <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 h-fit">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-base">
            {editingEntryId ? "Edit Class" : "Add Class"}
          </h2>
          <div className="flex items-center gap-2">
            {editingEntryId ? (
              <button
                type="button"
                onClick={resetScheduleForm}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                Cancel edit
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition cursor-pointer"
              >
                <FileUp className="h-3.5 w-3.5 text-rose-500" />
                Import PDF / Image
              </button>
            )}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAction(async () => {
              const res = await saveScheduleEntryAction({
                id: editingEntryId,
                sectionId: activeSchedSectionId,
                dayOfWeek: schedDay,
                startTime,
                endTime,
                courseCode,
                courseName,
                instructor,
                location,
                category,
                modality,
                colorOverride,
              });
              if (res.ok) resetScheduleForm();
              return res;
            });
          }}
          className="space-y-3.5"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Section
              </label>
              <select
                value={activeSchedSectionId}
                onChange={(e) => setSchedSectionId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-base sm:text-sm"
              >
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Day
              </label>
              <select
                value={schedDay}
                onChange={(e) =>
                  setSchedDay(Number(e.target.value) as DayOfWeek)
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-base sm:text-sm"
              >
                {DAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Start Time
              </label>
              <select
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-base sm:text-sm"
              >
                {TIME_OPTIONS.slice(0, -1).map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                End Time
              </label>
              <select
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-base sm:text-sm"
              >
                {TIME_OPTIONS.slice(1).map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Course Code / Subject
            </label>
            <SubjectCombobox
              curriculum={activeCurriculum}
              programCode={activeSection?.program_code}
              specialization={activeSection?.specialization}
              value={courseCode}
              onChangeValue={handleCourseCodeChange}
              onSelectSubject={handleSelectCurriculumSubject}
              placeholder="e.g., IS 207, IT 208*, INTERNSHIP"
              required
              showFallbackHint
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Subject Name (optional)
            </label>
            <input
              type="text"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="Auto-filled from curriculum, or type descriptive title"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-base sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Instructor (optional)
              </label>
              <input
                type="text"
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                placeholder="e.g., Dela Cruz, Juan A."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-base sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Room
              </label>
              <input
                type="text"
                value={modality === "online" ? "ONLINE CLASS" : location}
                disabled={modality === "online"}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Prog Lab 2, ACAD 4"
                className={`w-full rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-base sm:text-sm ${
                  modality === "online"
                    ? "bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 cursor-not-allowed"
                    : "bg-white dark:bg-slate-950"
                }`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as ScheduleCategory)
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-base sm:text-sm"
              >
                <option value="major">Major</option>
                <option value="minor">Minor / GenEd</option>
                <option value="internship">Internship</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Modality
              </label>
              <select
                value={modality}
                onChange={(e) =>
                  handleModalityChange(e.target.value as ScheduleModality)
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-base sm:text-sm"
              >
                <option value="online">Online</option>
                <option value="ftf">Face-to-Face (FTF)</option>
                <option value="hybrid">FTF / Online (Hybrid)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Color (Auto-selected, or override)
            </label>
            <select
              value={colorOverride}
              onChange={(e) =>
                setColorOverride(e.target.value as ColorKey | "")
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="">
                Auto ({COLOR_PRESETS[resolveColorKey(category, modality)].name})
              </option>
              {(Object.keys(COLOR_PRESETS) as ColorKey[]).map((key) => (
                <option key={key} value={key}>
                  {COLOR_PRESETS[key].name}
                </option>
              ))}
            </select>
          </div>

          {/* Live Color Preview */}
          <div
            className={`rounded-xl border p-3 text-center ${COLOR_PRESETS[previewColorKey].cardClass}`}
          >
            <div className="text-xs font-bold">
              {courseCode.trim() || "COURSE CODE"}
            </div>
            <div className="text-[11px] opacity-85">
              {instructor.trim() || "Instructor"} ·{" "}
              {location.trim() || modality.toUpperCase()}
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-semibold py-2.5 text-sm hover:opacity-90 disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
          >
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            {editingEntryId ? "Update Class" : "Add Class"}
          </button>
        </form>
      </div>

      {/* Existing Classes List */}
      <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-base">
              {sections.find((s) => s.id === activeSchedSectionId)?.code} ·{" "}
              {DAYS.find((d) => d.value === schedDay)?.label}
            </h2>
            <p className="text-xs text-slate-500">
              {filteredEntries.length} class
              {filteredEntries.length === 1 ? "" : "es"} scheduled
            </p>
          </div>

          <div className="grid grid-cols-6 gap-1 w-full sm:w-auto sm:flex">
            {DAYS.map((d) => (
              <button
                key={d.value}
                type="button"
                onClick={() => setSchedDay(d.value)}
                className={`px-2 py-1.5 sm:px-2.5 sm:py-1 rounded-lg text-xs font-semibold text-center cursor-pointer ${
                  schedDay === d.value
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {d.short}
              </button>
            ))}
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
            No classes on this day yet. Use the form on the left to add one.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredEntries.map((entry) => {
              const colors = getEntryColorClasses(entry);
              return (
                <div
                  key={entry.id}
                  className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${colors.cardClass}`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">
                        {entry.course_code}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${colors.badgeClass}`}
                      >
                        {formatTime12h(entry.start_time)} –{" "}
                        {formatTime12h(entry.end_time)}
                      </span>
                    </div>
                    {entry.course_name && (
                      <div className="text-xs font-medium opacity-95 mt-0.5 truncate">
                        {entry.course_name}
                      </div>
                    )}
                    <div className="text-xs opacity-85 mt-0.5 truncate">
                      {entry.instructor || "N/A"} ·{" "}
                      {entry.location || entry.modality.toUpperCase()}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => loadEntryForEdit(entry)}
                      title="Edit class"
                      aria-label={`Edit ${entry.course_code}`}
                      className="h-10 w-10 sm:h-8 sm:w-8 rounded-lg bg-white/60 dark:bg-black/25 hover:bg-white dark:hover:bg-black/40 flex items-center justify-center cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setPendingDeleteEntry(entry)}
                      title="Delete class"
                      aria-label={`Delete ${entry.course_code}`}
                      className="h-10 w-10 sm:h-8 sm:w-8 rounded-lg bg-white/60 dark:bg-black/25 hover:bg-rose-500 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(pendingDeleteEntry)}
        title={`Delete ${pendingDeleteEntry?.course_code ?? "Class"}?`}
        description={
          pendingDeleteEntry ? (
            <>
              Remove <strong>{pendingDeleteEntry.course_code}</strong> (
              {formatTime12h(pendingDeleteEntry.start_time)} –{" "}
              {formatTime12h(pendingDeleteEntry.end_time)}) from this
              section&apos;s schedule?
            </>
          ) : null
        }
        confirmLabel="Delete Class"
        isPending={isPending}
        onClose={() => setPendingDeleteEntry(null)}
        onConfirm={() => {
          if (!pendingDeleteEntry) return;
          const targetId = pendingDeleteEntry.id;
          runAction(async () => {
            const res = await deleteScheduleEntryAction(targetId);
            if (res.ok) setPendingDeleteEntry(null);
            return res;
          });
        }}
      />

      <ScheduleImportModal
        open={importModalOpen}
        sections={sections}
        existingEntries={entries}
        defaultSectionId={activeSchedSectionId}
        isPending={isPending}
        runAction={runAction}
        onClose={() => setImportModalOpen(false)}
        onImported={(importedSectionId) => {
          setSchedSectionId(importedSectionId);
        }}
      />
    </div>
  );
}
