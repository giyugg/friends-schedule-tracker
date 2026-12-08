"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookMarked, Check, ChevronDown, Keyboard, Search } from "lucide-react";
import {
  filterAndGroupCurriculumSubjects,
  getSpecializationNumber,
  normalizeCourseCodeKey,
} from "@/lib/curriculum-utils";
import type {
  CurriculumSubject,
  GradeSemesterType,
  ProgramCurriculumWithSubjects,
} from "@/lib/types";

interface SubjectComboboxProps {
  curriculum: ProgramCurriculumWithSubjects | null;
  programCode?: string | null;
  specialization?: string | null;
  prioritizeYearLevel?: number | null;
  prioritizeSemesterType?: GradeSemesterType | null;
  value: string;
  onChangeValue: (nextCode: string) => void;
  onSelectSubject: (subject: CurriculumSubject) => void;
  placeholder?: string;
  required?: boolean;
  compact?: boolean;
  showFallbackHint?: boolean;
}

export function SubjectCombobox({
  curriculum,
  programCode,
  specialization,
  prioritizeYearLevel,
  prioritizeSemesterType,
  value,
  onChangeValue,
  onSelectSubject,
  placeholder = "e.g. IT 311",
  required = false,
  compact = false,
  showFallbackHint = false,
}: SubjectComboboxProps) {
  const hasCurriculum = Boolean(curriculum && curriculum.subjects.length > 0);
  const [manualMode, setManualMode] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [menuRect, setMenuRect] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const matchedSubject = useMemo(() => {
    if (!curriculum || !value.trim()) return null;
    const key = normalizeCourseCodeKey(value);
    return (
      curriculum.subjects.find(
        (s) => normalizeCourseCodeKey(s.course_code) === key
      ) ?? null
    );
  }, [curriculum, value]);

  const groups = useMemo(() => {
    if (!curriculum) return [];
    return filterAndGroupCurriculumSubjects(curriculum.subjects, {
      query,
      specialization,
      prioritizeYearLevel,
      prioritizeSemesterType,
    });
  }, [
    curriculum,
    query,
    specialization,
    prioritizeYearLevel,
    prioritizeSemesterType,
  ]);

  // Reposition portal menu whenever open or scrolling/resizing
  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward = spaceBelow < 280 && rect.top > 280;
      const minWidth = Math.max(rect.width, 320);
      const maxLeft = window.innerWidth - minWidth - 12;
      setMenuRect({
        top: openUpward ? rect.top - 6 : rect.bottom + 6,
        left: Math.max(12, Math.min(rect.left, maxLeft)),
        width: Math.min(minWidth, window.innerWidth - 24),
        openUpward,
      });
    };

    updatePosition();
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 10);

    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // Fallback to plain text input if no curriculum exists or user chose manual mode
  if (!hasCurriculum || manualMode) {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            required={required}
            value={value}
            onChange={(e) => onChangeValue(e.target.value)}
            placeholder={placeholder}
            className={
              compact
                ? "w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium outline-none focus:border-rose-400"
                : "w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-base sm:text-sm"
            }
          />
          {hasCurriculum && manualMode && (
            <button
              type="button"
              onClick={() => {
                setManualMode(false);
                setOpen(true);
              }}
              title="Switch back to curriculum dropdown"
              className={`shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer ${
                compact ? "px-2 py-1.5 text-[11px]" : "px-2.5 py-2 text-xs"
              } font-semibold`}
            >
              <BookMarked className="h-3.5 w-3.5 text-rose-500" />
              {!compact && <span>List</span>}
            </button>
          )}
        </div>
        {!hasCurriculum && showFallbackHint && (
          <p className="text-[11px] text-slate-400">
            {programCode
              ? `No curriculum submitted for ${programCode} yet — typing manually.`
              : "No program assigned to this section — typing manually."}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      {/* Hidden input to keep native HTML required validation working in forms */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden
          required
          value={value}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setQuery("");
          setOpen((v) => !v);
        }}
        className={`w-full text-left flex items-center justify-between gap-2 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-600 transition cursor-pointer ${
          compact
            ? "rounded-lg px-2.5 py-1.5 text-xs"
            : "rounded-xl px-3 py-2 text-sm"
        }`}
      >
        <span className="truncate flex-1 min-w-0">
          {value.trim() ? (
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {value}
              </span>
              {!compact && matchedSubject && (
                <span className="text-slate-500 dark:text-slate-400 truncate">
                  — {matchedSubject.course_name}
                </span>
              )}
            </span>
          ) : (
            <span className="text-slate-400">
              {compact ? "Select subject..." : `Select ${curriculum!.program_code} subject...`}
            </span>
          )}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
      </button>

      {open &&
        menuRect &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: menuRect.openUpward ? undefined : menuRect.top,
              bottom: menuRect.openUpward
                ? window.innerHeight - menuRect.top
                : undefined,
              left: menuRect.left,
              width: menuRect.width,
            }}
            className="z-[70] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-80"
          >
            {/* Search bar */}
            <div className="p-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 bg-slate-50/80 dark:bg-slate-950/60">
              <Search className="h-3.5 w-3.5 text-slate-400 shrink-0 ml-1" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search code or subject title..."
                className="w-full bg-transparent text-xs outline-none text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
            </div>

            {/* Grouped Subject List */}
            <div className="flex-1 overflow-y-auto p-1.5 space-y-2">
              {groups.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-500">
                  No matching subjects in {curriculum!.program_code}.
                </div>
              ) : (
                groups.map((group) => (
                  <div key={group.key}>
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 sticky top-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs">
                      {group.label}
                    </div>
                    <div className="space-y-0.5">
                      {group.subjects.map((subject) => {
                        const isSelected =
                          normalizeCourseCodeKey(value) ===
                          normalizeCourseCodeKey(subject.course_code);
                        const specNum = getSpecializationNumber(
                          subject.course_code,
                          subject.course_name
                        );
                        return (
                          <button
                            key={subject.id}
                            type="button"
                            onClick={() => {
                              onSelectSubject(subject);
                              setOpen(false);
                            }}
                            className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-start justify-between gap-2 transition cursor-pointer ${
                              isSelected
                                ? "bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-100"
                                : "hover:bg-slate-100 dark:hover:bg-slate-800/80"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-slate-900 dark:text-slate-100">
                                  {subject.course_code}
                                </span>
                                {subject.specialization && (
                                  <span className="px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                                    {subject.specialization}
                                  </span>
                                )}
                                {specNum !== null && (
                                  <span className="px-1.5 py-0.2 rounded bg-violet-50 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 text-[10px] font-semibold">
                                    Spec {specNum}
                                  </span>
                                )}
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[10px] font-semibold ${
                                    subject.default_category === "major"
                                      ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                                      : subject.default_category === "minor"
                                        ? "bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                                        : subject.default_category ===
                                            "internship"
                                          ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                                          : "bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300"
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
                                <span className="text-[10px] text-slate-400 tabular-nums">
                                  {subject.units}u
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                                {subject.course_name}
                              </div>
                            </div>
                            {isSelected && (
                              <Check className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Escape hatch: Custom / Type manually */}
            <div className="p-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setManualMode(true);
                  if (query.trim() && !value.trim()) {
                    onChangeValue(query.trim());
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center gap-1.5 transition cursor-pointer"
              >
                <Keyboard className="h-3.5 w-3.5 text-slate-400" />
                Custom / Type manually...
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
