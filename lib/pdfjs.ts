import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf';

GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/legacy/build/pdf.worker.min.js',
  import.meta.url,
).toString();

export async function getPdfPageCount(file: Blob): Promise<number> {
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const document = await task.promise;
    return document.numPages;
  } finally {
    await task.destroy();
  }
}

export { getDocument };
export type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
