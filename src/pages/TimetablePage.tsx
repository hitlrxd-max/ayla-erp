import {useEffect, useState} from 'react';
import {Check, Clock, Printer, Wand2} from 'lucide-react';
import {
  autoGenerateTimetable,
  getPeriodTimings,
  getSections,
  getSubjects,
  getTeachers,
  getTimetableSlots,
  savePeriodTimings,
  saveTimetableSlot,
} from '../db/repository';
import type {PeriodTiming, Section, Subject, Teacher, TimetableSlot} from '../types';
import {getDayName} from '../utils/format';
import {
  ConfirmModal,
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui';
import {
  PrintPreviewModal,
  ReportCardSection,
  ReportDataTable,
} from '../components/PrintableReportLayout';

const BLANK_TIMINGS_TEMPLATE: PeriodTiming[] = [
  {period_no: 1, label: 'الحصة 1', start_time: '08:00', end_time: '08:45'},
  {period_no: 2, label: 'الحصة 2', start_time: '08:50', end_time: '09:35'},
  {period_no: 3, label: 'الحصة 3', start_time: '09:40', end_time: '10:25'},
  {period_no: 4, label: 'الحصة 4', start_time: '10:45', end_time: '11:30'},
  {period_no: 5, label: 'الحصة 5', start_time: '11:35', end_time: '12:20'},
  {period_no: 6, label: 'الحصة 6', start_time: '12:25', end_time: '13:10'},
  {period_no: 7, label: 'الحصة 7', start_time: '13:15', end_time: '14:00'},
];

export function TimetablePage({
  refreshKey,
  onNotify,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
}) {
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [timings, setTimings] = useState<PeriodTiming[]>([]);
  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState<number>(0);

  const [slotModal, setSlotModal] = useState<{day: number; period: number} | null>(null);
  const [slotForm, setSlotForm] = useState<{subject_id: number | ''; teacher_id: number | ''}>({
    subject_id: '',
    teacher_id: '',
  });
  const [timingModal, setTimingModal] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadMeta = async () => {
    const [sec, sub, tc, tm] = await Promise.all([
      getSections(),
      getSubjects(),
      getTeachers(),
      getPeriodTimings(),
    ]);
    setSections(sec);
    setSubjects(sub);
    setTeachers(tc);
    setTimings(tm.length > 0 ? tm : BLANK_TIMINGS_TEMPLATE);
    const activeSec = sec.find((s) => s.id === selectedSectionId)?.id ?? sec[0]?.id ?? 0;
    setSelectedSectionId(activeSec);
    setSlots(activeSec ? await getTimetableSlots(activeSec) : []);
  };

  useEffect(() => {
    void loadMeta();
  }, [refreshKey]);

  useEffect(() => {
    if (!selectedSectionId) return;
    void getTimetableSlots(selectedSectionId).then(setSlots);
  }, [selectedSectionId]);

  const getSlot = (day: number, period: number) =>
    slots.find((s) => s.day_of_week === day && s.period_no === period);

  const openCell = (day: number, period: number) => {
    const existing = getSlot(day, period);
    setSlotForm({
      subject_id: existing?.subject_id ?? '',
      teacher_id: existing?.teacher_id ?? '',
    });
    setSlotModal({day, period});
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slotModal || saving) return;
    setSaving(true);
    try {
      await saveTimetableSlot(
        selectedSectionId,
        slotModal.day,
        slotModal.period,
        slotForm.subject_id ? Number(slotForm.subject_id) : null,
        slotForm.teacher_id ? Number(slotForm.teacher_id) : null
      );
      setSlotModal(null);
      setSlots(await getTimetableSlots(selectedSectionId));
      onNotify('success', 'تم تحديث الحصة بنجاح.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ الحصة (تحقق من تعارض المعلم).');
    } finally {
      setSaving(false);
    }
  };

  const runAutoGenerate = async () => {
    if (saving || !selectedSectionId) return;
    setSaving(true);
    try {
      const res = await autoGenerateTimetable(selectedSectionId);
      setConfirmOverwrite(false);
      setSlots(await getTimetableSlots(selectedSectionId));
      const notes: string[] = [`تم توليد ${res.assigned} حصة`];
      if (res.unassignedTeacherSlots > 0) {
        notes.push(`${res.unassignedTeacherSlots} حصة بدون معلم مطابق`);
      }
      if (res.conflictsAvoided > 0) {
        notes.push(`تم تجنب ${res.conflictsAvoided} تعارض`);
      }
      onNotify('success', `${notes.join(' — ')}.`);
    } catch (err) {
      setConfirmOverwrite(false);
      onNotify('error', err instanceof Error ? err.message : 'تعذر توليد الجدول تلقائياً.');
    } finally {
      setSaving(false);
    }
  };

  const handleAutoGenerate = async () => {
    if (!selectedSectionId) {
      onNotify('error', 'الرجاء إضافة صف وشعبة أولاً.');
      return;
    }
    if (subjects.length === 0) {
      onNotify('error', 'الرجاء إضافة المواد الدراسية أولاً قبل توليد الجدول.');
      return;
    }
    if (slots.length > 0) {
      setConfirmOverwrite(true);
      return;
    }
    await runAutoGenerate();
  };

  const handleSaveTimings = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await savePeriodTimings(timings);
      setTimingModal(false);
      onNotify('success', 'تم حفظ توقيت الحصص.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ توقيت الحصص.');
    } finally {
      setSaving(false);
    }
  };

  const selectedSectionLabel = sections.find((s) => s.id === selectedSectionId);

  return (
    <div className="space-y-4">
      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            className="min-w-[180px] rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-sm font-semibold"
            value={selectedSectionId}
            onChange={(e) => setSelectedSectionId(Number(e.target.value))}
          >
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.grade_name} / {s.name}
              </option>
            ))}
          </select>

          <button type="button" onClick={handleAutoGenerate} className={primaryBtnClass}>
            <Wand2 className="h-4 w-4" />
            توليد الجدول تلقائياً
          </button>

          <button type="button" onClick={() => setPrintOpen(true)} className={secondaryBtnClass}>
            <Printer className="h-4 w-4" />
            طباعة الجدول
          </button>

          <button type="button" onClick={() => setTimingModal(true)} className={secondaryBtnClass}>
            <Clock className="h-4 w-4" />
            توقيت الحصص
          </button>
        </div>

        <span className="text-xs text-[#6E5A7F]">انقر على أي خانة (فارغة أو ممتلئة) لتعديلها</span>
      </div>

      {/* 7-Period Weekly Matrix */}
      <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        {sections.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="لا توجد بيانات بعد"
              description="أضف الصفوف والشعب والمواد الدراسية أولاً لإنشاء الجدول الدراسي الأسبوعي."
            />
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-center text-sm">
            <thead>
              <tr className="bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="w-28 border-b border-l border-[#EBDDF4] px-3 py-3">اليوم</th>
                {timings.map((t) => (
                  <th key={t.period_no} className="border-b border-l border-[#EBDDF4] px-2 py-2.5 last:border-l-0">
                    <div>{t.label}</div>
                    <div className="mt-0.5 text-[10px] font-normal tabular-nums text-[#6E5A7F]" dir="ltr">
                      {t.start_time} - {t.end_time}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2, 3, 4].map((day) => (
                <tr key={day} className="border-b border-[#EBDDF4] last:border-b-0">
                  <td className="border-l border-[#EBDDF4] bg-[#F6EEFB] px-3 py-4 font-bold text-[#1F0D30]">
                    {getDayName(day)}
                  </td>
                  {timings.map((t) => {
                    const slot = getSlot(day, t.period_no);
                    return (
                      <td
                        key={t.period_no}
                        onClick={() => openCell(day, t.period_no)}
                        className="cursor-pointer border-l border-[#EBDDF4] p-2 transition hover:bg-[#4C0585]/5 last:border-l-0"
                      >
                        {slot?.subject_name ? (
                          <div className="rounded-lg border border-[#4C0585]/20 bg-[#4C0585]/10 px-2 py-2">
                            <div className="text-xs font-bold text-[#1F0D30]">{slot.subject_name}</div>
                            <div className="mt-0.5 text-[10px] text-[#4C0585] font-semibold">
                              {slot.teacher_name || 'غير محدد'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-[#B997D0]">-</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {/* Edit Slot Modal */}
      <Modal
        open={Boolean(slotModal)}
        title={slotModal ? `تعديل ${getDayName(slotModal.day)} — الحصة ${slotModal.period}` : ''}
        onClose={() => setSlotModal(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveSlot} className="space-y-4">
          <div>
            <label className={labelClass}>المادة</label>
            <select
              className={inputClass}
              value={slotForm.subject_id}
              onChange={(e) => setSlotForm({...slotForm, subject_id: e.target.value ? Number(e.target.value) : ''})}
            >
              <option value="">-- حصة فارغة --</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>المعلم</label>
            <select
              className={inputClass}
              value={slotForm.teacher_id}
              onChange={(e) => setSlotForm({...slotForm, teacher_id: e.target.value ? Number(e.target.value) : ''})}
            >
              <option value="">-- غير محدد --</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setSlotModal(null)} className={secondaryBtnClass} disabled={saving}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass} disabled={saving}>
              <Check className="h-4 w-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Period Timings Modal */}
      <Modal open={timingModal} title="توقيت الحصص" onClose={() => setTimingModal(false)} maxWidth="max-w-lg">
        <div className="space-y-2.5">
          {timings.map((t, idx) => (
            <div key={t.period_no} className="grid grid-cols-3 items-center gap-3">
              <span className="text-sm font-bold text-[#1F0D30]">{t.label}</span>
              <div dir="ltr">
                <input
                  type="time"
                  className={`${inputClass} text-left tabular-nums`}
                  value={t.start_time}
                  onChange={(e) => {
                    const copy = [...timings];
                    copy[idx] = {...copy[idx], start_time: e.target.value};
                    setTimings(copy);
                  }}
                />
              </div>
              <div dir="ltr">
                <input
                  type="time"
                  className={`${inputClass} text-left tabular-nums`}
                  value={t.end_time}
                  onChange={(e) => {
                    const copy = [...timings];
                    copy[idx] = {...copy[idx], end_time: e.target.value};
                    setTimings(copy);
                  }}
                />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-5 flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
          <button type="button" onClick={() => setTimingModal(false)} className={secondaryBtnClass} disabled={saving}>
            إلغاء
          </button>
          <button type="button" onClick={handleSaveTimings} className={primaryBtnClass} disabled={saving}>
            {saving ? 'جاري الحفظ...' : 'حفظ التوقيت'}
          </button>
        </div>
      </Modal>

      <ConfirmModal
        open={confirmOverwrite}
        title="استبدال الجدول الحالي؟"
        message="يحتوي جدول هذه الشعبة على حصص مسجلة بالفعل. هل تريد استبدالها بتوليد تلقائي جديد (7 حصص × 5 أيام مع منع تعارض المعلمين)؟"
        confirmLabel="نعم، استبدل الجدول"
        onCancel={() => setConfirmOverwrite(false)}
        onConfirm={() => void runAutoGenerate()}
      />

      <PrintPreviewModal
        open={printOpen}
        title="الجدول الدراسي الأسبوعي"
        subtitle={
          selectedSectionLabel ? `${selectedSectionLabel.grade_name} / ${selectedSectionLabel.name}` : undefined
        }
        orientation="landscape"
        referenceCode={selectedSectionId ? `TT-${selectedSectionId}` : undefined}
        signatureRightLabel="ختم وتوقيع الإدارة / الشؤون التعليمية"
        signatureLeftLabel="توقيع رائد الصف"
        onClose={() => setPrintOpen(false)}
      >
        <ReportCardSection title="مصفوفة الحصص الأسبوعية">
          <ReportDataTable
            compact
            headers={['اليوم', ...timings.map((t) => `${t.label} (${t.start_time}-${t.end_time})`)]}
            rows={[0, 1, 2, 3, 4].map((day) => [
              getDayName(day),
              ...timings.map((t) => {
                const slot = getSlot(day, t.period_no);
                return slot?.subject_name
                  ? `${slot.subject_name} (${slot.teacher_name || 'غير محدد'})`
                  : '—';
              }),
            ])}
            centerColumns={timings.map((_, i) => i + 1)}
          />
        </ReportCardSection>
      </PrintPreviewModal>
    </div>
  );
}
