"use client";

import {
  extractDocumentPages,
  type DocumentExtractionProgress,
} from "./document-ocr";
import {
  buildParsedCurriculumPage,
  parseCurriculumPages,
  type ParsedCurriculumPage,
  type ParsedCurriculumResult,
} from "./curriculum-import-parser";

export type CurriculumExtractionProgress = DocumentExtractionProgress;

export interface ExtractedCurriculumBundle {
  pages: ParsedCurriculumPage[];
  result: ParsedCurriculumResult;
}

export async function extractCurriculumFromFile(
  file: File,
  onProgress?: (progress: CurriculumExtractionProgress) => void
): Promise<ExtractedCurriculumBundle> {
  const pages = await extractDocumentPages<ParsedCurriculumPage>(file, {
    parsePage: (items, ctx) => buildParsedCurriculumPage(items, ctx),
    shouldFallbackToOcr: (items, parsed) =>
      items.length < 10 || parsed.lines.length < 3,
    onProgress,
    unsupportedMessage:
      "Unsupported file type. Please upload a PDF, PNG, JPG, or WebP curriculum file.",
  });

  const result = parseCurriculumPages(pages);
  return { pages, result };
}
