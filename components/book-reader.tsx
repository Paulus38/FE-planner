'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FileUp, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  deleteBookAnnotation,
  getBookAnnotations,
  getBookPdf,
  saveBookAnnotation,
  saveBookPdf,
  validateBookPdf,
  type BookAnnotation,
} from '@/lib/book-library';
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
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<BookAnnotation[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [noteType, setNoteType] = useState<BookAnnotation['type']>('quote');
  const [noteText, setNoteText] = useState('');
  const [savingPage, setSavingPage] = useState(false);
  const [loading, setLoading] = useState(false);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  const pageAnnotations = useMemo(
    () => annotations.filter((annotation) => annotation.page === page),
    [annotations, page],
  );

  useEffect(() => {
    if (!book) return;

    let active = true;
    setLoading(true);
    setPage(Math.max(1, Math.min(book.current_page || 1, Math.max(1, book.total_pages))));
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

  useEffect(() => {
    if (!pdfBlob) {
      setPdfUrl(null);
      return;
    }

    const url = URL.createObjectURL(pdfBlob);
    setPdfUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pdfBlob]);

  async function handlePdfImport(file?: File) {
    if (!book || !file) return;
    try {
      await validateBookPdf(file);
      await saveBookPdf(book.id, file);
      setPdfName(file.name);
      setPdfBlob(file);
      toast.success('Đã thêm PDF vào thư viện trên thiết bị này.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể lưu tệp PDF.');
    }
  }

  async function changePage(nextPage: number) {
    const next = Math.max(1, Math.min(Math.max(1, totalPages), nextPage));
    if (next === page || savingPage || !book) return;
    setSavingPage(true);
    try {
      await onPageChange(next);
      setPage(next);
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
    void changePage(page + (deltaX < 0 ? 1 : -1));
  }

  async function saveTotalPages() {
    if (!book) return;
    if (!Number.isInteger(totalPages) || totalPages < 1) {
      setTotalPages(Math.max(1, book.total_pages));
      toast.error('Số trang phải lớn hơn 0.');
      return;
    }

    const currentPage = Math.min(page, totalPages);
    try {
      await onTotalPagesChange(totalPages, currentPage);
      setPage(currentPage);
    } catch (error) {
      setTotalPages(Math.max(1, book.total_pages));
      toast.error(error instanceof Error ? error.message : 'Không thể cập nhật tổng số trang.');
    }
  }

  async function addAnnotation() {
    if (!book || !noteText.trim()) {
      toast.error('Hãy nhập nội dung ghi chú.');
      return;
    }

    const annotation: BookAnnotation = {
      id: crypto.randomUUID(),
      bookId: book.id,
      page,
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
          {book && (
            <div className="mr-2 flex shrink-0 items-center gap-2">
              <Label htmlFor="reader-pdf-upload" className="sr-only">Chọn PDF</Label>
              <Input
                id="reader-pdf-upload"
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(event) => {
                  void handlePdfImport(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              <Button variant="outline" size="sm" onClick={() => document.getElementById('reader-pdf-upload')?.click()}>
                <FileUp className="mr-2 h-4 w-4" /> {pdfBlob ? 'Đổi PDF' : 'Nhập PDF'}
              </Button>
            </div>
          )}
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,0.7fr)] md:grid-cols-[minmax(0,1fr)_340px] md:grid-rows-1">
          <section className="flex min-h-0 flex-col bg-muted/40">
            {loading ? (
              <div className="flex flex-1 items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Đang mở sách...
              </div>
            ) : pdfUrl ? (
              <div className="relative min-h-0 flex-1 bg-white">
                <iframe
                  key={`${book?.id}-${page}`}
                  title={`Đọc ${book?.title || 'sách PDF'}`}
                  src={`${pdfUrl}#page=${page}&toolbar=0`}
                  className="absolute inset-0 h-full w-full border-0"
                  tabIndex={-1}
                />
                <div
                  role="region"
                  aria-label="Vuốt sang trái hoặc phải để lật trang PDF. Có thể dùng phím mũi tên."
                  tabIndex={0}
                  className="absolute inset-0 z-10 touch-pan-y cursor-grab active:cursor-grabbing"
                  onPointerDown={(event) => {
                    swipeStart.current = { x: event.clientX, y: event.clientY };
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerUp={(event) => handleSwipeEnd(event.clientX, event.clientY)}
                  onPointerCancel={() => { swipeStart.current = null; }}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                      event.preventDefault();
                      void changePage(page + (event.key === 'ArrowRight' ? 1 : -1));
                    }
                  }}
                />
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                <BookOpen className="mb-4 h-12 w-12 text-muted-foreground/50" />
                <p className="font-medium">Chưa có tệp PDF</p>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  Nhập PDF để đọc và ghi chú theo từng trang. Tệp được lưu riêng trên trình duyệt của thiết bị này.
                </p>
                <Button className="mt-4" onClick={() => document.getElementById('reader-pdf-upload')?.click()}>
                  <FileUp className="mr-2 h-4 w-4" /> Chọn tệp PDF
                </Button>
              </div>
            )}

            <div className="flex shrink-0 items-center justify-center gap-3 border-t bg-background px-4 py-3">
              <p className="text-sm text-muted-foreground">
                {pdfUrl ? 'Vuốt sang trái/phải để lật trang' : 'Nhập PDF để bắt đầu đọc'}
              </p>
              <span className="flex items-center gap-2 text-sm tabular-nums">
                Trang {page} /
                <Input
                  type="number"
                  min={1}
                  aria-label="Tổng số trang"
                  className="h-8 w-20 px-2 text-center"
                  value={totalPages}
                  onChange={(event) => setTotalPages(Number(event.target.value))}
                  onBlur={() => void saveTotalPages()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
              </span>
            </div>
          </section>

          <aside className="flex min-h-0 flex-col border-l bg-background">
            <div className="border-b px-4 py-3">
              <h2 className="font-semibold">Ghi chú trang {page}</h2>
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
