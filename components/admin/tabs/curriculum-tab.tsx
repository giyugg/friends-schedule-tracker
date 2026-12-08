"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BookMarked,
  FileUp,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  deleteCurriculumAction,
  deleteCurriculumSubjectAction,
  saveCurriculumMetaAction,
  saveCurriculumSubjectAction,
} from "@/app/actions/admin/curricula";
import type { ActionResult } from "@/app/actions/admin/types";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import {
  COLLEGES,
  getProgramEntryByCode,
} from "@/lib/academic-catalog";
import {
  filterAndGroupCurriculumSubjects,
  getSpecializationNumber,
  inferCurriculumSubjectCategory,
} from "@/lib/curriculum-utils";
import type {
  CurriculumSubject,
  GradeSemesterType,
  ProgramCurriculumWithSubjects,
  ScheduleCategory,
} from "@/lib/types";
import { CurriculumImportModal } from "./curriculum-import-modal";

interface CurriculumTabProps {
  curricula: ProgramCurriculumWithSubjects[];
  migrationRequired?: boolean;
  isPending: boolean;
  runAction: (fn: () => Promise<ActionResult>) => void;
}

export function CurriculumTab({
  curricula,
  migrationRequired = false,
  isPending,
  runAction,
}: CurriculumTabProps) {
  const [selectedProgramCode, setSelectedProgramCode] = useState<string>(
    () => curricula[0]?.program_code ?? "BSIT"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [specFilter, setSpecFilter] = useState<string>("ALL");
  const [importModalOpen, setImportModalOpen] = useState(false);

  // Add / Edit subject form state
  const [editingSubjectId, setEditingSubjectId] = useState<string | undefined>();
  const [courseCode, setCourseCode] = useState("");
  const [courseName, setCourseName] = useState("");
  const [yearLevel, setYearLevel] = useState<number>(1);
  const [semesterType, setSemesterType] = useState<GradeSemesterType>("1st");
  const [units, setUnits] = useState<string>("3");
  const [isAcademic, setIsAcademic] = useState(true);
  const [specialization, setSpecialization] = useState("");
  const [defaultCategory, setDefaultCategory] =
    useState<ScheduleCategory>("major");

  // Curriculum label editing
  const [labelDraft, setLabelDraft] = useState<string | null>(null);

  // Delete confirmations
  const [pendingDeleteSubject, setPendingDeleteSubject] =
    useState<CurriculumSubject | null>(null);
  const [pendingDeleteCurriculum, setPendingDeleteCurriculum] =
    useState<ProgramCurriculumWithSubjects | null>(null);

  const curriculaByCode = useMemo(
    () =>
      new Map(curricula.map((c) => [c.program_code.toUpperCase(), c])),
    [curricula]
  );

  const activeCurriculum =
    curriculaByCode.get(selectedProgramCode.toUpperCase()) ?? null;
  const activeProgramInfo = getProgramEntryByCode(selectedProgramCode);

  const availableSpecializations = useMemo(() => {
    const set = new Set<string>(
      activeProgramInfo?.program.commonSpecializations ?? []
    );
    if (activeCurriculum) {
      for (const s of activeCurriculum.subjects) {
        if (s.specialization) set.add(s.specialization.toUpperCase());
      }
    }
    return Array.from(set);
  }, [activeCurriculum, activeProgramInfo]);

  const groupedSubjects = useMemo(() => {
    if (!activeCurriculum) return [];
    const filteredBySpec =
      specFilter === "ALL"
        ? activeCurriculum.subjects
        : specFilter === "CORE"
          ? activeCurriculum.subjects.filter((s) => !s.specialization)
          : activeCurriculum.subjects.filter(
              (s) =>
                !s.specialization ||
                s.specialization.toUpperCase() === specFilter.toUpperCase()
            );

    return filterAndGroupCurriculumSubjects(filteredBySpec, {
      query: searchQuery,
    });
  }, [activeCurriculum, specFilter, searchQuery]);

  const resetSubjectForm = () => {
    setEditingSubjectId(undefined);
    setCourseCode("");
    setCourseName("");
    setYearLevel(1);
    setSemesterType("1st");
    setUnits("3");
    setIsAcademic(true);
    setSpecialization("");
    setDefaultCategory("major");
  };

  const loadSubjectForEdit = (subject: CurriculumSubject) => {
    setEditingSubjectId(subject.id);
    setCourseCode(subject.course_code);
    setCourseName(subject.course_name);
    setYearLevel(subject.year_level);
    setSemesterType(subject.semester_type);
    setUnits(String(subject.units));
    setIsAcademic(subject.is_academic);
    setSpecialization(subject.specialization ?? "");
    setDefaultCategory(subject.default_category);
  };

  if (migrationRequired) {
    return (
      <div className="rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 p-6 space-y-2">
        <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-5 w-5" />
          Curriculum Database Migration Required
        </div>
        <p className="text-sm text-amber-700 dark:text-amber-200/90">
          Run{" "}
          <code className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 font-mono text-xs">
            supabase/migrations/007_program_curricula.sql
          </code>{" "}
          in your Supabase Dashboard SQL Editor, then refresh this page to
          manage program curricula.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Program Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex-1 max-w-xl space-y-1.5">
            <label className="block text-xs font-semibold text-slate-500">
              Academic Program
            </label>
            <select
              value={selectedProgramCode}
              onChange={(e) => {
                setSelectedProgramCode(e.target.value);
                setSpecFilter("ALL");
                setLabelDraft(null);
                resetSubjectForm();
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm font-medium"
            >
              {COLLEGES.map((college) => (
                <optgroup
                  key={college.code}
                  label={`${college.code} — ${college.name}`}
                >
                  {college.programs.map((prog) => {
                    const existing = curriculaByCode.get(
                      prog.code.toUpperCase()
                    );
                    const suffix = existing
                      ? ` (${existing.subjects.length} subjects)`
                      : "";
                    return (
                      <option key={prog.code} value={prog.code}>
                        {prog.code} — {prog.name}
                        {suffix}
                      </option>
                    );
                  })}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition cursor-pointer"
            >
              <FileUp className="h-4 w-4" />
              Import Curriculum PDF / Image
            </button>
            {activeCurriculum && (
              <button
                type="button"
                disabled={isPending}
                onClick={() => setPendingDeleteCurriculum(activeCurriculum)}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Curriculum
              </button>
            )}
          </div>
        </div>

        {/* Submitted curricula quick pills */}
        {curricula.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Submitted:
            </span>
            {curricula.map((c) => {
              const isSelected =
                c.program_code.toUpperCase() ===
                selectedProgramCode.toUpperCase();
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedProgramCode(c.program_code);
                    setSpecFilter("ALL");
                    setLabelDraft(null);
                    resetSubjectForm();
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    isSelected
                      ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  <BookMarked className="h-3 w-3" />
                  {c.program_code}
                  <span className="opacity-70 tabular-nums">
                    ({c.subjects.length})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Optional Reference Label Editor */}
        {activeCurriculum && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const nextLabel = labelDraft ?? activeCurriculum.label ?? "";
              runAction(async () => {
                const res = await saveCurriculumMetaAction({
                  programCode: activeCurriculum.program_code,
                  label: nextLabel,
                });
                if (res.ok) setLabelDraft(null);
                return res;
              });
            }}
            className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800"
          >
            <span className="text-xs font-semibold text-slate-500 shrink-0">
              Reference Label:
            </span>
            <input
              type="text"
              value={labelDraft ?? activeCurriculum.label ?? ""}
              onChange={(e) => setLabelDraft(e.target.value)}
              placeholder="e.g. Implemented 2023-2024"
              className="flex-1 max-w-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            {labelDraft !== null &&
              labelDraft !== (activeCurriculum.label ?? "") && (
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  Save Label
                </button>
              )}
          </form>
        )}
      </div>

      {/* Main Split: Manual Subject Form + Curriculum Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Add / Edit Subject Form */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 h-fit">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold text-base">
              {editingSubjectId ? "Edit Subject" : "Add Subject"}
            </h2>
            {editingSubjectId && (
              <button
                type="button"
                onClick={resetSubjectForm}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                Cancel edit
              </button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(async () => {
                const res = await saveCurriculumSubjectAction({
                  programCode: selectedProgramCode,
                  curriculumLabel: activeCurriculum?.label ?? undefined,
                  subject: {
                    id: editingSubjectId,
                    courseCode,
                    courseName,
                    yearLevel,
                    semesterType,
                    units: Number(units),
                    isAcademic,
                    specialization: specialization.trim() || null,
                    defaultCategory,
                  },
                });
                if (res.ok) resetSubjectForm();
                return res;
              });
            }}
            className="space-y-3.5"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Course Code
              </label>
              <input
                type="text"
                required
                value={courseCode}
                onChange={(e) => {
                  const val = e.target.value;
                  setCourseCode(val);
                  if (!editingSubjectId && val.trim()) {
                    setDefaultCategory(
                      inferCurriculumSubjectCategory(val, courseName)
                    );
                    if (/^NSTP\b/i.test(val.trim())) {
                      setIsAcademic(false);
                    }
                  }
                }}
                placeholder="e.g. IT 311"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Descriptive Title
              </label>
              <input
                type="text"
                required
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="e.g. Social and Professional Issues"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Year Level
                </label>
                <select
                  value={yearLevel}
                  onChange={(e) => setYearLevel(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {[1, 2, 3, 4, 5, 6].map((y) => (
                    <option key={y} value={y}>
                      Year {y}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Semester
                </label>
                <select
                  value={semesterType}
                  onChange={(e) =>
                    setSemesterType(e.target.value as GradeSemesterType)
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="1st">1st Semester</option>
                  <option value="2nd">2nd Semester</option>
                  <option value="midyear">Midyear</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Units
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="30"
                  required
                  value={units}
                  onChange={(e) => setUnits(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Default Category
                </label>
                <select
                  value={defaultCategory}
                  onChange={(e) =>
                    setDefaultCategory(e.target.value as ScheduleCategory)
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="major">Major</option>
                  <option value="minor">Minor / GenEd</option>
                  <option value="internship">Internship</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Specialization Track (optional)
              </label>
              {availableSpecializations.length > 0 ? (
                <select
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="">Core / All Tracks</option>
                  {availableSpecializations.map((spec) => (
                    <option key={spec} value={spec}>
                      {spec}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  placeholder="Leave blank for core, or enter track"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm uppercase"
                />
              )}
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isAcademic}
                onChange={(e) => setIsAcademic(e.target.checked)}
                className="h-4 w-4 rounded accent-rose-600"
              />
              Counts toward GWA (Academic subject — uncheck for NSTP)
            </label>

            <button
              type="submit"
              disabled={isPending}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold py-2.5 text-sm transition disabled:opacity-50 cursor-pointer"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              {editingSubjectId ? "Update Subject" : "Add Subject"}
            </button>
          </form>
        </div>

        {/* Right: Curriculum Subjects List */}
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-base">
                {activeProgramInfo
                  ? `${activeProgramInfo.program.code} Curriculum`
                  : `${selectedProgramCode} Curriculum`}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeCurriculum
                  ? `${activeCurriculum.subjects.length} subject${activeCurriculum.subjects.length === 1 ? "" : "s"}${activeCurriculum.label ? ` · ${activeCurriculum.label}` : ""}`
                  : "No curriculum submitted yet — Schedules & Grades fall back to manual typing."}
              </p>
            </div>

            {activeCurriculum && (
              <div className="relative w-full sm:w-64">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search code or title..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
                />
              </div>
            )}
          </div>

          {activeCurriculum && availableSpecializations.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {["ALL", "CORE", ...availableSpecializations].map((spec) => (
                <button
                  key={spec}
                  type="button"
                  onClick={() => setSpecFilter(spec)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    specFilter === spec
                      ? "bg-rose-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {spec === "ALL"
                    ? "All Tracks"
                    : spec === "CORE"
                      ? "Core Only"
                      : spec}
                </button>
              ))}
            </div>
          )}

          {!activeCurriculum || activeCurriculum.subjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
              <BookMarked className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                No curriculum submitted for {selectedProgramCode} yet
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Import a curriculum PDF/image or add subjects manually on the
                left. Once submitted, {selectedProgramCode} sections and
                students will get a searchable subject dropdown automatically.
              </p>
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition cursor-pointer"
              >
                <FileUp className="h-3.5 w-3.5" />
                Import PDF / Image
              </button>
            </div>
          ) : groupedSubjects.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No subjects match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="space-y-5 max-h-[68dvh] overflow-y-auto pr-1">
              {groupedSubjects.map((group) => {
                const coreList = group.subjects.filter(
                  (s) => !s.specialization
                );
                const byTrack = new Map<string, CurriculumSubject[]>();
                for (const s of group.subjects) {
                  if (!s.specialization) continue;
                  const t = s.specialization.toUpperCase();
                  const list = byTrack.get(t) ?? [];
                  list.push(s);
                  byTrack.set(t, list);
                }
                const hasSpecs = byTrack.size > 0;
                const trackBuckets: Array<{
                  key: string;
                  label: string;
                  isCore: boolean;
                  items: CurriculumSubject[];
                }> = [];
                if (coreList.length > 0) {
                  trackBuckets.push({
                    key: "CORE",
                    label: "Core / Common Subjects",
                    isCore: true,
                    items: coreList,
                  });
                }
                const orderedTracks = [
                  ...availableSpecializations.filter((t) => byTrack.has(t)),
                  ...Array.from(byTrack.keys()).filter(
                    (t) => !availableSpecializations.includes(t)
                  ),
                ];
                for (const t of orderedTracks) {
                  trackBuckets.push({
                    key: t,
                    label: `${t} Specialization`,
                    isCore: false,
                    items: byTrack.get(t)!,
                  });
                }

                return (
                  <div key={group.key} className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                      <span>{group.label}</span>
                      <span className="tabular-nums font-medium">
                        {group.subjects.length} subject
                        {group.subjects.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
                      {trackBuckets.map((bucket) => (
                        <div key={bucket.key} className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {hasSpecs && (
                            <div
                              className={`px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider ${
                                bucket.isCore
                                  ? "bg-slate-100/70 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300"
                                  : "bg-indigo-50/70 dark:bg-indigo-950/35 text-indigo-700 dark:text-indigo-300"
                              }`}
                            >
                              {bucket.label}{" "}
                              <span className="font-medium opacity-70 tabular-nums">
                                ({bucket.items.length})
                              </span>
                            </div>
                          )}
                          {bucket.items.map((subject) => {
                            const specNum = getSpecializationNumber(
                              subject.course_code,
                              subject.course_name
                            );
                            return (
                            <div
                              key={subject.id}
                              className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                                    {subject.course_code}
                                  </span>
                                  {subject.specialization && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-900 text-[10px] font-semibold">
                                      {subject.specialization}
                                    </span>
                                  )}
                                  {specNum !== null && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-violet-50 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 border border-violet-200/70 dark:border-violet-900 text-[10px] font-semibold">
                                      Spec {specNum}
                                    </span>
                                  )}
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${
                                      subject.default_category === "major"
                                        ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200/70 dark:border-rose-900"
                                        : subject.default_category === "minor"
                                          ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/70 dark:border-amber-900"
                                          : subject.default_category ===
                                              "internship"
                                            ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-900"
                                            : "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200/70 dark:border-sky-900"
                                    }`}
                                  >
                                    {subject.default_category === "major"
                                      ? "Major"
                                      : subject.default_category === "minor"
                                        ? "Minor"
                                        : subject.default_category ===
                                            "internship"
                                          ? "Internship"
                                          : "Other"}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-medium tabular-nums">
                                    {subject.units}{" "}
                                    {subject.units === 1 ? "unit" : "units"}
                                  </span>
                                  {!subject.is_academic && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-[10px] font-medium">
                                      Non-acad
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                                  {subject.course_name}
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => loadSubjectForEdit(subject)}
                                  aria-label={`Edit ${subject.course_code}`}
                                  className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingDeleteSubject(subject)
                                  }
                                  aria-label={`Delete ${subject.course_code}`}
                                  className="h-8 w-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* PDF/Image Import Modal */}
      <CurriculumImportModal
        open={importModalOpen}
        defaultProgramCode={selectedProgramCode}
        existingCurricula={curricula}
        isPending={isPending}
        runAction={runAction}
        onClose={() => setImportModalOpen(false)}
        onImported={(code) => {
          setSelectedProgramCode(code);
          setSpecFilter("ALL");
          setLabelDraft(null);
        }}
      />

      {/* Delete single subject confirm */}
      <ConfirmModal
        open={Boolean(pendingDeleteSubject)}
        title="Remove Subject?"
        description={
          pendingDeleteSubject
            ? `Remove "${pendingDeleteSubject.course_code} — ${pendingDeleteSubject.course_name}" from the ${selectedProgramCode} curriculum?`
            : ""
        }
        confirmLabel="Remove"
        variant="danger"
        isPending={isPending}
        onClose={() => setPendingDeleteSubject(null)}
        onConfirm={() => {
          if (!pendingDeleteSubject) return;
          const id = pendingDeleteSubject.id;
          setPendingDeleteSubject(null);
          runAction(() => deleteCurriculumSubjectAction(id));
        }}
      />

      {/* Delete entire curriculum confirm */}
      <ConfirmModal
        open={Boolean(pendingDeleteCurriculum)}
        title="Delete Curriculum?"
        description={
          pendingDeleteCurriculum
            ? `Delete the entire ${pendingDeleteCurriculum.program_code} curriculum (${pendingDeleteCurriculum.subjects.length} subjects)? Schedules and Grades for ${pendingDeleteCurriculum.program_code} will fall back to manual typing.`
            : ""
        }
        confirmLabel="Delete Curriculum"
        variant="danger"
        isPending={isPending}
        onClose={() => setPendingDeleteCurriculum(null)}
        onConfirm={() => {
          if (!pendingDeleteCurriculum) return;
          const id = pendingDeleteCurriculum.id;
          setPendingDeleteCurriculum(null);
          runAction(() => deleteCurriculumAction(id));
        }}
      />
    </div>
  );
}
