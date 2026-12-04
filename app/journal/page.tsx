'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAppData } from '@/hooks/use-app-data';
import { supabase } from '@/lib/api';
import { todayStr, dateStr, formatVietnameseDate, getWeekDates } from '@/lib/scheduler';
import { JOURNAL_QUESTIONS } from '@/lib/constants';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Heart, Save, Calendar as CalendarIcon, CheckCircle2, Clock, FileDown, FileSpreadsheet } from 'lucide-react';
import { Document, HeadingLevel, Packer, Paragraph } from 'docx';
import { toast } from 'sonner';
import type { JournalEntry } from '@/lib/types';

export default function JournalPage() {
  const { settings, journalEntries, loading, refresh } = useAppData();
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [form, setForm] = useState<Record<string, string>>({});
  const [duration, setDuration] = useState(15);
  const [saving, setSaving] = useState(false);

  const ds = dateStr(selectedDate);
  const todayJournal = journalEntries.find((j) => j.entry_date === ds);
  const minMinutes = settings?.journal_min_min || 15;

  const isToday = ds === todayStr();
  const hasContent = Object.values(form).some((v) => v && v.trim().length > 0);
  const selectedWeek = useMemo(() => getWeekDates(selectedDate), [selectedDate]);
  const weekStart = dateStr(selectedWeek[0]);
  const weekEnd = dateStr(selectedWeek[6]);
  const weekEntries = useMemo(
    () => journalEntries
      .filter((entry) => entry.entry_date >= weekStart && entry.entry_date <= weekEnd)
      .sort((a, b) => a.entry_date.localeCompare(b.entry_date)),
    [journalEntries, weekStart, weekEnd]
  );

  useEffect(() => {
    if (todayJournal) {
      setForm({
        daily_summary: todayJournal.daily_summary || '',
        grateful_for: todayJournal.grateful_for || '',
        good_deed: todayJournal.good_deed || '',
        needs_improvement: todayJournal.needs_improvement || '',
        realization: todayJournal.realization || '',
        want_to_change: todayJournal.want_to_change || '',
        prayer: todayJournal.prayer || '',
      });
      setDuration(todayJournal.duration_min);
    } else {
      setForm({});
      setDuration(minMinutes);
    }
  }, [todayJournal, minMinutes]);

  // Last 30 days journal calendar
  const last30Days = useMemo(() => {
    const days: { date: Date; hasEntry: boolean; completed: boolean }[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const entry = journalEntries.find((j) => j.entry_date === dateStr(d));
      days.push({ date: d, hasEntry: !!entry, completed: entry?.completed || false });
    }
    return days;
  }, [journalEntries]);

  const journalDaysCount = journalEntries.filter((j) => j.completed).length;
  const last7Days = last30Days.slice(-7);
  const last7Completed = last7Days.filter((d) => d.completed).length;

  async function handleSave() {
    setSaving(true);
    try {
      const data = {
        entry_date: ds,
        daily_summary: form.daily_summary?.trim() || null,
        grateful_for: form.grateful_for?.trim() || null,
        good_deed: form.good_deed?.trim() || null,
        needs_improvement: form.needs_improvement?.trim() || null,
        realization: form.realization?.trim() || null,
        want_to_change: form.want_to_change?.trim() || null,
        prayer: form.prayer?.trim() || null,
        duration_min: duration,
        completed: hasContent,
        updated_at: new Date().toISOString(),
      };

      if (todayJournal) {
        const { error } = await supabase.from('journal_entries').update(data).eq('id', todayJournal.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('journal_entries').insert(data);
        if (error) throw error;
      }

      toast.success(hasContent ? 'Đã lưu và đánh dấu hoàn thành!' : 'Đã lưu nhật ký.');
      refresh();
    } catch {
      toast.error('Không thể lưu nhật ký.');
    } finally {
      setSaving(false);
    }
  }

  async function exportJournal(entries: JournalEntry[], format: 'word' | 'excel', period: 'day' | 'week') {
    if (entries.length === 0) {
      toast.error('Không có nội dung nhật ký trong khoảng thời gian này.');
      return;
    }

    const periodLabel = period === 'day' ? ds : `${weekStart}_${weekEnd}`;
    const download = (blob: Blob, extension: string) => {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `nhat-ky-${periodLabel}.${extension}`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    if (format === 'word') {
      try {
        const paragraphs = [
          new Paragraph({ text: 'Nhật ký thiêng liêng', heading: HeadingLevel.TITLE }),
          new Paragraph({ text: period === 'day' ? `Ngày ${ds}` : `Tuần ${weekStart} đến ${weekEnd}` }),
        ];

        for (const entry of entries) {
          paragraphs.push(new Paragraph({
            text: formatVietnameseDate(new Date(`${entry.entry_date}T00:00:00`)),
            heading: HeadingLevel.HEADING_1,
          }));
          for (const question of JOURNAL_QUESTIONS) {
            const value = entry[question.key as keyof JournalEntry];
            if (typeof value !== 'string' || !value.trim()) continue;
            paragraphs.push(new Paragraph({ text: question.label, heading: HeadingLevel.HEADING_2 }));
            for (const line of value.split(/\r?\n/)) {
              paragraphs.push(new Paragraph({ text: line || ' ' }));
            }
          }
          paragraphs.push(new Paragraph({
            text: `Thời gian: ${entry.duration_min} phút · Trạng thái: ${entry.completed ? 'Hoàn thành' : 'Chưa hoàn thành'}`,
          }));
        }

        const document = new Document({ sections: [{ children: paragraphs }] });
        download(await Packer.toBlob(document), 'docx');
      } catch (error) {
        console.error('Không thể xuất nhật ký Word:', error);
        toast.error('Không thể tạo tệp Word.');
      }
      return;
    }

    const csvEscape = (value: string) => {
      const safeValue = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
      return `"${safeValue.replace(/"/g, '""')}"`;
    };
    const headers = [
      'Ngày',
      ...JOURNAL_QUESTIONS.map((question) => question.label),
      'Thời gian (phút)',
      'Trạng thái',
    ];
    const rows = entries.map((entry) => [
      entry.entry_date,
      ...JOURNAL_QUESTIONS.map((question) => {
        const value = entry[question.key as keyof JournalEntry];
        return typeof value === 'string' ? value : '';
      }),
      String(entry.duration_min),
      entry.completed ? 'Hoàn thành' : 'Chưa hoàn thành',
    ]);
    const csv = [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
    download(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), 'csv');
  }

  if (loading) {
    return <div className="flex h-[60vh] items-center justify-center text-muted-foreground">Đang tải...</div>;
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Heart className="h-6 w-6 text-pink-500" />
          Nhật ký thiêng liêng
        </h1>
        <p className="mt-1 text-muted-foreground">
          Mục tiêu {minMinutes} phút mỗi ngày · lưu nhật ký có nội dung sẽ tự đánh dấu hoàn thành
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Xuất nội dung nhật ký</CardTitle>
          <CardDescription>
            Xuất Word (.docx) hoặc bảng CSV tương thích với Excel theo ngày ({ds}) hoặc tuần ({weekStart} – {weekEnd}).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => exportJournal(todayJournal ? [todayJournal] : [], 'word', 'day')}>
            <FileDown className="h-4 w-4" /> Word theo ngày
          </Button>
          <Button variant="outline" size="sm" onClick={() => exportJournal(todayJournal ? [todayJournal] : [], 'excel', 'day')}>
            <FileSpreadsheet className="h-4 w-4" /> Excel (CSV) theo ngày
          </Button>
          <Button variant="outline" size="sm" onClick={() => exportJournal(weekEntries, 'word', 'week')}>
            <FileDown className="h-4 w-4" /> Word theo tuần
          </Button>
          <Button variant="outline" size="sm" onClick={() => exportJournal(weekEntries, 'excel', 'week')}>
            <FileSpreadsheet className="h-4 w-4" /> Excel (CSV) theo tuần
          </Button>
        </CardContent>
      </Card>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-muted-foreground">
              <CalendarIcon className="h-4 w-4" />
              <span className="text-sm">7 ngày qua</span>
            </div>
            <p className="mt-2 text-2xl font-bold">{last7Completed}/7</p>
            <Progress value={(last7Completed / 7) * 100} className="mt-2 h-1.5" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-muted-foreground">
              <CheckCircle2 className="h-4 w-4" />
              <span className="text-sm">Tổng số nhật ký</span>
            </div>
            <p className="mt-2 text-2xl font-bold">{journalDaysCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Clock className="h-4 w-4" />
              <span className="text-sm">Mục tiêu</span>
            </div>
            <p className="mt-2 text-2xl font-bold">{minMinutes} phút</p>
          </CardContent>
        </Card>
      </div>

      {/* Calendar heatmap */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">30 ngày gần đây</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-1.5">
            {last30Days.map((d, i) => (
              <div
                key={i}
                className={`h-7 w-7 rounded text-[10px] flex items-center justify-center font-medium ${
                  d.completed
                    ? 'bg-pink-500 text-white'
                    : d.hasEntry
                    ? 'bg-pink-500/30 text-pink-700 dark:text-pink-300'
                    : 'bg-muted text-muted-foreground'
                }`}
                title={`${dateStr(d.date)} ${d.completed ? '(hoàn thành)' : ''}`}
              >
                {d.date.getDate()}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Journal entry form */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{formatVietnameseDate(selectedDate)}</CardTitle>
              <CardDescription>
                {todayJournal?.completed ? (
                  <Badge className="mt-1 bg-green-500/10 text-green-600 border-0">Đã hoàn thành</Badge>
                ) : (
                  <Badge variant="outline" className="mt-1">Chưa hoàn thành</Badge>
                )}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const d = new Date(selectedDate);
                  d.setDate(d.getDate() - 1);
                  setSelectedDate(d);
                }}
              >
                ←
              </Button>
              {isToday ? (
                <Badge>Hôm nay</Badge>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setSelectedDate(new Date())}>
                  Hôm nay
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const d = new Date(selectedDate);
                  d.setDate(d.getDate() + 1);
                  if (d <= new Date()) setSelectedDate(d);
                }}
              >
                →
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {JOURNAL_QUESTIONS.map((q) => (
            <div key={q.key} className="space-y-1.5">
              <Label className="text-sm font-medium">{q.label}</Label>
              <Textarea
                value={form[q.key] || ''}
                onChange={(e) => setForm({ ...form, [q.key]: e.target.value })}
                placeholder="Viết suy nghĩ của bạn..."
                rows={q.key === 'daily_summary' ? 5 : 3}
                className={q.key === 'daily_summary' ? 'min-h-32 resize-y' : 'resize-none'}
              />
            </div>
          ))}

          <div className="flex items-center gap-3 rounded-lg border border-border p-3">
            <Label className="text-sm font-medium shrink-0">Thời gian:</Label>
            <Input
              type="number"
              value={duration}
              onChange={(e) => setDuration(parseInt(e.target.value) || 0)}
              className="w-24"
              min={0}
            />
            <span className="text-sm text-muted-foreground">phút</span>
          </div>

          <Button onClick={handleSave} disabled={saving}>
            <Save className="h-4 w-4" /> Lưu nhật ký
          </Button>
        </CardContent>
      </Card>

      {/* Recent entries */}
      {journalEntries.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Nhật ký gần đây</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {journalEntries.slice(0, 5).map((entry) => (
              <div
                key={entry.id}
                className="cursor-pointer rounded-lg border border-border p-3 hover:bg-muted/50 transition-colors"
                onClick={() => {
                  setSelectedDate(new Date(entry.entry_date + 'T00:00:00'));
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    {formatVietnameseDate(new Date(entry.entry_date + 'T00:00:00'))}
                  </span>
                  {entry.completed && <CheckCircle2 className="h-4 w-4 text-green-500" />}
                </div>
                {(entry.daily_summary || entry.grateful_for) && (
                  <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                    {entry.daily_summary || `Biết ơn: ${entry.grateful_for}`}
                  </p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
