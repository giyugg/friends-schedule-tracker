"use client";

import {
  extractDocumentPages,
  type DocumentExtractionProgress,
} from "./document-ocr";
import {
  parseGradesFromPositionedItems,
  type ParsedGradesPage,
} from "./grades-import-parser";

export type GradesExtractionProgress = DocumentExtractionProgress;

export async function extractGradesFromFile(
  file: File,
  onProgress?: (progress: GradesExtractionProgress) => void
): Promise<ParsedGradesPage[]> {
  return extractDocumentPages(file, {
    parsePage: (items, ctx) => parseGradesFromPositionedItems(items, ctx),
    shouldFallbackToOcr: (items, parsed) =>
      items.length < 15 ||
      (parsed.entries.length === 0 && !parsed.detectedAcademicYear),
    onProgress,
    unsupportedMessage:
      "Unsupported file type. Please upload a PDF, PNG, JPG, or WebP Report of Grades.",
  });
}
