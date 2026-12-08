"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileUp,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { bulkSaveCurriculumAction } from "@/app/actions/admin/curricula";
import type { ActionResult } from "@/app/actions/admin/types";
import { COLLEGES, getProgramEntryByCode } from "@/lib/academic-catalog";
import {
  extractCurriculumFromFile,
  type CurriculumExtractionProgress,
} from "@/lib/curriculum-import-extractor";
import {
  validateCurriculumDrafts,
  type ParsedCurriculumSubjectDraft,
} from "@/lib/curriculum-import-parser";
import {
  formatCurriculumTermLabel,
  inferCurriculumSubjectCategory,
} from "@/lib/curriculum-utils";
import type {
  GradeSemesterType,
  ProgramCurriculumWithSubjects,
  ScheduleCategory,
} from "@/lib/types";

interface CurriculumImportModalProps {
  open: boolean;
  defaultProgramCode: string;
  existingCurricula: ProgramCurriculumWithSubjects[];
  isPending: boolean;
  runAction: (fn: () => Promise<ActionResult>) => void;
  onClose: () => void;
  onImported: (programCode: string) => void;
}

export function CurriculumImportModal({
  open,
  defaultProgramCode,
  existingCurricula,
  isPending,
  runAction,
  onClose,
  onImported,
}: CurriculumImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [progress, setProgress] =
    useState<CurriculumExtractionProgress | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [programCodeOverride, setProgramCodeOverride] = useState<string | null>(
    null
  );
  const programCode = programCodeOverride ?? (defaultProgramCode || "BSIT");
  const [label, setLabel] = useState("");
  const [importMode, setImportMode] = useState<"replace" | "merge">("replace");
  const [drafts, setDrafts] = useState<ParsedCurriculumSubjectDraft[]>([]);
  const [hasExtracted, setHasExtracted] = useState(false);
  const [electiveTablesFound, setElectiveTablesFound] = useState(0);
  const [parserWarnings, setParserWarnings] = useState<string[]>([]);
  const [showRawText, setShowRawText] = useState(false);
  const [rawText, setRawText] = useState("");
  const [selectedTermFilter, setSelectedTermFilter] = useState<string>("ALL");
  const [selectedTrackFilter, setSelectedTrackFilter] = useState<string>("ALL");
  const [collapsedTerms, setCollapsedTerms] = useState<Record<string, boolean>>(
    {}
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isPending && !isExtracting) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isPending, isExtracting, onClose]);

  const resetAll = () => {
    setFileName(null);
    setIsDragging(false);
    setIsExtracting(false);
    setProgress(null);
    setExtractError(null);
    setSaveError(null);
    setProgramCodeOverride(null);
    setLabel("");
    setImportMode("replace");
    setDrafts([]);
    setHasExtracted(false);
    setElectiveTablesFound(0);
    setParserWarnings([]);
    setShowRawText(false);
    setRawText("");
    setSelectedTermFilter("ALL");
    setSelectedTrackFilter("ALL");
    setCollapsedTerms({});
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const existingForProgram = useMemo(
    () =>
      existingCurricula.find(
        (c) => c.program_code.toUpperCase() === programCode.toUpperCase()
      ) ?? null,
    [existingCurricula, programCode]
  );

  const validation = useMemo(
    () => validateCurriculumDrafts(drafts),
    [drafts]
  );

  const trackOptions = useMemo(() => {
    const set = new Set<string>(
      getProgramEntryByCode(programCode)?.program.commonSpecializations ?? []
    );
    for (const d of drafts) {
      if (d.specialization?.trim()) {
        set.add(d.specialization.trim().toUpperCase());
      }
    }
    return Array.from(set);
  }, [programCode, drafts]);

  const filteredByTrackDrafts = useMemo(() => {
    if (selectedTrackFilter === "ALL") return drafts;
    if (selectedTrackFilter === "CORE") {
      return drafts.filter((d) => !d.specialization);
    }
    return drafts.filter(
      (d) =>
        d.specialization?.toUpperCase() === selectedTrackFilter.toUpperCase()
    );
  }, [drafts, selectedTrackFilter]);

  const groupedDrafts = useMemo(() => {
    const semOrder: Record<GradeSemesterType, number> = {
      "1st": 1,
      "2nd": 2,
      midyear: 3,
    };
    const map = new Map<
      string,
      {
        key: string;
        yearLevel: number;
        semesterType: GradeSemesterType;
        label: string;
        rows: ParsedCurriculumSubjectDraft[];
        trackSections: Array<{
          trackKey: string;
          trackLabel: string;
          isCore: boolean;
          rows: ParsedCurriculumSubjectDraft[];
        }>;
        hasSpecializations: boolean;
        academicUnits: number;
        nonAcademicUnits: number;
        errorCount: number;
        warningCount: number;
      }
    >();

    for (const row of filteredByTrackDrafts) {
      const key = `${row.yearLevel}-${row.semesterType}`;
      let group = map.get(key);
      if (!group) {
        group = {
          key,
          yearLevel: row.yearLevel,
          semesterType: row.semesterType,
          label: formatCurriculumTermLabel(row.yearLevel, row.semesterType),
          rows: [],
          trackSections: [],
          hasSpecializations: false,
          academicUnits: 0,
          nonAcademicUnits: 0,
          errorCount: 0,
          warningCount: 0,
        };
        map.set(key, group);
      }
      group.rows.push(row);
      const u = Number.isFinite(row.units) ? row.units : 0;
      if (row.isAcademic) group.academicUnits += u;
      else group.nonAcademicUnits += u;
      const issue = validation.issuesByTempId[row.tempId];
      if (issue) {
        group.errorCount += issue.errors.length;
        group.warningCount += issue.warnings.length;
      }
    }

    // Partition each term's rows into Core + separate Specialization Track sections
    for (const group of map.values()) {
      const coreRows = group.rows.filter((r) => !r.specialization);
      const byTrack = new Map<string, ParsedCurriculumSubjectDraft[]>();
      for (const r of group.rows) {
        if (!r.specialization) continue;
        const t = r.specialization.trim().toUpperCase();
        const list = byTrack.get(t) ?? [];
        list.push(r);
        byTrack.set(t, list);
      }
      group.hasSpecializations = byTrack.size > 0;

      const sections: typeof group.trackSections = [];
      if (coreRows.length > 0) {
        sections.push({
          trackKey: "CORE",
          trackLabel: "Core / Common Subjects",
          isCore: true,
          rows: coreRows,
        });
      }
      const orderedTracks = [
        ...trackOptions.filter((t) => byTrack.has(t)),
        ...Array.from(byTrack.keys()).filter((t) => !trackOptions.includes(t)),
      ];
      for (const track of orderedTracks) {
        const rows = byTrack.get(track);
        if (rows && rows.length > 0) {
          sections.push({
            trackKey: track,
            trackLabel: `${track} Specialization`,
            isCore: false,
            rows,
          });
        }
      }
      group.trackSections = sections;
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.yearLevel !== b.yearLevel) return a.yearLevel - b.yearLevel;
      return semOrder[a.semesterType] - semOrder[b.semesterType];
    });
  }, [filteredByTrackDrafts, validation, trackOptions]);

  const visibleGroups = useMemo(
    () =>
      selectedTermFilter === "ALL"
        ? groupedDrafts
        : groupedDrafts.filter((g) => g.key === selectedTermFilter),
    [groupedDrafts, selectedTermFilter]
  );

  const handleFile = async (file: File) => {
    setFileName(file.name);
    setExtractError(null);
    setSaveError(null);
    setIsExtracting(true);
    setProgress({ stage: "Reading document...", percent: 10 });

    try {
      const { pages, result } = await extractCurriculumFromFile(
        file,
        (next) => setProgress(next)
      );

      if (result.detectedProgramCode) {
        setProgramCodeOverride(result.detectedProgramCode);
      }
      if (result.detectedLabel) {
        setLabel(result.detectedLabel);
      }
      setDrafts(result.subjects);
      setElectiveTablesFound(result.electiveTablesFound);
      setParserWarnings(result.warnings);
      setRawText(
        pages
          .map((p) => `--- Page ${p.pageNumber} (${p.engine}) ---\n${p.rawText}`)
          .join("\n\n")
      );
      setHasExtracted(true);
    } catch (err) {
      setExtractError(
        err instanceof Error
          ? err.message
          : "Could not extract curriculum from this file."
      );
    } finally {
      setIsExtracting(false);
      setProgress(null);
    }
  };

  const updateDraft = (
    tempId: string,
    patch: Partial<ParsedCurriculumSubjectDraft>
  ) => {
    setDrafts((prev) =>
      prev.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d))
    );
  };

  const removeDraft = (tempId: string) => {
    setDrafts((prev) => prev.filter((d) => d.tempId !== tempId));
  };

  const addBlankDraft = (
    yearLevel = 1,
    semesterType: GradeSemesterType = "1st"
  ) => {
    setDrafts((prev) => [
      ...prev,
      {
        tempId: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        courseCode: "",
        courseName: "",
        yearLevel,
        semesterType,
        units: 3,
        isAcademic: true,
        specialization: null,
        defaultCategory: "major",
      },
    ]);
  };

  const toggleTermCollapse = (key: string) => {
    setCollapsedTerms((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = () => {
    setSaveError(null);
    if (!programCode) {
      setSaveError("Please select a target academic program.");
      return;
    }
    if (drafts.length === 0) {
      setSaveError("Add at least one subject before saving.");
      return;
    }
    if (validation.errorCount > 0) {
      setSaveError(
        `Please fix ${validation.errorCount} validation error${validation.errorCount === 1 ? "" : "s"} before saving.`
      );
      return;
    }

    runAction(async () => {
      const res = await bulkSaveCurriculumAction({
        programCode,
        label,
        mode: existingForProgram ? importMode : "replace",
        subjects: drafts.map((d, idx) => ({
          courseCode: d.courseCode,
          courseName: d.courseName,
          yearLevel: d.yearLevel,
          semesterType: d.semesterType,
          units: d.units,
          isAcademic: d.isAcademic,
          specialization: d.specialization,
          defaultCategory: d.defaultCategory,
          displayOrder: idx,
        })),
      });
      if (res.ok) {
        const savedProgram = programCode;
        resetAll();
        onImported(savedProgram);
        onClose();
      } else {
        setSaveError(res.error ?? "Failed to save curriculum.");
      }
      return res;
    });
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={() => {
        if (!isPending && !isExtracting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-6xl max-h-[92dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <FileUp className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-base truncate">
                Import Program Curriculum (PDF / Image)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Upload a curriculum prospectus PDF or image to extract subjects,
                units, and specialization electives.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasExtracted && (
              <button
                type="button"
                disabled={isPending || isExtracting}
                onClick={resetAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Upload Another
              </button>
            )}
            <button
              type="button"
              disabled={isPending || isExtracting}
              onClick={onClose}
              aria-label="Close modal"
              className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!hasExtracted ? (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleFile(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-2xl border-2 border-dashed p-10 text-center transition cursor-pointer ${
                  isDragging
                    ? "border-rose-500 bg-rose-50/60 dark:bg-rose-950/30"
                    : "border-slate-300 dark:border-slate-700 hover:border-rose-400 bg-slate-50/70 dark:bg-slate-950/50"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFile(file);
                  }}
                />
                {isExtracting ? (
                  <div className="space-y-3 max-w-md mx-auto">
                    <Loader2 className="h-9 w-9 animate-spin text-rose-500 mx-auto" />
                    <div className="text-sm font-semibold">
                      {progress?.stage ?? "Extracting curriculum..."}
                    </div>
                    {progress && (
                      <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-rose-500 transition-all duration-200"
                          style={{ width: `${progress.percent}%` }}
                        />
                      </div>
                    )}
                    <p className="text-xs text-slate-500">{fileName}</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <FileUp className="h-10 w-10 text-rose-500 mx-auto" />
                    <div className="text-sm font-semibold">
                      Drop a curriculum PDF or image here, or click to browse
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Supports multi-page BulSU prospectus PDFs (digital text or
                      scanned images). Automatically maps Specialization 1–7
                      elective tables.
                    </p>
                  </div>
                )}
              </div>

              {extractError && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {extractError}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Target Program & Meta Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    Academic Program
                  </label>
                  <select
                    value={programCode}
                    onChange={(e) => setProgramCodeOverride(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  >
                    {COLLEGES.map((college) => (
                      <optgroup
                        key={college.code}
                        label={`${college.code} — ${college.name}`}
                      >
                        {college.programs.map((prog) => (
                          <option key={prog.code} value={prog.code}>
                            {prog.code} — {prog.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    Reference Label (optional)
                  </label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="e.g. Implemented 2023-2024"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    Save Mode
                  </label>
                  <select
                    value={existingForProgram ? importMode : "replace"}
                    disabled={!existingForProgram}
                    onChange={(e) =>
                      setImportMode(e.target.value as "replace" | "merge")
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm disabled:opacity-60"
                  >
                    <option value="replace">
                      {existingForProgram
                        ? "Replace existing subjects"
                        : "Create new curriculum"}
                    </option>
                    {existingForProgram && (
                      <option value="merge">
                        Merge / update by course code
                      </option>
                    )}
                  </select>
                </div>
              </div>

              {/* Extraction summary banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 font-semibold">
                    <Sparkles className="h-3.5 w-3.5" />
                    {drafts.length} subjects extracted
                  </span>
                  {electiveTablesFound > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-900 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {electiveTablesFound} specialization elective table
                      {electiveTablesFound === 1 ? "" : "s"} mapped
                    </span>
                  )}
                  {validation.errorCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 font-semibold">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {validation.errorCount} error
                      {validation.errorCount === 1 ? "" : "s"}
                    </span>
                  )}
                  {validation.warningCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900 font-medium">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {validation.warningCount} warning
                      {validation.warningCount === 1 ? "" : "s"}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    {showRawText ? "Hide raw text" : "Show raw text"}
                  </button>
                  <button
                    type="button"
                    onClick={() => addBlankDraft()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Row
                  </button>
                </div>
              </div>

              {parserWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                  {parserWarnings.join(" ")}
                </div>
              )}

              {showRawText && (
                <pre className="max-h-48 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 p-3 text-[11px] whitespace-pre-wrap">
                  {rawText}
                </pre>
              )}

              {saveError && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {saveError}
                </div>
              )}

              {/* Year & Semester + Track Quick Filter Pills */}
              {(groupedDrafts.length > 1 || trackOptions.length > 0) && (
                <div className="space-y-2">
                  {groupedDrafts.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                        Term:
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedTermFilter("ALL")}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          selectedTermFilter === "ALL"
                            ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                        }`}
                      >
                        All Terms ({filteredByTrackDrafts.length})
                      </button>
                      {groupedDrafts.map((group) => {
                        const isSelected = selectedTermFilter === group.key;
                        return (
                          <button
                            key={group.key}
                            type="button"
                            onClick={() => setSelectedTermFilter(group.key)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                              isSelected
                                ? "bg-rose-600 text-white"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                            }`}
                          >
                            <span>
                              {group.yearLevel === 1
                                ? "1st"
                                : group.yearLevel === 2
                                  ? "2nd"
                                  : group.yearLevel === 3
                                    ? "3rd"
                                    : `${group.yearLevel}th`}{" "}
                              Yr{" "}
                              {group.semesterType === "1st"
                                ? "1st Sem"
                                : group.semesterType === "2nd"
                                  ? "2nd Sem"
                                  : "Midyear"}
                            </span>
                            <span className="opacity-75 tabular-nums">
                              ({group.rows.length})
                            </span>
                            {group.errorCount > 0 && (
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {trackOptions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                        Track:
                      </span>
                      {["ALL", "CORE", ...trackOptions].map((track) => (
                        <button
                          key={track}
                          type="button"
                          onClick={() => setSelectedTrackFilter(track)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                            selectedTrackFilter === track
                              ? "bg-indigo-600 text-white"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                          }`}
                        >
                          {track === "ALL"
                            ? "All Tracks"
                            : track === "CORE"
                              ? "Core Only"
                              : track}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Separated Editable Tables per Year & Semester */}
              <div className="space-y-4">
                {visibleGroups.map((group) => {
                  const isCollapsed = Boolean(collapsedTerms[group.key]);
                  return (
                    <div
                      key={group.key}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900"
                    >
                      {/* Term Header */}
                      <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleTermCollapse(group.key)}
                          className="flex items-center gap-2 text-left cursor-pointer"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="h-4 w-4 text-slate-400" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-slate-400" />
                          )}
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                            {group.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                            {group.rows.length}{" "}
                            {group.rows.length === 1 ? "subject" : "subjects"}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {group.academicUnits}u
                            {group.nonAcademicUnits > 0
                              ? ` (+${group.nonAcademicUnits} non-acad)`
                              : ""}
                          </span>
                          {group.errorCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                              {group.errorCount} error
                              {group.errorCount === 1 ? "" : "s"}
                            </span>
                          )}
                          {group.warningCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                              {group.warningCount} warn
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (isCollapsed) toggleTermCollapse(group.key);
                            addBlankDraft(group.yearLevel, group.semesterType);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          Add to Term
                        </button>
                      </div>

                      {!isCollapsed && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50/50 dark:bg-slate-950/50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200/80 dark:border-slate-800">
                              <tr>
                                <th className="px-2.5 py-2 w-28">Code</th>
                                <th className="px-2.5 py-2 min-w-56">
                                  Descriptive Title
                                </th>
                                <th className="px-2 py-2 w-20">Year</th>
                                <th className="px-2 py-2 w-24">Sem</th>
                                <th className="px-2 py-2 w-16">Units</th>
                                <th className="px-2 py-2 w-20">Track</th>
                                <th className="px-2 py-2 w-24">Category</th>
                                <th className="px-2 py-2 w-16 text-center">
                                  Acad
                                </th>
                                <th className="px-2 py-2 w-10"></th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                              {group.trackSections.map((section) => (
                                <Fragment key={section.trackKey}>
                                  {group.hasSpecializations && (
                                    <tr
                                      className={
                                        section.isCore
                                          ? "bg-slate-100/70 dark:bg-slate-800/50"
                                          : "bg-indigo-50/70 dark:bg-indigo-950/35"
                                      }
                                    >
                                      <td
                                        colSpan={9}
                                        className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
                                      >
                                        <span
                                          className={
                                            section.isCore
                                              ? ""
                                              : "text-indigo-700 dark:text-indigo-300"
                                          }
                                        >
                                          {section.trackLabel}
                                        </span>
                                        <span className="ml-2 font-medium opacity-70 tabular-nums">
                                          ({section.rows.length})
                                        </span>
                                      </td>
                                    </tr>
                                  )}
                                  {section.rows.map((row) => {
                                    const issue =
                                      validation.issuesByTempId[row.tempId];
                                    const hasError =
                                      (issue?.errors.length ?? 0) > 0;
                                    const hasWarn =
                                      (issue?.warnings.length ?? 0) > 0;
                                    return (
                                      <tr
                                        key={row.tempId}
                                        className={
                                          hasError
                                            ? "bg-rose-50/60 dark:bg-rose-950/20"
                                            : hasWarn
                                              ? "bg-amber-50/40 dark:bg-amber-950/15"
                                              : ""
                                        }
                                      >
                                        <td className="px-2 py-1.5 align-top">
                                          <input
                                            type="text"
                                            value={row.courseCode}
                                            onChange={(e) => {
                                              const nextCode = e.target.value;
                                              updateDraft(row.tempId, {
                                                courseCode: nextCode,
                                                defaultCategory:
                                                  inferCurriculumSubjectCategory(
                                                    nextCode,
                                                    row.courseName
                                                  ),
                                              });
                                            }}
                                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs font-semibold"
                                          />
                                        </td>
                                        <td className="px-2 py-1.5 align-top">
                                          <input
                                            type="text"
                                            value={row.courseName}
                                            onChange={(e) =>
                                              updateDraft(row.tempId, {
                                                courseName: e.target.value,
                                              })
                                            }
                                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                                          />
                                          {issue && (
                                            <div className="mt-1 space-y-0.5 text-[11px]">
                                              {issue.errors.map((err, i) => (
                                                <div
                                                  key={i}
                                                  className="text-rose-600 dark:text-rose-400"
                                                >
                                                  {err}
                                                </div>
                                              ))}
                                              {issue.warnings.map((w, i) => (
                                                <div
                                                  key={i}
                                                  className="text-amber-600 dark:text-amber-400"
                                                >
                                                  {w}
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </td>
                                        <td className="px-1.5 py-1.5 align-top">
                                          <select
                                            value={row.yearLevel}
                                            onChange={(e) =>
                                              updateDraft(row.tempId, {
                                                yearLevel: Number(
                                                  e.target.value
                                                ),
                                              })
                                            }
                                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-xs"
                                          >
                                            {[1, 2, 3, 4, 5, 6].map((y) => (
                                              <option key={y} value={y}>
                                                Yr {y}
                                              </option>
                                            ))}
                                          </select>
                                        </td>
                                        <td className="px-1.5 py-1.5 align-top">
                                          <select
                                            value={row.semesterType}
                                            onChange={(e) =>
                                              updateDraft(row.tempId, {
                                                semesterType: e.target
                                                  .value as GradeSemesterType,
                                              })
                                            }
                                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-xs"
                                          >
                                            <option value="1st">1st</option>
                                            <option value="2nd">2nd</option>
                                            <option value="midyear">
                                              Midyear
                                            </option>
                                          </select>
                                        </td>
                                        <td className="px-1.5 py-1.5 align-top">
                                          <input
                                            type="number"
                                            step="0.5"
                                            min="0.5"
                                            max="30"
                                            value={row.units}
                                            onChange={(e) =>
                                              updateDraft(row.tempId, {
                                                units: Number(e.target.value),
                                              })
                                            }
                                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs tabular-nums"
                                          />
                                        </td>
                                        <td className="px-1.5 py-1.5 align-top">
                                          {trackOptions.length > 0 ? (
                                            <select
                                              value={row.specialization ?? ""}
                                              onChange={(e) =>
                                                updateDraft(row.tempId, {
                                                  specialization:
                                                    e.target.value || null,
                                                })
                                              }
                                              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-xs font-medium"
                                            >
                                              <option value="">Core</option>
                                              {trackOptions.map((track) => (
                                                <option
                                                  key={track}
                                                  value={track}
                                                >
                                                  {track}
                                                </option>
                                              ))}
                                            </select>
                                          ) : (
                                            <input
                                              type="text"
                                              value={row.specialization ?? ""}
                                              placeholder="Core"
                                              onChange={(e) =>
                                                updateDraft(row.tempId, {
                                                  specialization:
                                                    e.target.value.trim() ||
                                                    null,
                                                })
                                              }
                                              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs uppercase"
                                            />
                                          )}
                                        </td>
                                        <td className="px-1.5 py-1.5 align-top">
                                          <select
                                            value={row.defaultCategory}
                                            onChange={(e) =>
                                              updateDraft(row.tempId, {
                                                defaultCategory: e.target
                                                  .value as ScheduleCategory,
                                              })
                                            }
                                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-xs"
                                          >
                                            <option value="major">Major</option>
                                            <option value="minor">Minor</option>
                                            <option value="internship">
                                              Internship
                                            </option>
                                            <option value="other">Other</option>
                                          </select>
                                        </td>
                                        <td className="px-1.5 py-2 text-center align-top">
                                          <input
                                            type="checkbox"
                                            checked={row.isAcademic}
                                            onChange={(e) =>
                                              updateDraft(row.tempId, {
                                                isAcademic: e.target.checked,
                                              })
                                            }
                                            className="h-4 w-4 rounded accent-rose-600 cursor-pointer"
                                          />
                                        </td>
                                        <td className="px-1.5 py-1.5 align-top">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              removeDraft(row.tempId)
                                            }
                                            aria-label="Remove row"
                                            className="h-7 w-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 inline-flex items-center justify-center cursor-pointer"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </Fragment>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="text-xs text-slate-500">
            {hasExtracted
              ? `Target: ${programCode}${label ? ` (${label})` : ""}`
              : "PDF text is parsed locally in your browser."}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isPending || isExtracting}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              Cancel
            </button>
            {hasExtracted && (
              <button
                type="button"
                disabled={
                  isPending ||
                  isExtracting ||
                  drafts.length === 0 ||
                  validation.errorCount > 0
                }
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save {drafts.length} Subject{drafts.length === 1 ? "" : "s"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
