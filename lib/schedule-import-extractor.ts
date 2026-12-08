"use client";

import {
  extractDocumentPages,
  type DocumentExtractionProgress,
} from "./document-ocr";
import {
  parseScheduleFromPositionedItems,
  type ParsedSchedulePage,
} from "./schedule-import-parser";

export type ExtractionProgress = DocumentExtractionProgress;

export async function extractScheduleFromFile(
  file: File,
  onProgress?: (progress: ExtractionProgress) => void
): Promise<ParsedSchedulePage[]> {
  return extractDocumentPages(file, {
    parsePage: (items, ctx) => parseScheduleFromPositionedItems(items, ctx),
    shouldFallbackToOcr: (items, parsed) =>
      items.length < 15 ||
      (parsed.entries.length === 0 && !parsed.detectedSectionCode),
    onProgress,
    unsupportedMessage:
      "Unsupported file type. Please upload a PDF, PNG, JPG, or WebP schedule.",
  });
}
