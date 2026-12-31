import {useEffect, useState} from 'react';
import {
  BookOpenText,
  CalendarClock,
  Check,
  Copy,
  FileText,
  MessageSquare,
  Save,
  Send,
} from 'lucide-react';
import type {
  DailyManagerSummary,
  TimetableSlot,
  WhatsAppLessonDetail,
  WhatsAppSectionMapping,
  WhatsAppSettings,
  WhatsAppTemplate,
} from '../../types';
import {
  buildDailyManagerSummary,
  createWhatsAppLog,
  getLessonDetailsForDate,
  getTodayLessonsForSection,
  saveLessonDetailsForDate,
  saveWhatsAppDraft,
  saveWhatsAppSettings,
} from '../../db/whatsappRepository';
import {formatCurrencyFixed, getDayName, getTodayISO} from '../../utils/format';
import {
  applySignature,
  applyTemplateVariables,
  buildWhatsAppUrl,
  copyTextToClipboard,
  getTodayTimetableDay,
  isSafeHttpUrl,
  isValidWhatsAppPhone,
  launchWhatsAppLink,
  normalizePhoneForWhatsApp,
} from '../../utils/whatsapp';
import {
  inputClass,
  labelClass,
  lavenderBtnClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui';

interface LessonDraftRow {
  subject_name: string;
  lesson_note: string;
  homework_note: string;
  exam_note: string;
  memorization_note: string;
}

export function DailyAnnouncementTab({
  mappings,
  templates,
  settings,
  onSettingsUpdated,
  onChanged,
  onNotify,
}: {
  mappings: WhatsAppSectionMapping[];
  templates: WhatsAppTemplate[];
  settings: WhatsAppSettings;
  onSettingsUpdated: (next: WhatsAppSettings) => void;
  onChanged: () => void;
  onNotify: (t: 'success' | 'error', m: string) => void;
}) {
  const todayISO = getTodayISO();
  const todayDayName = getDayName(getTodayTimetableDay());

  const [selectedSectionId, setSelectedSectionId] = useState<number>(0);
  const [todayLessons, setTodayLessons] = useState<TimetableSlot[]>([]);
  const [lessonDetails, setLessonDetails] = useState<WhatsAppLessonDetail[]>([]);
  const [announcement, setAnnouncement] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');

  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [draftLessonRows, setDraftLessonRows] = useState<LessonDraftRow[]>([]);
  const [savingDetails, setSavingDetails] = useState(false);

  const [managerPhone, setManagerPhone] = useState(settings.manager_phone || '');
  const [summaryPreview, setSummaryPreview] = useState<DailyManagerSummary | null>(null);
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);

  useEffect(() => {
    setManagerPhone(settings.manager_phone || '');
  }, [settings.manager_phone]);

  useEffect(() => {
    if (mappings.length === 0) {
      setSelectedSectionId(0);
      return;
    }
    if (!selectedSectionId || !mappings.some((m) => m.section_id === selectedSectionId)) {
      setSelectedSectionId(mappings[0].section_id);
    }
  }, [mappings, selectedSectionId]);

  const loadSectionData = async (secId: number) => {
    if (!secId) {
      setTodayLessons([]);
      setLessonDetails([]);
      return;
    }
    const [lessons, details] = await Promise.all([
      getTodayLessonsForSection(secId),
      getLessonDetailsForDate(secId, todayISO),
    ]);
    setTodayLessons(lessons);
    setLessonDetails(details);
  };

  useEffect(() => {
    void loadSectionData(selectedSectionId);
  }, [selectedSectionId, todayISO]);

  const activeMapping = mappings.find((m) => m.section_id === selectedSectionId) ?? null;

  const openDetailsModal = () => {
    const subjectNames: string[] = [];
    todayLessons.forEach((slot) => {
      if (slot.subject_name && !subjectNames.includes(slot.subject_name)) {
        subjectNames.push(slot.subject_name);
      }
    });
    lessonDetails.forEach((d) => {
      if (!subjectNames.includes(d.subject_name)) subjectNames.push(d.subject_name);
    });

    if (subjectNames.length === 0) {
      setDraftLessonRows([
        {
          subject_name: '',
          lesson_note: '',
          homework_note: '',
          exam_note: '',
          memorization_note: '',
        },
      ]);
    } else {
      setDraftLessonRows(
        subjectNames.map((name) => {
          const found = lessonDetails.find((d) => d.subject_name === name);
          return {
            subject_name: name,
            lesson_note: found?.lesson_note ?? '',
            homework_note: found?.homework_note ?? '',
            exam_note: found?.exam_note ?? '',
            memorization_note: found?.memorization_note ?? '',
          };
        })
      );
    }
    setDetailsModalOpen(true);
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSectionId) {
      onNotify('error', 'الرجاء اختيار الشعبة أولاً.');
      return;
    }
    setSavingDetails(true);
    try {
      await saveLessonDetailsForDate(selectedSectionId, todayISO, draftLessonRows);
      await loadSectionData(selectedSectionId);
      setDetailsModalOpen(false);
      onNotify('success', 'تم حفظ تفاصيل دروس اليوم.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ تفاصيل الدروس.');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleTemplateSelect = (tplId: string) => {
    setSelectedTemplateId(tplId);
    if (!tplId) return;
    const tpl = templates.find((t) => String(t.id) === tplId);
    if (!tpl) return;
    const rendered = applyTemplateVariables(tpl.body, {
      sectionLabel: activeMapping?.label ?? '',
      date: todayISO,
    });
    setAnnouncement(rendered);
  };

  const composeDailySummaryMessage = (): string => {
    const parts: string[] = [];
    const targetTitle = activeMapping?.label ? ` — ${activeMapping.label}` : '';
    parts.push(`📚 ملخص اليوم (${todayDayName} ${todayISO})${targetTitle}`);

    if (todayLessons.length > 0) {
      parts.push('');
      parts.push('الحصص المقررة اليوم:');
      todayLessons.forEach((slot, idx) => {
        const name = slot.subject_name || 'مادة';
        const line = `${idx + 1}. ${name}`;
        parts.push(line);
        const det = lessonDetails.find((d) => d.subject_name === name);
        if (det) {
          if (det.lesson_note) parts.push(`   • الدرس: ${det.lesson_note}`);
          if (det.homework_note) parts.push(`   • الواجب: ${det.homework_note}`);
          if (det.exam_note) parts.push(`   • الاختبار: ${det.exam_note}`);
          if (det.memorization_note) parts.push(`   • الحفظ: ${det.memorization_note}`);
        }
      });
    } else if (lessonDetails.length > 0) {
      parts.push('');
      parts.push('تفاصيل الدروس:');
      lessonDetails.forEach((det, idx) => {
        parts.push(`${idx + 1}. ${det.subject_name}`);
        if (det.lesson_note) parts.push(`   • الدرس: ${det.lesson_note}`);
        if (det.homework_note) parts.push(`   • الواجب: ${det.homework_note}`);
        if (det.exam_note) parts.push(`   • الاختبار: ${det.exam_note}`);
        if (det.memorization_note) parts.push(`   • الحفظ: ${det.memorization_note}`);
      });
    } else {
      parts.push('');
      parts.push('لا يوجد جدول حصص مسجل لهذا اليوم.');
    }

    if (announcement.trim()) {
      parts.push('');
      parts.push('📢 إعلان / تذكير:');
      parts.push(announcement.trim());
    }

    return applySignature(parts.join('\n'), settings.school_signature);
  };

  const dispatchGroupMessage = async (body: string, labelSuffix = '') => {
    if (!body.trim()) {
      onNotify('error', 'لا يوجد محتوى لإرساله.');
      return;
    }
    const targetLabel = activeMapping
      ? `${activeMapping.group_name || activeMapping.label}${labelSuffix}`
      : `إعلان عام${labelSuffix}`;

    const copied = await copyTextToClipboard(body);
    const groupLink = activeMapping?.invite_link?.trim() ?? '';

    if (groupLink && isSafeHttpUrl(groupLink)) {
      launchWhatsAppLink(groupLink);
      await createWhatsAppLog({
        section_id: activeMapping?.section_id ?? null,
        recipient_label: targetLabel,
        recipient_phone: '',
        message_body: body,
        status: 'أُرسلت',
        channel: 'group_link',
      });
      onNotify(
        'success',
        copied
          ? 'تم نسخ الرسالة وفتح رابط مجموعة واتساب.'
          : 'تم فتح رابط المجموعة وتسجيل الرسالة في السجل.'
      );
      onChanged();
      return;
    }

    const fallbackPhone = settings.connected_phone?.trim() ?? '';
    const waUrl = fallbackPhone
      ? buildWhatsAppUrl(fallbackPhone, body, settings.default_country_code)
      : null;

    if (waUrl) {
      launchWhatsAppLink(waUrl);
      await createWhatsAppLog({
        section_id: activeMapping?.section_id ?? null,
        recipient_label: targetLabel,
        recipient_phone: fallbackPhone,
        message_body: body,
        status: 'أُرسلت',
        channel: 'wa.me',
      });
      onNotify('success', 'تم فتح واتساب بنص الرسالة وتسجيلها في السجل.');
      onChanged();
      return;
    }

    await createWhatsAppLog({
      section_id: activeMapping?.section_id ?? null,
      recipient_label: targetLabel,
      recipient_phone: '',
      message_body: body,
      status: copied ? 'أُرسلت' : 'فشلت',
      failure_reason: copied ? '' : 'تعذر النسخ ولا يوجد رابط مجموعة مربوط',
      channel: 'copy',
    });
    onNotify(
      copied ? 'success' : 'error',
      copied
        ? 'تم نسخ نص الرسالة وحفظها في السجل. اربط مجموعة الشعبة لفتحها مباشرة.'
        : 'تعذر إرسال أو نسخ الرسالة.'
    );
    onChanged();
  };

  const handleSaveAsDraft = async () => {
    const body = composeDailySummaryMessage();
    if (!announcement.trim() && todayLessons.length === 0 && lessonDetails.length === 0) {
      onNotify('error', 'الرجاء كتابة إعلان أو إضافة تفاصيل دروس قبل الحفظ كمسودة.');
      return;
    }
    const targetLabel = activeMapping
      ? activeMapping.group_name || activeMapping.label
      : 'إعلان يومي عام';
    await saveWhatsAppDraft({
      section_id: activeMapping?.section_id ?? null,
      target_label: targetLabel,
      target_phone: '',
      target_link: activeMapping?.invite_link ?? '',
      message_body: body,
      scheduled_at: scheduledAt,
    });
    setScheduledAt('');
    onNotify('success', 'تم حفظ الإعلان كمسودة بنجاح.');
    onChanged();
  };

  const handlePrepareManagerSummary = async () => {
    const trimmedPhone = managerPhone.trim();
    if (trimmedPhone) {
      const normalized = normalizePhoneForWhatsApp(trimmedPhone, settings.default_country_code);
      if (!isValidWhatsAppPhone(normalized)) {
        onNotify('error', 'رقم المدير غير صالح. يرجى التأكد من كتابة الرقم بشكل صحيح.');
        return;
      }
      if (trimmedPhone !== settings.manager_phone) {
        const updated = await saveWhatsAppSettings({
          connected_phone: settings.connected_phone,
          manager_phone: trimmedPhone,
          school_signature: settings.school_signature,
          default_country_code: settings.default_country_code,
          mode: settings.mode,
        });
        onSettingsUpdated(updated);
      }
    }

    const summary = await buildDailyManagerSummary(settings.school_signature);
    setSummaryPreview(summary);
    setSummaryModalOpen(true);
  };

  const handleSendManagerSummary = async () => {
    if (!summaryPreview) return;
    const phone = managerPhone.trim();
    const copied = await copyTextToClipboard(summaryPreview.message);
    const waUrl = phone
      ? buildWhatsAppUrl(phone, summaryPreview.message, settings.default_country_code)
      : null;

    if (waUrl) {
      launchWhatsAppLink(waUrl);
      await createWhatsAppLog({
        recipient_label: 'ملخص اليوم للمدير',
        recipient_phone: phone,
        message_body: summaryPreview.message,
        status: 'أُرسلت',
        channel: 'wa.me',
      });
      onNotify('success', 'تم فتح محادثة واتساب المدير وتسجيل الرسالة.');
      setSummaryModalOpen(false);
      onChanged();
      return;
    }

    await createWhatsAppLog({
      recipient_label: 'ملخص اليوم للمدير',
      recipient_phone: phone,
      message_body: summaryPreview.message,
      status: copied ? 'أُرسلت' : 'فشلت',
      failure_reason: phone ? 'رقم الهاتف غير صالح' : 'لم يتم إدخال رقم المدير',
      channel: 'copy',
    });
    onNotify(
      copied ? 'success' : 'error',
      copied
        ? 'تم نسخ ملخص اليوم للمدير. أضف رقم المدير لفتحه مباشرة عبر wa.me.'
        : 'تعذر تجهيز الإرسال.'
    );
    setSummaryModalOpen(false);
    onChanged();
  };

  const handleSaveManagerDraft = async () => {
    if (!summaryPreview) return;
    await saveWhatsAppDraft({
      section_id: null,
      target_label: 'ملخص اليوم للمدير',
      target_phone: managerPhone.trim(),
      target_link: '',
      message_body: summaryPreview.message,
      scheduled_at: '',
    });
    setSummaryModalOpen(false);
    onNotify('success', 'تم حفظ ملخص اليوم للمدير في المسودات.');
    onChanged();
  };

  return (
    <div className="space-y-4">
      {/* Daily Group Announcement Card */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)] space-y-4">
        <div>
          <h2 className="text-base font-bold text-[#4C0585]">الإعلان اليومي للمجموعة</h2>
          <p className="mt-0.5 text-xs text-[#6E5A7F]">
            دروس اليوم تُضاف تلقائياً من الجدول الدراسي — اختيارياً أضف تفاصيل كل مادة (الدرس / الواجب / الاختبار / الحفظ) ثم أرسل ملخصاً واحداً للمجموعة.
          </p>
        </div>

        {/* Section Selector */}
        {mappings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D5BBE6] bg-[#FCF9FE] px-4 py-3 text-xs font-semibold text-[#6E5A7F]">
            لا توجد صفوف أو شُعب مضافة بعد — يمكنك إرسال إعلان عام أو إضافة الشُعب أولاً من الإعداد الدراسي.
          </div>
        ) : (
          <div className="max-w-md">
            <select
              value={selectedSectionId}
              onChange={(e) => setSelectedSectionId(Number(e.target.value))}
              className={inputClass}
              aria-label="اختيار الصف والشعبة"
            >
              {mappings.map((m) => (
                <option key={m.section_id} value={m.section_id}>
                  {m.label}
                  {m.group_name ? ` — (${m.group_name})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Today's Lessons Callout */}
        <div className="rounded-xl border border-[#EBDDF4] bg-[#F6EEFB]/75 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[#4C0585]">
                دروس اليوم ({todayDayName}):
              </div>
              {todayLessons.length === 0 ? (
                <p className="mt-1 text-xs text-[#6E5A7F]">
                  لا يوجد جدول لهذا اليوم لهذه الشعبة
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  {todayLessons.map((slot) => {
                    const hasDetail = lessonDetails.some(
                      (d) =>
                        d.subject_name === slot.subject_name &&
                        (d.lesson_note || d.homework_note || d.exam_note || d.memorization_note)
                    );
                    return (
                      <span
                        key={slot.id}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          hasDetail
                            ? 'border-[#4C0585]/30 bg-[#FFFDFE] text-[#4C0585]'
                            : 'border-[#D5BBE6] bg-[#FFFDFE] text-[#422859]'
                        }`}
                      >
                        <span className="text-[11px] tabular-nums text-[#9380A6]">
                          ح{slot.period_no}
                        </span>
                        {slot.subject_name || 'مادة'}
                        {hasDetail && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#4C0585]" title="تحتوي على تفاصيل" />
                        )}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={openDetailsModal}
              disabled={!selectedSectionId}
              className={lavenderBtnClass}
            >
              <BookOpenText className="h-4 w-4" />
              تفاصيل دروس اليوم
            </button>
          </div>
        </div>

        {/* Optional Announcement + Template Picker */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className={`${labelClass} mb-0`}>إعلان أو تذكير للمجموعة (اختياري)</label>
            <select
              value={selectedTemplateId}
              onChange={(e) => handleTemplateSelect(e.target.value)}
              className="min-w-[180px] rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-1.5 text-xs font-semibold text-[#422859] focus:border-[#4C0585] focus:outline-none focus:ring-2 focus:ring-[#4C0585]/15"
              aria-label="استخدام قالب"
            >
              <option value="">استخدام قالب...</option>
              {templates.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.name} ({t.category})
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={4}
            className={`${inputClass} min-h-[112px]`}
            value={announcement}
            onChange={(e) => setAnnouncement(e.target.value)}
            placeholder="اكتب إعلاناً أو تذكيراً للمجموعة..."
          />
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void dispatchGroupMessage(composeDailySummaryMessage())}
            className={primaryBtnClass}
          >
            <Send className="h-4 w-4" />
            إرسال ملخص اليوم
          </button>
          <button
            type="button"
            disabled={!announcement.trim()}
            onClick={() =>
              void dispatchGroupMessage(
                applySignature(announcement, settings.school_signature),
                ' (إعلان)'
              )
            }
            className={lavenderBtnClass}
          >
            <MessageSquare className="h-4 w-4" />
            إرسال الإعلان فقط
          </button>
        </div>

        {/* Schedule / Save as Draft Row (Fixed RTL datetime-local) */}
        <div className="flex flex-wrap items-center gap-3 border-t border-[#EFE4F6] pt-4">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6E5A7F]">
            <CalendarClock className="h-3.5 w-3.5 text-[#4C0585]" />
            أو جهّز الإعلان الآن وأرسله لاحقاً بنفسك:
          </span>

          <div dir="ltr" className="w-[230px] max-w-full">
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              aria-label="تاريخ ووقت التذكير"
              className={`${inputClass} text-left tabular-nums text-xs`}
            />
          </div>

          <button type="button" onClick={() => void handleSaveAsDraft()} className={secondaryBtnClass}>
            <Save className="h-4 w-4" />
            حفظ كمسودة
          </button>
        </div>
      </section>

      {/* Daily Manager Summary Card */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#4C0585]">ملخص اليوم للمدير</h2>
            <p className="mt-0.5 text-xs text-[#6E5A7F]">
              المحصل والغياب والمصروف في رسالة واحدة من بيانات اليوم الفعلية — تُحفظ كمسودة أو تُرسل عبر{' '}
              <span dir="ltr" className="font-semibold">
                wa.me
              </span>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="tel"
              dir="ltr"
              value={managerPhone}
              onChange={(e) => setManagerPhone(e.target.value)}
              placeholder="رقم المدير (09XXXXXXXX)"
              className="w-[210px] rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-left text-sm tabular-nums text-[#1F0D30] placeholder:text-[#9380A6] focus:border-[#4C0585] focus:outline-none focus:ring-2 focus:ring-[#4C0585]/15"
            />
            <button
              type="button"
              onClick={() => void handlePrepareManagerSummary()}
              className={lavenderBtnClass}
            >
              <FileText className="h-4 w-4" />
              تجهيز ملخص اليوم
            </button>
          </div>
        </div>
      </section>

      {/* Lesson Details Modal */}
      <Modal
        open={detailsModalOpen}
        title="تفاصيل دروس اليوم"
        subtitle={activeMapping ? `${activeMapping.label} — ${todayDayName} ${todayISO}` : todayISO}
        onClose={() => setDetailsModalOpen(false)}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveDetails} className="space-y-4">
          <div className="space-y-3">
            {draftLessonRows.map((row, index) => (
              <div
                key={index}
                className="rounded-xl border border-[#EBDDF4] bg-[#FCF9FE] p-4 space-y-3"
              >
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <label className={labelClass}>اسم المادة</label>
                    <input
                      className={inputClass}
                      value={row.subject_name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftLessonRows((prev) =>
                          prev.map((r, i) => (i === index ? {...r, subject_name: val} : r))
                        );
                      }}
                      placeholder="مثال: اللغة العربية"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={labelClass}>الدرس</label>
                    <input
                      className={inputClass}
                      value={row.lesson_note}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftLessonRows((prev) =>
                          prev.map((r, i) => (i === index ? {...r, lesson_note: val} : r))
                        );
                      }}
                      placeholder="عنوان الدرس اليوم"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>الواجب المنزلي</label>
                    <input
                      className={inputClass}
                      value={row.homework_note}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftLessonRows((prev) =>
                          prev.map((r, i) => (i === index ? {...r, homework_note: val} : r))
                        );
                      }}
                      placeholder="تمارين أو صفحات مطلوبة"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>الاختبار / التقييم</label>
                    <input
                      className={inputClass}
                      value={row.exam_note}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftLessonRows((prev) =>
                          prev.map((r, i) => (i === index ? {...r, exam_note: val} : r))
                        );
                      }}
                      placeholder="تنبيه باختبار قريب"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>الحفظ / التسميع</label>
                    <input
                      className={inputClass}
                      value={row.memorization_note}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftLessonRows((prev) =>
                          prev.map((r, i) => (i === index ? {...r, memorization_note: val} : r))
                        );
                      }}
                      placeholder="سورة أو أبيات مطلوبة"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              setDraftLessonRows((prev) => [
                ...prev,
                {
                  subject_name: '',
                  lesson_note: '',
                  homework_note: '',
                  exam_note: '',
                  memorization_note: '',
                },
              ])
            }
            className="text-xs font-bold text-[#4C0585] hover:underline cursor-pointer"
          >
            + إضافة مادة أخرى
          </button>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#EBDDF4] pt-4">
            <button
              type="button"
              onClick={() => setDetailsModalOpen(false)}
              className={secondaryBtnClass}
            >
              إلغاء
            </button>
            <button type="submit" disabled={savingDetails} className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ التفاصيل
            </button>
          </div>
        </form>
      </Modal>

      {/* Manager Summary Preview Modal */}
      <Modal
        open={summaryModalOpen}
        title="معاينة ملخص اليوم للمدير"
        subtitle={summaryPreview ? `إحصائيات يوم ${summaryPreview.date} الفعلية من قاعدة البيانات` : ''}
        onClose={() => setSummaryModalOpen(false)}
        maxWidth="max-w-lg"
      >
        {summaryPreview && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-xl border border-[#EBDDF4] bg-[#FBF7FE] p-3">
                <div className="text-[11px] font-medium text-[#6E5A7F]">المحصل اليوم</div>
                <div className="mt-1 text-sm font-extrabold tabular-nums text-emerald-700">
                  {formatCurrencyFixed(summaryPreview.collectedToday)}
                </div>
              </div>
              <div className="rounded-xl border border-[#EBDDF4] bg-[#FBF7FE] p-3">
                <div className="text-[11px] font-medium text-[#6E5A7F]">المصاريف اليوم</div>
                <div className="mt-1 text-sm font-extrabold tabular-nums text-red-600">
                  {formatCurrencyFixed(summaryPreview.expensesToday)}
                </div>
              </div>
              <div className="rounded-xl border border-[#EBDDF4] bg-[#FBF7FE] p-3">
                <div className="text-[11px] font-medium text-[#6E5A7F]">غياب الطلاب</div>
                <div className="mt-1 text-sm font-extrabold tabular-nums text-[#4C0585]">
                  {summaryPreview.absencesToday}
                </div>
              </div>
            </div>

            <div>
              <label className={labelClass}>نص الرسالة</label>
              <textarea
                rows={9}
                className={`${inputClass} text-xs leading-relaxed`}
                value={summaryPreview.message}
                onChange={(e) =>
                  setSummaryPreview((prev) =>
                    prev ? {...prev, message: e.target.value} : prev
                  )
                }
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#EBDDF4] pt-4">
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(summaryPreview.message);
                  onNotify(ok ? 'success' : 'error', ok ? 'تم نسخ نص الملخص.' : 'تعذر النسخ.');
                }}
                className={secondaryBtnClass}
              >
                <Copy className="h-4 w-4" />
                نسخ
              </button>
              <button
                type="button"
                onClick={() => void handleSaveManagerDraft()}
                className={lavenderBtnClass}
              >
                <Save className="h-4 w-4" />
                حفظ كمسودة
              </button>
              <button
                type="button"
                onClick={() => void handleSendManagerSummary()}
                className={primaryBtnClass}
              >
                <Send className="h-4 w-4" />
                إرسال عبر wa.me
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
