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
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { bulkSaveScheduleEntriesAction } from "@/app/actions/admin/schedules";
import type { ActionResult } from "@/app/actions/admin/types";
import {
  extractScheduleFromFile,
  type ExtractionProgress,
} from "@/lib/schedule-import-extractor";
import {
  matchSectionCode,
  validateDraftEntries,
  type ParsedScheduleDraft,
  type ParsedSchedulePage,
  type ScheduleImportMode,
} from "@/lib/schedule-import-parser";
import {
  COLOR_PRESETS,
  DAYS,
  TIME_OPTIONS,
  inferCourseCategory,
  resolveColorKey,
} from "@/lib/schedule-utils";
import type {
  ColorKey,
  DayOfWeek,
  ScheduleCategory,
  ScheduleEntry,
  ScheduleModality,
  SectionWithMembers,
} from "@/lib/types";

interface ScheduleImportModalProps {
  open: boolean;
  sections: SectionWithMembers[];
  existingEntries: ScheduleEntry[];
  defaultSectionId: string;
  isPending: boolean;
  runAction: (fn: () => Promise<ActionResult>) => void;
  onClose: () => void;
  onImported: (sectionId: string) => void;
}

interface PageWorkState {
  page: ParsedSchedulePage;
  drafts: ParsedScheduleDraft[];
  sectionId: string;
  matchedAutomatically: boolean;
}

export function ScheduleImportModal({
  open,
  sections,
  existingEntries,
  defaultSectionId,
  isPending,
  runAction,
  onClose,
  onImported,
}: ScheduleImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [progress, setProgress] = useState<ExtractionProgress | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [pageStates, setPageStates] = useState<PageWorkState[]>([]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [importMode, setImportMode] = useState<ScheduleImportMode>("append");
  const [showPreview, setShowPreview] = useState(true);
  const [previewZoom, setPreviewZoom] = useState(100);
  const [showRawText, setShowRawText] = useState(false);

  const resetAll = () => {
    setFileName(null);
    setIsDragging(false);
    setIsExtracting(false);
    setProgress(null);
    setExtractError(null);
    setSaveError(null);
    setPageStates([]);
    setActivePageIndex(0);
    setImportMode("append");
    setShowPreview(true);
    setPreviewZoom(100);
    setShowRawText(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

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

  const currentPageState = pageStates[activePageIndex] ?? null;
  const targetSectionId = currentPageState?.sectionId ?? "";
  const currentDrafts = currentPageState?.drafts;

  const existingForTargetSection = useMemo(() => {
    if (!targetSectionId) return [];
    return existingEntries.filter(
      (entry) => entry.section_id === targetSectionId
    );
  }, [existingEntries, targetSectionId]);

  const validation = useMemo(() => {
    if (!currentDrafts) {
      return { issuesByTempId: {}, errorCount: 0, warningCount: 0 };
    }
    return validateDraftEntries(
      currentDrafts,
      existingForTargetSection,
      importMode
    );
  }, [currentDrafts, existingForTargetSection, importMode]);

  const groupedByDay = useMemo(() => {
    const drafts = currentDrafts ?? [];
    return DAYS.map((day) => ({
      ...day,
      items: drafts
        .filter((d) => d.dayOfWeek === day.value)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    })).filter((group) => group.items.length > 0);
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
      const parsedPages = await extractScheduleFromFile(file, (p) => {
        setProgress(p);
      });

      const nextStates: PageWorkState[] = parsedPages.map((page) => {
        const matchedId = matchSectionCode(page.detectedSectionCode, sections);
        const fallbackId =
          sections.some((s) => s.id === defaultSectionId)
            ? defaultSectionId
            : (sections[0]?.id ?? "");

        return {
          page,
          drafts: page.entries,
          sectionId: matchedId ?? fallbackId,
          matchedAutomatically: Boolean(matchedId),
        };
      });

      setPageStates(nextStates);
      setActivePageIndex(0);

      // Default to "append" when section is empty, or keep "append" so nothing is deleted unless opted in
      setImportMode("append");
    } catch (err) {
      setExtractError(
        err instanceof Error
          ? err.message
          : "Failed to read schedule file. Please try another PDF or image."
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

  const updateDraft = (
    tempId: string,
    patch: Partial<ParsedScheduleDraft>
  ) => {
    updateCurrentPageState((state) => ({
      ...state,
      drafts: state.drafts.map((draft) => {
        if (draft.tempId !== tempId) return draft;
        const next: ParsedScheduleDraft = { ...draft, ...patch };
        if (patch.courseCode !== undefined) {
          next.category = inferCourseCategory(patch.courseCode);
        }
        if (patch.modality === "online") {
          next.location = "ONLINE CLASS";
        } else if (
          patch.modality !== undefined &&
          draft.location.trim().toUpperCase() === "ONLINE CLASS"
        ) {
          next.location = "";
        }
        // Clear parser-originated warnings once user edits the row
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
          dayOfWeek: 1,
          startTime: "07:00",
          endTime: "09:00",
          courseCode: "",
          instructor: "",
          location: "ONLINE CLASS",
          category: "major",
          modality: "online",
          colorOverride: "",
          warnings: [],
        },
      ],
    }));
  };

  const handleSave = () => {
    if (!currentPageState) return;
    if (
      !currentPageState.sectionId ||
      currentPageState.drafts.length === 0 ||
      validation.errorCount > 0
    ) {
      return;
    }

    const targetSectionId = currentPageState.sectionId;
    const draftsToSave = currentPageState.drafts;
    setSaveError(null);

    runAction(async () => {
      const res = await bulkSaveScheduleEntriesAction({
        sectionId: targetSectionId,
        mode: importMode,
        entries: draftsToSave.map((d) => ({
          dayOfWeek: d.dayOfWeek,
          startTime: d.startTime,
          endTime: d.endTime,
          courseCode: d.courseCode,
          instructor: d.instructor,
          location: d.location,
          category: d.category,
          modality: d.modality,
          colorOverride: d.colorOverride,
        })),
      });

      if (res.ok) {
        onImported(targetSectionId);
        resetAll();
        onClose();
      } else {
        setSaveError(res.error ?? "Could not save imported schedule.");
      }

      return res;
    });
  };

  const canSave =
    Boolean(currentPageState) &&
    Boolean(currentPageState?.sectionId) &&
    (currentPageState?.drafts.length ?? 0) > 0 &&
    validation.errorCount === 0 &&
    !isPending &&
    !isExtracting;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-xs"
      onClick={() => {
        if (!isPending && !isExtracting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-import-title"
        className="w-full sm:max-w-6xl h-[94dvh] sm:h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="schedule-import-title"
                className="font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 flex items-center gap-2"
              >
                <Sparkles className="h-4 w-4 text-rose-500 shrink-0" />
                Import Schedule from PDF / Image
              </h2>
              {currentPageState && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                    currentPageState.page.engine === "pdf-text"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300"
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
                ? `Reviewing "${fileName}" — nothing is saved until you click Save.`
                : "Upload a BulSU Section Schedule PDF or screenshot to extract classes for review."}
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
              disabled={isPending || isExtracting}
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
          /* Phase 1: Upload / Extracting */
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
                <Loader2 className="h-8 w-8 animate-spin text-rose-500 mx-auto" />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {progress?.stage ?? "Reading schedule..."}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 truncate">
                    {fileName}
                  </p>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-rose-500 transition-all duration-200"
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
                      ? "border-rose-500 bg-rose-50/70 dark:bg-rose-950/30"
                      : "border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500 bg-slate-50/70 dark:bg-slate-950/60"
                  }`}
                >
                  <div className="h-12 w-12 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 flex items-center justify-center mx-auto mb-3">
                    <FileUp className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Drop a BulSU Section Schedule PDF or screenshot here
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Supports digital PDFs (instant text extraction), scanned
                    PDFs, and PNG/JPG screenshots (Tesseract OCR).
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
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>
                    <strong>Safe staging:</strong> Extracted classes open in an
                    editable review screen first. Nothing is saved to the
                    database until you click <strong>Save</strong>.
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Phase 2: Review & Edit */
          <div className="flex-1 flex flex-col min-h-0">
            {/* Controls Bar */}
            <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-3 justify-between">
                {/* Section selector */}
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Target Section:
                  </label>
                  <select
                    value={currentPageState.sectionId}
                    onChange={(e) =>
                      updateCurrentPageState((s) => ({
                        ...s,
                        sectionId: e.target.value,
                      }))
                    }
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code}
                      </option>
                    ))}
                  </select>

                  {currentPageState.page.detectedSectionCode &&
                    (currentPageState.matchedAutomatically ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 px-2 py-0.5 rounded-md">
                        <CheckCircle2 className="h-3 w-3" />
                        Matched &ldquo;{currentPageState.page.detectedSectionCode}&rdquo;
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 px-2 py-0.5 rounded-md">
                        <AlertTriangle className="h-3 w-3" />
                        Detected &ldquo;{currentPageState.page.detectedSectionCode}&rdquo; (not found in this semester)
                      </span>
                    ))}

                  {currentPageState.page.detectedWeeklyLoad && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      PDF load: {currentPageState.page.detectedWeeklyLoad}
                    </span>
                  )}
                </div>

                {/* Save mode selector */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setImportMode("append")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      importMode === "append"
                        ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                        : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    Add to existing
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode("replace")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      importMode === "replace"
                        ? "bg-amber-500 text-white"
                        : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    Replace section schedule
                    {existingForTargetSection.length > 0 &&
                      ` (${existingForTargetSection.length})`}
                  </button>
                </div>
              </div>

              {/* Multi-page tabs if PDF has > 1 page */}
              {pageStates.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-slate-500 mr-1">
                    PDF Pages:
                  </span>
                  {pageStates.map((ps, idx) => (
                    <button
                      key={ps.page.pageNumber}
                      type="button"
                      onClick={() => setActivePageIndex(idx)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        idx === activePageIndex
                          ? "bg-rose-500 text-white"
                          : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      Page {ps.page.pageNumber}
                      {ps.page.detectedSectionCode
                        ? ` · ${ps.page.detectedSectionCode}`
                        : ""}{" "}
                      ({ps.drafts.length})
                    </button>
                  ))}
                </div>
              )}

              {/* Replace warning */}
              {importMode === "replace" && existingForTargetSection.length > 0 && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>Replace mode:</strong> Clicking Save will permanently
                    delete{" "}
                    <strong>
                      {existingForTargetSection.length} existing class
                      {existingForTargetSection.length === 1 ? "" : "es"}
                    </strong>{" "}
                    for this section and save the {currentPageState.drafts.length}{" "}
                    reviewed class
                    {currentPageState.drafts.length === 1 ? "" : "es"} below.
                  </span>
                </div>
              )}

              {/* Page-level warnings or save error */}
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

            {/* Split Workspace: Preview + Editable Rows */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
              {/* Preview Pane */}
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
                      alt={`Schedule page ${currentPageState.page.pageNumber} preview`}
                      style={{ width: `${previewZoom}%` }}
                      className="max-w-none rounded-lg border border-slate-200 dark:border-slate-800 shadow-xs bg-white"
                    />
                  </div>
                </div>
              )}

              {/* Editable Schedule List */}
              <div
                className={`${
                  showPreview && currentPageState.page.previewDataUrl
                    ? "lg:col-span-7"
                    : "lg:col-span-12"
                } flex flex-col min-h-0`}
              >
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Extracted Classes ({currentPageState.drafts.length})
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
                      Add Row
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-5">
                  {showRawText && (
                    <pre className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-[11px] font-mono text-slate-600 dark:text-slate-300 max-h-40 overflow-auto whitespace-pre-wrap">
                      {currentPageState.page.rawText || "(No raw text extracted)"}
                    </pre>
                  )}

                  {currentPageState.drafts.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
                      <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                        No classes staged for this page yet.
                      </p>
                      <p className="text-xs text-slate-500">
                        Click &ldquo;Add Row&rdquo; above or upload a clearer
                        PDF/screenshot.
                      </p>
                    </div>
                  ) : (
                    groupedByDay.map((group) => (
                      <div key={group.value} className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {group.label}
                          </h3>
                          <span className="text-[11px] font-semibold text-slate-400">
                            {group.items.length} class
                            {group.items.length === 1 ? "" : "es"}
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          {group.items.map((draft) => {
                            const rowIssues =
                              validation.issuesByTempId[draft.tempId] ?? [];
                            const hasError = rowIssues.some(
                              (i) => i.severity === "error"
                            );
                            const colorKey = resolveColorKey(
                              draft.category,
                              draft.modality,
                              draft.colorOverride || null
                            );

                            return (
                              <div
                                key={draft.tempId}
                                className={`rounded-xl border p-3 space-y-2.5 transition ${
                                  hasError
                                    ? "border-rose-400 dark:border-rose-700 bg-rose-50/40 dark:bg-rose-950/20"
                                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60"
                                }`}
                              >
                                {/* Top row: swatch, day, times, delete */}
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    title={COLOR_PRESETS[colorKey].name}
                                    className={`h-3.5 w-3.5 rounded-full border shrink-0 ${COLOR_PRESETS[colorKey].swatchClass}`}
                                  />
                                  <select
                                    aria-label="Day"
                                    value={draft.dayOfWeek}
                                    onChange={(e) =>
                                      updateDraft(draft.tempId, {
                                        dayOfWeek: Number(
                                          e.target.value
                                        ) as DayOfWeek,
                                      })
                                    }
                                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs font-semibold"
                                  >
                                    {DAYS.map((d) => (
                                      <option key={d.value} value={d.value}>
                                        {d.short}
                                      </option>
                                    ))}
                                  </select>

                                  <select
                                    aria-label="Start time"
                                    value={draft.startTime}
                                    onChange={(e) =>
                                      updateDraft(draft.tempId, {
                                        startTime: e.target.value,
                                      })
                                    }
                                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs"
                                  >
                                    {TIME_OPTIONS.slice(0, -1).map((t) => (
                                      <option key={t.value} value={t.value}>
                                        {t.label}
                                      </option>
                                    ))}
                                  </select>

                                  <span className="text-xs text-slate-400">
                                    –
                                  </span>

                                  <select
                                    aria-label="End time"
                                    value={draft.endTime}
                                    onChange={(e) =>
                                      updateDraft(draft.tempId, {
                                        endTime: e.target.value,
                                      })
                                    }
                                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs"
                                  >
                                    {TIME_OPTIONS.slice(1).map((t) => (
                                      <option key={t.value} value={t.value}>
                                        {t.label}
                                      </option>
                                    ))}
                                  </select>

                                  <button
                                    type="button"
                                    onClick={() => removeDraft(draft.tempId)}
                                    title="Remove row"
                                    aria-label={`Remove ${draft.courseCode || "row"}`}
                                    className="ml-auto h-7 w-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center justify-center cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>

                                {/* Middle row: Course, Instructor, Room */}
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  <input
                                    type="text"
                                    value={draft.courseCode}
                                    onChange={(e) =>
                                      updateDraft(draft.tempId, {
                                        courseCode: e.target.value,
                                      })
                                    }
                                    placeholder="Course code (e.g. IS 208)"
                                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold"
                                  />
                                  <input
                                    type="text"
                                    value={draft.instructor}
                                    onChange={(e) =>
                                      updateDraft(draft.tempId, {
                                        instructor: e.target.value,
                                      })
                                    }
                                    placeholder="Instructor (optional)"
                                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                                  />
                                  <input
                                    type="text"
                                    value={
                                      draft.modality === "online"
                                        ? "ONLINE CLASS"
                                        : draft.location
                                    }
                                    disabled={draft.modality === "online"}
                                    onChange={(e) =>
                                      updateDraft(draft.tempId, {
                                        location: e.target.value,
                                      })
                                    }
                                    placeholder="Room / Building"
                                    className={`rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs ${
                                      draft.modality === "online"
                                        ? "bg-slate-100 dark:bg-slate-800/70 text-slate-500 cursor-not-allowed"
                                        : "bg-white dark:bg-slate-900"
                                    }`}
                                  />
                                </div>

                                {/* Bottom row: Category, Modality, Color */}
                                <div className="grid grid-cols-3 gap-2">
                                  <select
                                    aria-label="Category"
                                    value={draft.category}
                                    onChange={(e) =>
                                      updateDraft(draft.tempId, {
                                        category: e.target
                                          .value as ScheduleCategory,
                                      })
                                    }
                                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs"
                                  >
                                    <option value="major">Major</option>
                                    <option value="minor">Minor / GenEd</option>
                                    <option value="internship">
                                      Internship
                                    </option>
                                    <option value="other">Other</option>
                                  </select>

                                  <select
                                    aria-label="Modality"
                                    value={draft.modality}
                                    onChange={(e) =>
                                      updateDraft(draft.tempId, {
                                        modality: e.target
                                          .value as ScheduleModality,
                                      })
                                    }
                                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs"
                                  >
                                    <option value="online">Online</option>
                                    <option value="ftf">FTF</option>
                                    <option value="hybrid">Hybrid</option>
                                  </select>

                                  <select
                                    aria-label="Color override"
                                    value={draft.colorOverride}
                                    onChange={(e) =>
                                      updateDraft(draft.tempId, {
                                        colorOverride: e.target.value as
                                          | ColorKey
                                          | "",
                                      })
                                    }
                                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-xs"
                                  >
                                    <option value="">Auto color</option>
                                    {(
                                      Object.keys(COLOR_PRESETS) as ColorKey[]
                                    ).map((key) => (
                                      <option key={key} value={key}>
                                        {COLOR_PRESETS[key].name}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                {/* Inline validation issues */}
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
                          })}
                        </div>
                      </div>
                    ))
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
                  {currentPageState.drafts.length} class
                  {currentPageState.drafts.length === 1 ? "" : "es"} staged
                </span>
                {validation.errorCount > 0 ? (
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {validation.errorCount} blocking issue
                    {validation.errorCount === 1 ? "" : "s"}
                  </span>
                ) : currentPageState.drafts.length > 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Ready to save
                  </span>
                ) : null}
              </>
            ) : (
              <span>Select a PDF or image to begin</span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {currentPageState && (
              <button
                type="button"
                disabled={isPending || isExtracting}
                onClick={resetAll}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Upload Another
              </button>
            )}

            <button
              type="button"
              disabled={isPending || isExtracting}
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>

            {currentPageState && (
              <button
                type="button"
                disabled={!canSave}
                onClick={handleSave}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  importMode === "replace"
                    ? "bg-amber-500 hover:bg-amber-600 text-white"
                    : "bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:opacity-90"
                }`}
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {importMode === "replace"
                  ? `Replace & Save ${currentPageState.drafts.length} Class${currentPageState.drafts.length === 1 ? "" : "es"}`
                  : `Save ${currentPageState.drafts.length} Class${currentPageState.drafts.length === 1 ? "" : "es"}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
