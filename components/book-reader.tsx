'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import {
  deleteBookAnnotation,
  getBookAnnotations,
  getBookPdf,
  saveBookAnnotation,
  type BookAnnotation,
} from '@/lib/book-library';
import { PdfBookSpread } from '@/components/pdf-book-spread';
import type { Book } from '@/lib/types';

interface BookReaderProps {
  book: Book | null;
  onClose: () => void;
  onPageChange: (page: number) => Promise<void>;
  onTotalPagesChange: (totalPages: number, currentPage: number) => Promise<void>;
}

export function BookReader({ book, onClose, onPageChange, onTotalPagesChange }: BookReaderProps) {
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfName, setPdfName] = useState('');
  const [annotations, setAnnotations] = useState<BookAnnotation[]>([]);
  const [page, setPage] = useState(1);
  const [notePage, setNotePage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [noteType, setNoteType] = useState<BookAnnotation['type']>('quote');
  const [noteText, setNoteText] = useState('');
  const [savingPage, setSavingPage] = useState(false);
  const [loading, setLoading] = useState(false);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  const pageAnnotations = useMemo(
    () => annotations.filter((annotation) => annotation.page === notePage),
    [annotations, notePage],
  );

  useEffect(() => {
    if (!book) return;

    let active = true;
    setLoading(true);
    const savedPage = Math.max(1, Math.min(book.current_page || 1, Math.max(1, book.total_pages)));
    const firstPage = Math.floor((savedPage - 1) / 2) * 2 + 1;
    setPage(firstPage);
    setNotePage(savedPage);
    setTotalPages(Math.max(1, book.total_pages));
    setPdfBlob(null);
    setPdfName('');

    Promise.all([getBookPdf(book.id), getBookAnnotations(book.id)])
      .then(([pdf, savedAnnotations]) => {
        if (!active) return;
        if (pdf) {
          setPdfBlob(pdf.blob);
          setPdfName(pdf.name);
        }
        setAnnotations(savedAnnotations);
      })
      .catch((error: unknown) => {
        if (active) toast.error(error instanceof Error ? error.message : 'Không thể tải dữ liệu sách.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [book]);

  async function changePage(direction: -1 | 1) {
    const next = Math.max(1, Math.min(Math.max(1, totalPages), page + direction * 2));
    if (next === page || savingPage || !book) return;
    setSavingPage(true);
    try {
      const progressPage = Math.min(next + 1, totalPages);
      await onPageChange(progressPage);
      setPage(next);
      setNotePage(progressPage);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật trang đã đọc.');
    } finally {
      setSavingPage(false);
    }
  }

  function handleSwipeEnd(x: number, y: number) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start) return;

    const deltaX = x - start.x;
    const deltaY = y - start.y;
    if (Math.abs(deltaX) < 48 || Math.abs(deltaX) < Math.abs(deltaY) * 1.2) return;
    void changePage(deltaX < 0 ? 1 : -1);
  }

  const handlePdfPageCount = useCallback(async (count: number) => {
    setTotalPages(count);
    const currentPage = Math.min(book?.current_page || 0, count);
    if (book && book.total_pages !== count) {
      try {
        await onTotalPagesChange(count, currentPage);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Không thể cập nhật tổng số trang.');
      }
    }
  }, [book, onTotalPagesChange]);

  async function addAnnotation() {
    if (!book || !noteText.trim()) {
      toast.error('Hãy nhập nội dung ghi chú.');
      return;
    }

    const annotation: BookAnnotation = {
      id: crypto.randomUUID(),
      bookId: book.id,
      page: notePage,
      type: noteType,
      text: noteText.trim(),
      createdAt: new Date().toISOString(),
    };

    try {
      await saveBookAnnotation(annotation);
      setAnnotations((current) => [...current, annotation].sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt)));
      setNoteText('');
      toast.success('Đã lưu ghi chú.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu ghi chú.');
    }
  }

  async function removeAnnotation(annotationId: string) {
    try {
      await deleteBookAnnotation(annotationId);
      setAnnotations((current) => current.filter((annotation) => annotation.id !== annotationId));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể xóa ghi chú.');
    }
  }

  return (
    <Dialog open={!!book} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[92vh] w-[calc(100vw-1rem)] max-w-7xl flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100vw-2rem)]">
        <DialogHeader className="flex shrink-0 flex-row items-center justify-between border-b px-5 py-4 pr-12">
          <div className="min-w-0">
            <DialogTitle className="truncate">{book?.title}</DialogTitle>
            <p className="mt-1 truncate text-sm text-muted-foreground">
              {book?.author || 'Chưa có tác giả'}{pdfName ? ` · ${pdfName}` : ''}
            </p>
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,0.7fr)] md:grid-cols-[minmax(0,1fr)_340px] md:grid-rows-1">
          <section className="flex min-h-0 flex-col bg-muted/40">
            {loading ? (
              <div className="flex flex-1 items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Đang mở sách...
              </div>
            ) : pdfBlob ? (
              <div
                role="region"
                aria-label="Sách PDF. Vuốt ngang để lật hai trang."
                tabIndex={0}
                className="flex min-h-0 flex-1 flex-col touch-pan-y focus:outline-none"
                onPointerDown={(event) => {
                  swipeStart.current = { x: event.clientX, y: event.clientY };
                }}
                onPointerUp={(event) => handleSwipeEnd(event.clientX, event.clientY)}
                onPointerCancel={() => { swipeStart.current = null; }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                    event.preventDefault();
                    void changePage(event.key === 'ArrowRight' ? 1 : -1);
                  }
                }}
              >
                <PdfBookSpread
                  key={book?.id}
                  file={pdfBlob}
                  firstPage={page}
                  selectedPage={notePage}
                  onPageCount={handlePdfPageCount}
                  onSelectPage={setNotePage}
                />
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                <BookOpen className="mb-4 h-12 w-12 text-muted-foreground/50" />
                <p className="font-medium">Sách chưa có tệp PDF</p>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  Hãy nhập PDF từ thư viện sách để lưu và đọc cuốn sách này.
                </p>
              </div>
            )}

            <div className="flex shrink-0 items-center justify-center gap-3 border-t bg-background px-4 py-3">
              <p className="text-sm text-muted-foreground">
                {pdfBlob ? 'Vuốt ngang để lật hai trang' : 'Nhập PDF từ thư viện để bắt đầu đọc'}
              </p>
              <span className="flex items-center gap-2 text-sm tabular-nums">
                Trang {page}{page + 1 <= totalPages ? `–${page + 1}` : ''} / {totalPages}
              </span>
            </div>
          </section>

          <aside className="flex min-h-0 flex-col border-l bg-background">
            <div className="border-b px-4 py-3">
              <h2 className="font-semibold">Ghi chú trang {notePage}</h2>
              <p className="mt-1 text-xs text-muted-foreground">Lưu câu trích dẫn hoặc phần tóm tắt.</p>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={noteType === 'quote' ? 'default' : 'outline'}
                  onClick={() => setNoteType('quote')}
                >
                  Trích dẫn
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={noteType === 'summary' ? 'default' : 'outline'}
                  onClick={() => setNoteType('summary')}
                >
                  Tóm tắt
                </Button>
              </div>
              <Textarea
                value={noteText}
                onChange={(event) => setNoteText(event.target.value)}
                placeholder={noteType === 'quote' ? 'Ghi lại câu nói đáng nhớ...' : 'Tóm tắt nội dung trang...'}
                rows={4}
              />
              <Button onClick={() => void addAnnotation()}>Lưu ghi chú</Button>

              <div className="mt-2 space-y-3">
                {pageAnnotations.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Chưa có ghi chú cho trang này.</p>
                ) : pageAnnotations.map((annotation) => (
                  <article key={annotation.id} className="rounded-lg border p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-primary">
                        {annotation.type === 'quote' ? 'Trích dẫn' : 'Tóm tắt'}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label="Xóa ghi chú"
                        onClick={() => void removeAnnotation(annotation.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <p className="whitespace-pre-wrap text-sm">{annotation.text}</p>
                  </article>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}
