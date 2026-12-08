"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  importGradeTermAction,
  type GradeActionResult,
} from "@/app/actions/grades";
import {
  extractGradesFromFile,
  type GradesExtractionProgress,
} from "@/lib/grades-import-extractor";
import {
  findMatchingGradeTerm,
  inferIsAcademic,
  validateGradeDrafts,
  type ParsedGradeDraft,
  type ParsedGradesPage,
} from "@/lib/grades-import-parser";
import {
  TRANSMUTATION_TABLE,
  computeEntriesStats,
  formatGwa,
  parseAcademicYear,
  roundGwa2,
} from "@/lib/grades-utils";
import type {
  GradeEntry,
  GradeSemesterType,
  GradeTermWithEntries,
  GradeValue,
} from "@/lib/types";
import { gradeBadgeClasses } from "./grades-view-helpers";

interface GradesImportModalProps {
  open: boolean;
  existingTerms: GradeTermWithEntries[];
  isPending: boolean;
  onClose: () => void;
  onSaved: (res: GradeActionResult) => void;
}

interface PageWorkState {
  page: ParsedGradesPage;
  drafts: ParsedGradeDraft[];
  academicYear: string;
  semesterType: GradeSemesterType;
  yearLevel: number;
}

function getDefaultAcademicYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  return now.getMonth() >= 7 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

export function GradesImportModal({
  open,
  existingTerms,
  isPending,
  onClose,
  onSaved,
}: GradesImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [progress, setProgress] = useState<GradesExtractionProgress | null>(
    null
  );
  const [extractError, setExtractError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [pageStates, setPageStates] = useState<PageWorkState[]>([]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [showPreview, setShowPreview] = useState(true);
  const [previewZoom, setPreviewZoom] = useState(100);
  const [showRawText, setShowRawText] = useState(false);

  const resetAll = () => {
    setFileName(null);
    setIsDragging(false);
    setIsExtracting(false);
    setIsSubmitting(false);
    setProgress(null);
    setExtractError(null);
    setSaveError(null);
    setPageStates([]);
    setActivePageIndex(0);
    setShowPreview(true);
    setPreviewZoom(100);
    setShowRawText(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const busy = isPending || isExtracting || isSubmitting;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  const currentPageState = pageStates[activePageIndex] ?? null;
  const currentDrafts = currentPageState?.drafts;
  const currentAcademicYear = currentPageState?.academicYear ?? "";
  const currentSemesterType = currentPageState?.semesterType ?? "1st";

  const matchedTerm = useMemo(() => {
    if (!currentAcademicYear) return null;
    return findMatchingGradeTerm(
      existingTerms,
      currentAcademicYear,
      currentSemesterType
    );
  }, [existingTerms, currentAcademicYear, currentSemesterType]);

  const isAcademicYearValid = useMemo(() => {
    const parsed = parseAcademicYear(currentAcademicYear);
    return Boolean(parsed && parsed.end === parsed.start + 1);
  }, [currentAcademicYear]);

  const validation = useMemo(() => {
    if (!currentDrafts) {
      return { issuesByTempId: {}, errorCount: 0, warningCount: 0 };
    }
    return validateGradeDrafts(currentDrafts);
  }, [currentDrafts]);

  const liveStats = useMemo(() => {
    if (!currentDrafts || currentDrafts.length === 0) return null;
    const synthetic: GradeEntry[] = currentDrafts.map((d, idx) => ({
      id: d.tempId,
      term_id: "preview",
      user_id: "preview",
      course_code: d.courseCode.trim() || `SUBJ ${idx + 1}`,
      course_name: d.courseName.trim(),
      units: Number(d.units) > 0 ? Number(d.units) : 0,
      grade_value: d.gradeValue,
      is_academic: d.isAcademic,
      display_order: idx,
      created_at: "",
      updated_at: "",
    }));
    return computeEntriesStats(synthetic);
  }, [currentDrafts]);

  if (!open) return null;

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setExtractError(null);
    setSaveError(null);
    setFileName(file.name);
    setIsExtracting(true);
    setProgress({ stage: "Preparing file...", percent: 2 });

    try {
      const parsedPages = await extractGradesFromFile(file, (p) => {
        setProgress(p);
      });

      const defaultAy = getDefaultAcademicYear();
      const nextStates: PageWorkState[] = parsedPages.map((page) => ({
        page,
        drafts: page.entries,
        academicYear: page.detectedAcademicYear ?? defaultAy,
        semesterType: page.detectedSemesterType ?? "1st",
        yearLevel: page.detectedYearLevel ?? 1,
      }));

      setPageStates(nextStates);
      setActivePageIndex(0);
    } catch (err) {
      setExtractError(
        err instanceof Error
          ? err.message
          : "Failed to read Report of Grades. Please try another PDF or image."
      );
      setPageStates([]);
    } finally {
      setIsExtracting(false);
    }
  };

  const updateCurrentPageState = (
    updater: (prev: PageWorkState) => PageWorkState
  ) => {
    setSaveError(null);
    setPageStates((prev) =>
      prev.map((item, idx) => (idx === activePageIndex ? updater(item) : item))
    );
  };

  const updateDraft = (tempId: string, patch: Partial<ParsedGradeDraft>) => {
    updateCurrentPageState((state) => ({
      ...state,
      drafts: state.drafts.map((draft) => {
        if (draft.tempId !== tempId) return draft;
        const next: ParsedGradeDraft = { ...draft, ...patch };
        if (
          (patch.courseCode !== undefined || patch.courseName !== undefined) &&
          patch.isAcademic === undefined
        ) {
          next.isAcademic = inferIsAcademic(next.courseCode, next.courseName);
        }
        next.warnings = [];
        return next;
      }),
    }));
  };

  const removeDraft = (tempId: string) => {
    updateCurrentPageState((state) => ({
      ...state,
      drafts: state.drafts.filter((d) => d.tempId !== tempId),
    }));
  };

  const addBlankDraft = () => {
    const newId = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    updateCurrentPageState((state) => ({
      ...state,
      drafts: [
        ...state.drafts,
        {
          tempId: newId,
          courseCode: "",
          courseName: "",
          units: "3",
          gradeValue: "1.00",
          isAcademic: true,
          warnings: [],
        },
      ],
    }));
  };

  const handleSave = async (lockAfterSave: boolean) => {
    if (!currentPageState) return;
    if (
      !isAcademicYearValid ||
      matchedTerm?.is_locked ||
      currentPageState.drafts.length === 0 ||
      validation.errorCount > 0
    ) {
      return;
    }

    setSaveError(null);
    setIsSubmitting(true);
    try {
      const res = await importGradeTermAction({
        academicYear: currentPageState.academicYear,
        semesterType: currentPageState.semesterType,
        yearLevel: currentPageState.yearLevel,
        lockAfterSave,
        entries: currentPageState.drafts.map((d) => ({
          courseCode: d.courseCode,
          courseName: d.courseName,
          units: Number(d.units),
          gradeValue: d.gradeValue,
          isAcademic: d.isAcademic,
        })),
      });

      if (!res.ok) {
        setSaveError(res.error ?? "Failed to save imported grades.");
        return;
      }

      onSaved(res);
      resetAll();
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  const canSave =
    Boolean(currentPageState) &&
    isAcademicYearValid &&
    !matchedTerm?.is_locked &&
    (currentPageState?.drafts.length ?? 0) > 0 &&
    validation.errorCount === 0 &&
    !busy;

  // Cross-check against PDF footer summary if present
  const reportedGwa = currentPageState?.page.reportedGwa ?? null;
  const reportedUnits = currentPageState?.page.reportedUnits ?? null;
  const reportedSubjects = currentPageState?.page.reportedSubjects ?? null;
  const computedRoundedGwa =
    liveStats?.rawGwa !== null && liveStats?.rawGwa !== undefined
      ? roundGwa2(liveStats.rawGwa)
      : null;

  const hasPdfSummary =
    reportedGwa !== null || reportedUnits !== null || reportedSubjects !== null;

  const summaryMatches =
    hasPdfSummary &&
    liveStats !== null &&
    (reportedGwa === null ||
      (computedRoundedGwa !== null &&
        Math.abs(computedRoundedGwa - reportedGwa) < 0.001)) &&
    (reportedUnits === null ||
      Math.abs(liveStats.totalUnits - reportedUnits) < 0.01) &&
    (reportedSubjects === null ||
      liveStats.subjectCount === reportedSubjects);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-xs"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="grades-import-title"
        className="w-full sm:max-w-6xl h-[94dvh] sm:h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="grades-import-title"
                className="font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 flex items-center gap-2"
              >
                <Sparkles className="h-4 w-4 text-emerald-500 shrink-0" />
                Import Report of Grades
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900">
                <ShieldCheck className="h-3 w-3" />
                Private · Local Browser Parsing
              </span>
              {currentPageState && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                    currentPageState.page.engine === "pdf-text"
                      ? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300"
                  }`}
                >
                  {currentPageState.page.engine === "pdf-text"
                    ? "Digital PDF"
                    : `Tesseract OCR${
                        typeof currentPageState.page.ocrConfidence === "number"
                          ? ` · ${Math.round(currentPageState.page.ocrConfidence)}%`
                          : ""
                      }`}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {fileName
                ? `Reviewing "${fileName}" — nothing is saved until you click Save Draft or Save & Lock.`
                : "Upload your BulSU Report of Grades (Student's copy) PDF or screenshot to review before saving."}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {currentPageState?.page.previewDataUrl && (
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {showPreview ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    Hide Preview
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    Show Preview
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label="Close import modal"
              className="h-9 w-9 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {!currentPageState ? (
          /* Phase 1: Upload */
          <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />

            {isExtracting ? (
              <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-6 text-center space-y-4">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-500 mx-auto" />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {progress?.stage ?? "Reading Report of Grades..."}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 truncate">
                    {fileName}
                  </p>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-200"
                    style={{ width: `${progress?.percent ?? 10}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="w-full max-w-xl space-y-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    handleFileSelected(e.dataTransfer.files?.[0]);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`rounded-2xl border-2 border-dashed p-10 text-center transition cursor-pointer ${
                    isDragging
                      ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30"
                      : "border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500 bg-slate-50/70 dark:bg-slate-950/60"
                  }`}
                >
                  <div className="h-12 w-12 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 flex items-center justify-center mx-auto mb-3">
                    <FileUp className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Drop your BulSU Report of Grades PDF or screenshot here
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Works with digital Portal PDFs (instant) as well as scanned
                    PDFs &amp; PNG/JPG screenshots (Tesseract OCR).
                  </p>
                  <button
                    type="button"
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Choose PDF or Image
                  </button>
                </div>

                {extractError && (
                  <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{extractError}</span>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 px-4 py-3 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>
                    <strong>100% private &amp; review-first:</strong> Your PDF is
                    parsed locally in your browser. You can inspect and edit
                    every subject before clicking <strong>Save Draft</strong> or{" "}
                    <strong>Save &amp; Lock</strong>.
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Phase 2: Review & Edit */
          <div className="flex-1 flex flex-col min-h-0">
            {/* Term Metadata + Cross-Check Bar */}
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-3 justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs font-semibold text-slate-500">
                    AY:
                  </label>
                  <input
                    type="text"
                    value={currentPageState.academicYear}
                    onChange={(e) =>
                      updateCurrentPageState((s) => ({
                        ...s,
                        academicYear: e.target.value,
                      }))
                    }
                    placeholder="2026-2027"
                    className={`w-28 rounded-lg border px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 ${
                      isAcademicYearValid
                        ? "border-slate-200 dark:border-slate-700"
                        : "border-rose-400 dark:border-rose-700"
                    }`}
                  />

                  <select
                    aria-label="Semester"
                    value={currentPageState.semesterType}
                    onChange={(e) =>
                      updateCurrentPageState((s) => ({
                        ...s,
                        semesterType: e.target.value as GradeSemesterType,
                      }))
                    }
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="1st">1st Semester</option>
                    <option value="2nd">2nd Semester</option>
                    <option value="midyear">Midyear</option>
                  </select>

                  <select
                    aria-label="Year Level"
                    value={currentPageState.yearLevel}
                    onChange={(e) =>
                      updateCurrentPageState((s) => ({
                        ...s,
                        yearLevel: Number(e.target.value),
                      }))
                    }
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    {[1, 2, 3, 4, 5, 6].map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl === 1
                          ? "1st Year"
                          : lvl === 2
                            ? "2nd Year"
                            : lvl === 3
                              ? "3rd Year"
                              : `${lvl}th Year`}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Term Match Status Pill */}
                <div>
                  {!isAcademicYearValid ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 px-2.5 py-1 rounded-md">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Use YYYY-YYYY format (e.g., 2026-2027)
                    </span>
                  ) : !matchedTerm ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 px-2.5 py-1 rounded-md">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Will create new semester
                    </span>
                  ) : matchedTerm.is_locked ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 px-2.5 py-1 rounded-md">
                      <Lock className="h-3.5 w-3.5" />
                      Semester is locked — unlock it first or change term
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 px-2.5 py-1 rounded-md">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Updates unlocked semester (replaces{" "}
                      {matchedTerm.entries.length} existing)
                    </span>
                  )}
                </div>
              </div>

              {/* Live GWA & Units Cross-Check Bar */}
              {liveStats && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
                    <span>
                      Subjects:{" "}
                      <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                        {liveStats.subjectCount}
                      </strong>
                    </span>
                    <span>•</span>
                    <span>
                      Units:{" "}
                      <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                        {liveStats.academicUnits}
                      </strong>
                      {liveStats.nonAcademicUnits > 0 && (
                        <span className="text-slate-400">
                          {" "}
                          (+{liveStats.nonAcademicUnits} non-acad)
                        </span>
                      )}
                    </span>
                    <span>•</span>
                    <span>
                      Computed GWA:{" "}
                      <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                        {formatGwa(liveStats.rawGwa, 4)}
                      </strong>
                      {computedRoundedGwa !== null && (
                        <span className="text-slate-400 tabular-nums">
                          {" "}
                          ({computedRoundedGwa.toFixed(2)})
                        </span>
                      )}
                    </span>
                  </div>

                  {hasPdfSummary && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                        summaryMatches
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                      }`}
                    >
                      {summaryMatches ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      )}
                      PDF summary:
                      {reportedSubjects !== null
                        ? ` ${reportedSubjects} subj`
                        : ""}
                      {reportedUnits !== null ? ` · ${reportedUnits} u` : ""}
                      {reportedGwa !== null
                        ? ` · GWA ${reportedGwa.toFixed(2)}`
                        : ""}
                    </span>
                  )}
                </div>
              )}

              {/* Multi-page switcher */}
              {pageStates.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500 mr-1">
                    Pages:
                  </span>
                  {pageStates.map((ps, idx) => (
                    <button
                      key={ps.page.pageNumber}
                      type="button"
                      onClick={() => setActivePageIndex(idx)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        idx === activePageIndex
                          ? "bg-emerald-600 text-white"
                          : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      Page {ps.page.pageNumber} ({ps.drafts.length})
                    </button>
                  ))}
                </div>
              )}

              {currentPageState.page.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                  {currentPageState.page.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {saveError && (
                <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{saveError}</span>
                </div>
              )}
            </div>

            {/* Split Workspace */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
              {showPreview && currentPageState.page.previewDataUrl && (
                <div className="hidden lg:flex lg:col-span-5 flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-950 min-h-0">
                  <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 shrink-0">
                    <span className="font-semibold">
                      Uploaded Page {currentPageState.page.pageNumber}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewZoom((z) => Math.max(60, z - 20))
                        }
                        aria-label="Zoom out preview"
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-10 text-center font-mono text-[11px]">
                        {previewZoom}%
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewZoom((z) => Math.min(200, z + 20))
                        }
                        aria-label="Zoom in preview"
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-auto p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentPageState.page.previewDataUrl}
                      alt={`Report of Grades page ${currentPageState.page.pageNumber} preview`}
                      style={{ width: `${previewZoom}%` }}
                      className="max-w-none rounded-lg border border-slate-200 dark:border-slate-800 shadow-xs bg-white"
                    />
                  </div>
                </div>
              )}

              {/* Editable Subjects List */}
              <div
                className={`${
                  showPreview && currentPageState.page.previewDataUrl
                    ? "lg:col-span-7"
                    : "lg:col-span-12"
                } flex flex-col min-h-0`}
              >
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Extracted Subjects ({currentPageState.drafts.length})
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRawText((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      Raw text
                      {showRawText ? (
                        <ChevronUp className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={addBlankDraft}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Subject
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                  {showRawText && (
                    <pre className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-[11px] font-mono text-slate-600 dark:text-slate-300 max-h-40 overflow-auto whitespace-pre-wrap">
                      {currentPageState.page.rawText ||
                        "(No raw text extracted)"}
                    </pre>
                  )}

                  {currentPageState.drafts.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
                      <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                        No subjects staged yet.
                      </p>
                      <p className="text-xs text-slate-500">
                        Click &ldquo;Add Subject&rdquo; above or upload a
                        clearer Report of Grades PDF/screenshot.
                      </p>
                    </div>
                  ) : (
                    currentPageState.drafts.map((draft) => {
                      const rowIssues =
                        validation.issuesByTempId[draft.tempId] ?? [];
                      const hasError = rowIssues.some(
                        (i) => i.severity === "error"
                      );

                      return (
                        <div
                          key={draft.tempId}
                          className={`rounded-xl border p-3 space-y-2 transition ${
                            hasError
                              ? "border-rose-400 dark:border-rose-700 bg-rose-50/40 dark:bg-rose-950/20"
                              : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60"
                          }`}
                        >
                          <div className="grid grid-cols-12 gap-2 items-center">
                            <input
                              type="text"
                              aria-label="Course code"
                              value={draft.courseCode}
                              onChange={(e) =>
                                updateDraft(draft.tempId, {
                                  courseCode: e.target.value,
                                })
                              }
                              placeholder="Code (e.g. IS 202)"
                              className="col-span-4 sm:col-span-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold"
                            />

                            <input
                              type="text"
                              aria-label="Subject name"
                              value={draft.courseName}
                              onChange={(e) =>
                                updateDraft(draft.tempId, {
                                  courseName: e.target.value,
                                })
                              }
                              placeholder="Descriptive title"
                              className="col-span-8 sm:col-span-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-slate-500">
                                Units
                              </span>
                              <input
                                type="number"
                                step="0.5"
                                min="0.5"
                                max="30"
                                aria-label="Units"
                                value={draft.units}
                                onChange={(e) =>
                                  updateDraft(draft.tempId, {
                                    units: e.target.value,
                                  })
                                }
                                className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold tabular-nums text-right"
                              />
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-slate-500">
                                Grade
                              </span>
                              <select
                                aria-label="Grade"
                                value={draft.gradeValue}
                                onChange={(e) =>
                                  updateDraft(draft.tempId, {
                                    gradeValue: e.target.value as GradeValue,
                                  })
                                }
                                className={`rounded-lg border px-2 py-1 text-xs font-bold tabular-nums ${gradeBadgeClasses(
                                  draft.gradeValue
                                )}`}
                              >
                                {TRANSMUTATION_TABLE.map((row) => (
                                  <option
                                    key={row.grade}
                                    value={row.grade}
                                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                                  >
                                    {row.grade} ({row.description})
                                  </option>
                                ))}
                              </select>
                            </div>

                            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer ml-1">
                              <input
                                type="checkbox"
                                checked={draft.isAcademic}
                                onChange={(e) =>
                                  updateDraft(draft.tempId, {
                                    isAcademic: e.target.checked,
                                  })
                                }
                                className="rounded border-slate-300 dark:border-slate-600 accent-slate-900 dark:accent-white"
                              />
                              <span>Academic (GWA)</span>
                            </label>

                            <button
                              type="button"
                              onClick={() => removeDraft(draft.tempId)}
                              title="Remove subject"
                              aria-label={`Remove ${draft.courseCode || "subject"}`}
                              className="ml-auto h-7 w-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {rowIssues.length > 0 && (
                            <div className="space-y-1 pt-0.5">
                              {rowIssues.map((issue, idx) => (
                                <div
                                  key={idx}
                                  className={`text-[11px] flex items-start gap-1.5 ${
                                    issue.severity === "error"
                                      ? "text-rose-600 dark:text-rose-400 font-medium"
                                      : "text-amber-700 dark:text-amber-400"
                                  }`}
                                >
                                  {issue.severity === "error" ? (
                                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                  ) : (
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                  )}
                                  <span>{issue.message}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-2">
            {currentPageState ? (
              <>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {currentPageState.drafts.length} subject
                  {currentPageState.drafts.length === 1 ? "" : "s"} staged
                </span>
                {validation.errorCount > 0 ? (
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {validation.errorCount} blocking issue
                    {validation.errorCount === 1 ? "" : "s"}
                  </span>
                ) : matchedTerm?.is_locked ? (
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                    <Lock className="h-3.5 w-3.5" />
                    Unlock semester first
                  </span>
                ) : currentPageState.drafts.length > 0 &&
                  isAcademicYearValid ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Ready to save
                  </span>
                ) : null}
              </>
            ) : (
              <span>Select a Report of Grades PDF or image to begin</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {currentPageState && (
              <button
                type="button"
                disabled={busy}
                onClick={resetAll}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Upload Another
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>

            {currentPageState && (
              <>
                <button
                  type="button"
                  disabled={!canSave}
                  onClick={() => handleSave(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700/80 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save Draft
                </button>

                <button
                  type="button"
                  disabled={!canSave}
                  onClick={() => handleSave(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" />
                  )}
                  Save &amp; Lock
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
