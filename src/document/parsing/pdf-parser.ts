import type { ParsedPdf } from './parsing.service';

type DocumentClassification = {
  summary: 'text_layer' | 'scanned' | 'mixed';
  pages: ('text_layer' | 'image_text' | 'scanned')[];
  pages_needing_ocr: number[];
};

interface PdfDocument {
  getPageCount(): number;
  classifyDocument(): DocumentClassification;
  extractText(pageIndex: number): string;
  extractTextAuto(pageIndex: number): string;
  getOutline(): string;
  close(): void;
}

interface PdfOxide {
  prefetchModels?: (languages: string[]) => void;
  PdfDocument: {
    openFromBuffer(buffer: Buffer): PdfDocument;
  };
}

let pdfOxideInstance: PdfOxide | null = null;
async function getPdfOxide(): Promise<PdfOxide> {
  if (pdfOxideInstance) {
    return pdfOxideInstance;
  }

  process.env.ORT_DYLIB_PATH ??=
    require.resolve('onnxruntime-node/bin/napi-v6/linux/x64/libonnxruntime.so.1');

  pdfOxideInstance = await import('pdf-oxide');
  pdfOxideInstance.prefetchModels?.(['english', 'arabic']);

  return pdfOxideInstance;
}

export async function parsePdf(buffer: Buffer) {
  const lib = await getPdfOxide();
  const pdf = lib.PdfDocument.openFromBuffer(buffer);

  try {
    const pageCount = pdf.getPageCount();
    const classification = pdf.classifyDocument();
    const pagesNeedingOCR = new Set(classification.pages_needing_ocr);

    const pages = new Array(pageCount) as ParsedPdf['pages'];
    const outline = JSON.parse(pdf.getOutline()) as ParsedPdf['outline'];

    for (let i = 0; i < pageCount; i++) {
      const text = pagesNeedingOCR.has(i)
        ? pdf.extractTextAuto(i)
        : pdf.extractText(i);

      pages[i] = {
        number: i + 1,
        content: text.trim(),
      };
    }

    return {
      pages,
      outline,
    };
  } finally {
    pdf.close();
  }
}
