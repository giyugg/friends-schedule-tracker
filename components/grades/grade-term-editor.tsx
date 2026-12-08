"use client";

import { Lock, LockOpen, Plus, Save, Trash2 } from "lucide-react";
import { SubjectCombobox } from "@/components/ui/subject-combobox";
import {
  formatGwa,
  formatSemesterLabel,
  formatYearLevel,
  getGradeInfo,
  TRANSMUTATION_TABLE,
  type GradeStats,
} from "@/lib/grades-utils";
import type {
  GradeTermWithEntries,
  GradeValue,
  ProgramCurriculumWithSubjects,
} from "@/lib/types";
import {
  formatDateShort,
  gradeBadgeClasses,
  type DraftRow,
} from "./grades-view-helpers";

interface GradeTermEditorProps {
  activeTerm: GradeTermWithEntries;
  activeTermStats: GradeStats;
  activeDraft: { rows: DraftRow[]; dirty: boolean };
  curriculum?: ProgramCurriculumWithSubjects | null;
  specialization?: string | null;
  isPending: boolean;
  onRequestUnlock: () => void;
  onRequestDelete: () => void;
  onRowChange: (
    localId: string,
    patch: Partial<Omit<DraftRow, "localId">>
  ) => void;
  onAddRow: () => void;
  onRemoveRow: (localId: string) => void;
  onSaveEntries: (lockAfterSave: boolean) => void;
}

export function GradeTermEditor({
  activeTerm,
  activeTermStats,
  activeDraft,
  curriculum = null,
  specialization = null,
  isPending,
  onRequestUnlock,
  onRequestDelete,
  onRowChange,
  onAddRow,
  onRemoveRow,
  onSaveEntries,
}: GradeTermEditorProps) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
      {/* Term Header */}
      <div className="px-4 sm:px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold">
              AY {activeTerm.academic_year} —{" "}
              {formatSemesterLabel(activeTerm.semester_type)}
            </h2>
            <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {formatYearLevel(activeTerm.year_level)}
            </span>
            {activeTerm.is_locked ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <Lock className="h-3 w-3" />
                Locked (Read-Only)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <LockOpen className="h-3 w-3" />
                {activeDraft.dirty ? "Editing (Unsaved)" : "Unlocked"}
              </span>
            )}
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-x-3 gap-y-1 flex-wrap">
            <span>
              Term GWA:{" "}
              <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                {formatGwa(activeTermStats.rawGwa, 4)}
              </strong>
            </span>
            <span>•</span>
            <span>
              Academic Units:{" "}
              <strong className="text-slate-900 dark:text-slate-100">
                {activeTermStats.academicUnits}
              </strong>
              {activeTermStats.nonAcademicUnits > 0 && (
                <span> (+{activeTermStats.nonAcademicUnits} non-acad)</span>
              )}
            </span>
            {activeTerm.is_locked && activeTerm.locked_at && (
              <>
                <span>•</span>
                <span>Locked {formatDateShort(activeTerm.locked_at)}</span>
              </>
            )}
            {!activeTerm.is_locked && activeTerm.last_unlocked_at && (
              <>
                <span>•</span>
                <span>
                  Last unlocked {formatDateShort(activeTerm.last_unlocked_at)}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Locked Action Button */}
        {activeTerm.is_locked && (
          <button
            type="button"
            disabled={isPending}
            onClick={onRequestUnlock}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/80 transition cursor-pointer shrink-0"
          >
            <LockOpen className="h-3.5 w-3.5" />
            Change Grades
          </button>
        )}
      </div>

      {/* Body: Locked Read-Only vs Unlocked Editable */}
      {activeTerm.is_locked ? (
        activeTerm.entries.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No subjects recorded for this locked semester.
          </div>
        ) : (
          <>
            {/* Mobile Vertical-Only Subject Cards */}
            <div className="md:hidden max-h-[62dvh] overflow-y-auto overflow-x-hidden divide-y divide-slate-100 dark:divide-slate-800/80">
              {activeTerm.entries.map((entry) => {
                const info = getGradeInfo(entry.grade_value);
                return (
                  <div key={entry.id} className="p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                          {entry.course_code}
                        </span>
                        {entry.is_academic ? (
                          <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:text-slate-300">
                            Academic
                          </span>
                        ) : (
                          <span className="rounded-md bg-slate-100/60 dark:bg-slate-800/50 px-2 py-0.5 text-[10px] text-slate-400">
                            Excluded
                          </span>
                        )}
                      </div>
                      <span
                        className={`shrink-0 rounded-lg border px-2.5 py-0.5 text-xs font-bold tabular-nums ${gradeBadgeClasses(
                          entry.grade_value
                        )}`}
                      >
                        {entry.grade_value}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {entry.course_name || (
                        <span className="text-slate-400 italic">
                          No subject name entered
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="tabular-nums font-medium">
                        {entry.units} {entry.units === 1 ? "unit" : "units"}
                      </span>
                      <span>{info.description}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Tablet/Desktop Fixed-Column Table (Columns Non-Movable, Only Rows Scroll Vertically) */}
            <div className="hidden md:block max-h-[56dvh] overflow-y-auto overflow-x-hidden">
              <table className="w-full table-fixed text-left text-sm">
                <colgroup>
                  <col className="w-[16%]" />
                  <col className="w-[34%]" />
                  <col className="w-[10%]" />
                  <col className="w-[13%]" />
                  <col className="w-[11%]" />
                  <col className="w-[16%]" />
                </colgroup>
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="px-5 py-3 truncate">Course Code</th>
                    <th className="px-4 py-3 truncate">Subject Name</th>
                    <th className="px-4 py-3 text-right truncate">Units</th>
                    <th className="px-4 py-3 text-center truncate">GWA</th>
                    <th className="px-4 py-3 text-center truncate">Grade</th>
                    <th className="px-5 py-3 truncate">Transmutation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {activeTerm.entries.map((entry) => {
                    const info = getGradeInfo(entry.grade_value);
                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td
                          title={entry.course_code}
                          className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100 truncate"
                        >
                          {entry.course_code}
                        </td>
                        <td
                          title={entry.course_name || undefined}
                          className="px-4 py-3 text-slate-600 dark:text-slate-300 truncate"
                        >
                          {entry.course_name || (
                            <span className="text-slate-400 italic">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium">
                          {entry.units}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {entry.is_academic ? (
                            <span className="inline-block rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                              Academic
                            </span>
                          ) : (
                            <span className="inline-block rounded-md bg-slate-100/60 dark:bg-slate-800/50 px-2 py-0.5 text-[11px] text-slate-400">
                              Excluded
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-block rounded-lg border px-2.5 py-0.5 text-xs font-bold tabular-nums ${gradeBadgeClasses(
                              entry.grade_value
                            )}`}
                          >
                            {entry.grade_value}
                          </span>
                        </td>
                        <td
                          title={info.description}
                          className="px-5 py-3 text-xs text-slate-500 dark:text-slate-400 truncate"
                        >
                          {info.description}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : (
        <div>
          {/* Mobile Vertical-Only Editable Subject Cards */}
          <div className="md:hidden max-h-[62dvh] overflow-y-auto overflow-x-hidden p-3.5 space-y-3">
            {activeDraft.rows.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No subjects in this draft yet. Tap{" "}
                <strong>Add Subject</strong> below to add one.
              </div>
            ) : (
              activeDraft.rows.map((row, idx) => (
                <div
                  key={row.localId}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Subject #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveRow(row.localId)}
                      aria-label={`Remove subject ${idx + 1}`}
                      className="h-9 w-9 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 inline-flex items-center justify-center transition cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Course Code
                      </label>
                      <SubjectCombobox
                        curriculum={curriculum}
                        specialization={specialization}
                        prioritizeYearLevel={activeTerm.year_level}
                        prioritizeSemesterType={activeTerm.semester_type}
                        value={row.courseCode}
                        placeholder="e.g. IT 201"
                        compact
                        onChangeValue={(next) =>
                          onRowChange(row.localId, { courseCode: next })
                        }
                        onSelectSubject={(subject) =>
                          onRowChange(row.localId, {
                            courseCode: subject.course_code,
                            courseName: subject.course_name,
                            units: String(subject.units),
                            isAcademic: subject.is_academic,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Units
                      </label>
                      <input
                        type="number"
                        min="0.5"
                        max="30"
                        step="0.5"
                        value={row.units}
                        onChange={(e) =>
                          onRowChange(row.localId, {
                            units: e.target.value,
                          })
                        }
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-base tabular-nums outline-none focus:border-rose-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Subject Name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Data Structures"
                      value={row.courseName}
                      onChange={(e) =>
                        onRowChange(row.localId, {
                          courseName: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-base outline-none focus:border-rose-400"
                    />
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Grade
                      </label>
                      <select
                        aria-label="Grade value"
                        value={row.gradeValue}
                        onChange={(e) =>
                          onRowChange(row.localId, {
                            gradeValue: e.target.value as GradeValue,
                          })
                        }
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-base font-semibold outline-none focus:border-rose-400 cursor-pointer"
                      >
                        {TRANSMUTATION_TABLE.map((opt) => (
                          <option key={opt.grade} value={opt.grade}>
                            {opt.grade} — {opt.description}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="flex items-center justify-between rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                      <span>Include in academic GWA</span>
                      <input
                        type="checkbox"
                        checked={row.isAcademic}
                        onChange={(e) =>
                          onRowChange(row.localId, {
                            isAcademic: e.target.checked,
                          })
                        }
                        className="h-4 w-4 accent-slate-900 dark:accent-white cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Tablet/Desktop Fixed-Column Editable Table (Columns Non-Movable, Only Rows Scroll Vertically) */}
          <div className="hidden md:block max-h-[56dvh] overflow-y-auto overflow-x-hidden">
            <table className="w-full table-fixed text-left text-sm">
              <colgroup>
                <col className="w-[18%]" />
                <col className="w-[32%]" />
                <col className="w-[11%]" />
                <col className="w-[23%]" />
                <col className="w-[10%]" />
                <col className="w-[6%]" />
              </colgroup>
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 truncate">Course Code</th>
                  <th className="px-3 py-3 truncate">Subject Name</th>
                  <th className="px-3 py-3 truncate">Units</th>
                  <th className="px-3 py-3 truncate">Grade</th>
                  <th
                    className="px-3 py-3 text-center truncate"
                    title="Uncheck for non-academic subjects like NSTP or PE if excluded from GWA"
                  >
                    In GWA
                  </th>
                  <th className="px-2 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {activeDraft.rows.map((row) => (
                  <tr key={row.localId}>
                    <td className="px-4 py-2.5">
                      <SubjectCombobox
                        curriculum={curriculum}
                        specialization={specialization}
                        prioritizeYearLevel={activeTerm.year_level}
                        prioritizeSemesterType={activeTerm.semester_type}
                        value={row.courseCode}
                        placeholder="e.g. IT 201"
                        compact
                        onChangeValue={(next) =>
                          onRowChange(row.localId, { courseCode: next })
                        }
                        onSelectSubject={(subject) =>
                          onRowChange(row.localId, {
                            courseCode: subject.course_code,
                            courseName: subject.course_name,
                            units: String(subject.units),
                            isAcademic: subject.is_academic,
                          })
                        }
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        placeholder="e.g. Data Structures"
                        value={row.courseName}
                        onChange={(e) =>
                          onRowChange(row.localId, {
                            courseName: e.target.value,
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs outline-none focus:border-rose-400"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min="0.5"
                        max="30"
                        step="0.5"
                        value={row.units}
                        onChange={(e) =>
                          onRowChange(row.localId, {
                            units: e.target.value,
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums outline-none focus:border-rose-400"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        aria-label="Grade value"
                        value={row.gradeValue}
                        onChange={(e) =>
                          onRowChange(row.localId, {
                            gradeValue: e.target.value as GradeValue,
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-rose-400 cursor-pointer"
                      >
                        {TRANSMUTATION_TABLE.map((opt) => (
                          <option key={opt.grade} value={opt.grade}>
                            {opt.grade} — {opt.description}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        aria-label="Include in academic GWA"
                        checked={row.isAcademic}
                        onChange={(e) =>
                          onRowChange(row.localId, {
                            isAcademic: e.target.checked,
                          })
                        }
                        className="h-4 w-4 accent-slate-900 dark:accent-white cursor-pointer"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => onRemoveRow(row.localId)}
                        title="Remove subject"
                        className="h-8 w-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 inline-flex items-center justify-center transition cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Editor Footer Actions */}
          <div className="px-4 sm:px-5 py-3.5 bg-slate-50/70 dark:bg-slate-950/40 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <button
                type="button"
                onClick={onAddRow}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Subject
              </button>

              <button
                type="button"
                disabled={isPending}
                onClick={onRequestDelete}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 px-3 py-2.5 sm:py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Semester
              </button>
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => onSaveEntries(false)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                Save Draft
              </button>

              <button
                type="button"
                disabled={isPending}
                onClick={() => onSaveEntries(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 px-4 py-2.5 sm:py-2 text-xs font-semibold hover:opacity-90 transition cursor-pointer disabled:opacity-50"
              >
                <Lock className="h-3.5 w-3.5" />
                Save &amp; Lock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
