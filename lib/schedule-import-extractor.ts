"use client";

import {
  parseScheduleFromPositionedItems,
  type ParsedSchedulePage,
  type PositionedTextItem,
} from "./schedule-import-parser";

export interface ExtractionProgress {
  stage: string;
  percent: number;
}

const ACCEPTED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

function isPdfFile(file: File): boolean {
  return (
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf")
  );
}

function isImageFile(file: File): boolean {
  if (ACCEPTED_IMAGE_TYPES.has(file.type.toLowerCase())) return true;
  return /\.(png|jpe?g|webp)$/i.test(file.name);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read image preview."));
    };
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

async function runOcrToPositionedItems(
  imageSource: HTMLCanvasElement | File | string,
  onProgress?: (progress: ExtractionProgress) => void,
  stagePrefix = "Running OCR"
): Promise<{ items: PositionedTextItem[]; confidence: number }> {
  const { createWorker } = await import("tesseract.js");

  const worker = await createWorker("eng", undefined, {
    logger: (msg) => {
      if (!onProgress) return;
      if (msg.status === "recognizing text") {
        const pct = Math.min(98, Math.max(15, Math.round(msg.progress * 100)));
        onProgress({ stage: `${stagePrefix} (${pct}%)...`, percent: pct });
      } else if (msg.status) {
        onProgress({ stage: `${stagePrefix}: ${msg.status}...`, percent: 15 });
      }
    },
  });

  try {
    const result = await worker.recognize(
      imageSource,
      {},
      { text: true, blocks: true }
    );

    const items: PositionedTextItem[] = [];
    const blocks = result.data.blocks ?? [];
    for (const block of blocks) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const line of paragraph.lines ?? []) {
          for (const word of line.words ?? []) {
            const text = word.text?.trim();
            if (!text) continue;
            const { x0, y0, x1, y1 } = word.bbox;
            items.push({
              text,
              x: x0,
              y: y0,
              width: Math.max(1, x1 - x0),
              height: Math.max(1, y1 - y0),
            });
          }
        }
      }
    }

    return {
      items,
      confidence:
        typeof result.data.confidence === "number"
          ? result.data.confidence
          : 0,
    };
  } finally {
    await worker.terminate();
  }
}

export async function extractScheduleFromFile(
  file: File,
  onProgress?: (progress: ExtractionProgress) => void
): Promise<ParsedSchedulePage[]> {
  if (isPdfFile(file)) {
    return extractFromPdf(file, onProgress);
  }
  if (isImageFile(file)) {
    return extractFromImage(file, onProgress);
  }
  throw new Error(
    "Unsupported file type. Please upload a PDF, PNG, JPG, or WebP schedule."
  );
}

async function extractFromImage(
  file: File,
  onProgress?: (progress: ExtractionProgress) => void
): Promise<ParsedSchedulePage[]> {
  onProgress?.({ stage: "Loading image...", percent: 8 });
  const previewDataUrl = await readFileAsDataUrl(file);
  const { items, confidence } = await runOcrToPositionedItems(
    file,
    onProgress,
    "Scanning image with Tesseract OCR"
  );

  onProgress?.({ stage: "Parsing schedule grid...", percent: 99 });
  const page = parseScheduleFromPositionedItems(items, {
    pageNumber: 1,
    engine: "ocr",
    ocrConfidence: confidence,
    previewDataUrl,
  });
  onProgress?.({ stage: "Done", percent: 100 });
  return [page];
}

async function extractFromPdf(
  file: File,
  onProgress?: (progress: ExtractionProgress) => void
): Promise<ParsedSchedulePage[]> {
  onProgress?.({ stage: "Loading PDF reader...", percent: 5 });

  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url
    ).toString();
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const totalPages = pdf.numPages;

  const parsedPages: ParsedSchedulePage[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      const basePct = Math.round(((pageNumber - 1) / totalPages) * 90) + 5;
      onProgress?.({
        stage: `Reading page ${pageNumber} of ${totalPages}...`,
        percent: basePct,
      });

      const page = await pdf.getPage(pageNumber);

      // Render preview image for visual double-checking
      const previewViewport = page.getViewport({ scale: 1.6 });
      const previewCanvas = document.createElement("canvas");
      previewCanvas.width = Math.ceil(previewViewport.width);
      previewCanvas.height = Math.ceil(previewViewport.height);
      const previewCtx = previewCanvas.getContext("2d");
      let previewDataUrl: string | undefined;

      if (previewCtx) {
        await page.render({
          canvas: previewCanvas,
          canvasContext: previewCtx,
          viewport: previewViewport,
        }).promise;
        previewDataUrl = previewCanvas.toDataURL("image/png");
      }

      // Extract native PDF text layer with exact coordinates
      const baseViewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const textItems: PositionedTextItem[] = [];

      for (const rawItem of textContent.items) {
        if (!("str" in rawItem)) continue;
        const text = rawItem.str.trim();
        if (!text) continue;
        const transform = rawItem.transform;
        const x = transform[4];
        const baselineY = transform[5];
        const height =
          rawItem.height && rawItem.height > 0
            ? rawItem.height
            : Math.abs(transform[3]) || 10;
        const width =
          rawItem.width && rawItem.width > 0 ? rawItem.width : text.length * 5;
        // Convert PDF bottom-left origin to top-down coordinates
        const topY = baseViewport.height - baselineY - height;

        textItems.push({
          text,
          x,
          y: topY,
          width,
          height,
        });
      }

      const digitalResult = parseScheduleFromPositionedItems(textItems, {
        pageNumber,
        engine: "pdf-text",
        previewDataUrl,
      });

      const needsOcrFallback =
        textItems.length < 15 ||
        (digitalResult.entries.length === 0 &&
          !digitalResult.detectedSectionCode);

      if (!needsOcrFallback) {
        parsedPages.push(digitalResult);
        continue;
      }

      // Scanned PDF page: render at 2x scale and fall back to Tesseract OCR
      const ocrViewport = page.getViewport({ scale: 2.0 });
      const ocrCanvas = document.createElement("canvas");
      ocrCanvas.width = Math.ceil(ocrViewport.width);
      ocrCanvas.height = Math.ceil(ocrViewport.height);
      const ocrCtx = ocrCanvas.getContext("2d");

      if (!ocrCtx) {
        parsedPages.push(digitalResult);
        continue;
      }

      await page.render({
        canvas: ocrCanvas,
        canvasContext: ocrCtx,
        viewport: ocrViewport,
      }).promise;

      const { items: ocrItems, confidence } = await runOcrToPositionedItems(
        ocrCanvas,
        onProgress,
        `Page ${pageNumber}/${totalPages} scanned — running OCR`
      );

      const ocrResult = parseScheduleFromPositionedItems(ocrItems, {
        pageNumber,
        engine: "ocr",
        ocrConfidence: confidence,
        previewDataUrl,
      });
      parsedPages.push(ocrResult);
    }
  } finally {
    await loadingTask.destroy();
  }

  onProgress?.({ stage: "Done", percent: 100 });
  return parsedPages;
}
