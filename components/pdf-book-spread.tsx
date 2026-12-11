'use client';

import { useEffect, useRef, useState } from 'react';
import {
  getDocument,
  type PDFDocumentProxy,
  type RenderTask,
} from '@/lib/pdfjs';

interface PdfBookSpreadProps {
  file: Blob;
  firstPage: number;
  selectedPage: number;
  onPageCount: (count: number) => void;
  onSelectPage: (page: number) => void;
}

export function PdfBookSpread({
  file,
  firstPage,
  selectedPage,
  onPageCount,
  onSelectPage,
}: PdfBookSpreadProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const leftCanvasRef = useRef<HTMLCanvasElement>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement>(null);
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let loadingTask: ReturnType<typeof getDocument> | null = null;
    let pdfDocument: PDFDocumentProxy | null = null;
    setDocument(null);
    setError(null);

    file.arrayBuffer()
      .then((buffer) => {
        if (!active) return undefined;
        loadingTask = getDocument({ data: new Uint8Array(buffer) });
        return loadingTask.promise;
      })
      .then((loadedPdf) => {
        if (!loadedPdf) return;
        if (!active) {
          void loadedPdf.destroy();
          return;
        }
        pdfDocument = loadedPdf;
        setDocument(loadedPdf);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Không thể mở tệp PDF.');
      });

    return () => {
      active = false;
      if (loadingTask) void loadingTask.destroy();
      else if (pdfDocument) void pdfDocument.destroy();
    };
  }, [file]);

  useEffect(() => {
    if (document) onPageCount(document.numPages);
  }, [document, onPageCount]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      setDimensions({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!document || !dimensions.width || !dimensions.height) return;

    const pdfDocument = document;
    let cancelled = false;
    const renderTasks: RenderTask[] = [];
    const pages = [firstPage, firstPage + 1].filter((page) => page <= pdfDocument.numPages);
    const canvases = [leftCanvasRef.current, rightCanvasRef.current];
    const pageWidth = (dimensions.width - 56) / 2;
    const pageHeight = dimensions.height - 44;
    const outputScale = window.devicePixelRatio || 1;

    async function renderSpread() {
      for (let index = 0; index < pages.length; index += 1) {
        const canvas = canvases[index];
        if (!canvas) continue;

        const pdfPage = await pdfDocument.getPage(pages[index]);
        if (cancelled) return;
        const baseViewport = pdfPage.getViewport({ scale: 1 });
        const scale = Math.min(pageWidth / baseViewport.width, pageHeight / baseViewport.height);
        const viewport = pdfPage.getViewport({ scale });
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) throw new Error('Không thể hiển thị trang PDF.');

        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        const renderTask = pdfPage.render({
          canvasContext: context,
          viewport,
          transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0],
        });
        renderTasks.push(renderTask);
        await renderTask.promise;
      }
    }

    renderSpread().catch((renderError: unknown) => {
      if (!cancelled) setError(renderError instanceof Error ? renderError.message : 'Không thể hiển thị trang PDF.');
    });

    return () => {
      cancelled = true;
      renderTasks.forEach((task) => task.cancel());
    };
  }, [document, dimensions, firstPage]);

  return (
    <div
      ref={containerRef}
      className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#e8e2d7] px-4 py-5"
    >
      {error ? (
        <p role="alert" className="max-w-md rounded-lg bg-background p-4 text-sm text-destructive">{error}</p>
      ) : (
        <div className="flex max-h-full max-w-full items-center justify-center rounded-md shadow-2xl">
          <canvas
            ref={leftCanvasRef}
            aria-label={`Trang ${firstPage}`}
            onClick={() => onSelectPage(firstPage)}
            className={`max-h-full bg-white ${selectedPage === firstPage ? 'outline outline-2 outline-primary' : ''}`}
          />
          {firstPage + 1 <= (document?.numPages || 0) && (
            <canvas
              ref={rightCanvasRef}
              aria-label={`Trang ${firstPage + 1}`}
              onClick={() => onSelectPage(firstPage + 1)}
              className={`max-h-full bg-white ${selectedPage === firstPage + 1 ? 'outline outline-2 outline-primary' : ''}`}
            />
          )}
          {document && firstPage + 1 > document.numPages && <div className="w-5" />}
        </div>
      )}
    </div>
  );
}
