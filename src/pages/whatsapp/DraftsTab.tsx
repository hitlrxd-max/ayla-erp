import {useState} from 'react';
import {CalendarClock, Check, Copy, Pencil, Send, Trash2} from 'lucide-react';
import type {WhatsAppDraft, WhatsAppSettings} from '../../types';
import {
  createWhatsAppLog,
  deleteWhatsAppDraft,
  markWhatsAppDraftSent,
  saveWhatsAppDraft,
} from '../../db/whatsappRepository';
import {
  buildWhatsAppUrl,
  copyTextToClipboard,
  formatScheduleLabel,
  isDraftDue,
  isSafeHttpUrl,
  launchWhatsAppLink,
} from '../../utils/whatsapp';
import {
  ConfirmModal,
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui';

export function DraftsTab({
  drafts,
  settings,
  onChanged,
  onNotify,
}: {
  drafts: WhatsAppDraft[];
  settings: WhatsAppSettings;
  onChanged: () => void;
  onNotify: (t: 'success' | 'error', m: string) => void;
}) {
  const [editing, setEditing] = useState<WhatsAppDraft | null>(null);
  const [editBody, setEditBody] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editSchedule, setEditSchedule] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<WhatsAppDraft | null>(null);

  const openEdit = (d: WhatsAppDraft) => {
    setEditing(d);
    setEditTarget(d.target_label);
    setEditPhone(d.target_phone);
    setEditBody(d.message_body);
    setEditSchedule(d.scheduled_at);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editBody.trim()) {
      onNotify('error', 'نص الرسالة لا يمكن أن يكون فارغاً.');
      return;
    }
    await saveWhatsAppDraft({
      id: editing.id,
      section_id: editing.section_id,
      target_label: editTarget || editing.target_label,
      target_phone: editPhone,
      target_link: editing.target_link,
      message_body: editBody,
      scheduled_at: editSchedule,
    });
    setEditing(null);
    onNotify('success', 'تم تحديث المسودة بنجاح.');
    onChanged();
  };

  const handleSendDraft = async (draft: WhatsAppDraft) => {
    const copied = await copyTextToClipboard(draft.message_body);
    const waUrl = draft.target_phone
      ? buildWhatsAppUrl(draft.target_phone, draft.message_body, settings.default_country_code)
      : null;

    if (waUrl) {
      launchWhatsAppLink(waUrl);
      await createWhatsAppLog({
        section_id: draft.section_id,
        recipient_label: draft.target_label,
        recipient_phone: draft.target_phone,
        message_body: draft.message_body,
        status: 'أُرسلت',
        channel: 'wa.me',
      });
      await markWhatsAppDraftSent(draft.id);
      onNotify('success', 'تم فتح واتساب وتسجيل المسودة كمُرسلة.');
      onChanged();
      return;
    }

    if (draft.target_link && isSafeHttpUrl(draft.target_link)) {
      launchWhatsAppLink(draft.target_link);
      await createWhatsAppLog({
        section_id: draft.section_id,
        recipient_label: draft.target_label,
        recipient_phone: '',
        message_body: draft.message_body,
        status: 'أُرسلت',
        channel: 'group_link',
      });
      await markWhatsAppDraftSent(draft.id);
      onNotify(
        'success',
        copied ? 'تم نسخ نص الرسالة وفتح رابط المجموعة.' : 'تم فتح رابط المجموعة وتسجيل الرسالة.'
      );
      onChanged();
      return;
    }

    await createWhatsAppLog({
      section_id: draft.section_id,
      recipient_label: draft.target_label,
      recipient_phone: draft.target_phone,
      message_body: draft.message_body,
      status: copied ? 'أُرسلت' : 'فشلت',
      failure_reason: copied ? '' : 'تعذر نسخ الرسالة ولا يوجد رقم أو رابط مجموعة',
      channel: 'copy',
    });
    if (copied) {
      await markWhatsAppDraftSent(draft.id);
      onNotify('success', 'تم نسخ نص الرسالة وتسجيلها في السجل.');
    } else {
      onNotify('error', 'لا يوجد رقم هاتف أو رابط مجموعة مرتبط بهذه المسودة.');
    }
    onChanged();
  };

  return (
    <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)] space-y-4">
      <div className="flex items-center justify-between border-b border-[#EFE4F6] pb-3.5">
        <h2 className="text-base font-bold text-[#4C0585] tabular-nums">
          المسودات ({drafts.length})
        </h2>
        <span className="text-xs text-[#6E5A7F]">الرسائل المحفوظة والمجدولة للإرسال اليدوي</span>
      </div>

      {drafts.length === 0 ? (
        <EmptyState
          title="لا توجد مسودات محفوظة"
          description="احفظ أي إعلان أو ملخص يومي كمسودة من تبويب «الإعلان اليومي» لتظهر هنا."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
          {drafts.map((draft) => {
            const due = isDraftDue(draft.scheduled_at);
            return (
              <article
                key={draft.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  due
                    ? 'border-amber-300 bg-amber-50/40'
                    : 'border-[#EBDDF4] bg-[#FCF9FE] hover:border-[#D5BBE6]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#1F0D30]">{draft.target_label}</h3>
                      {draft.target_phone && (
                        <div className="text-[11px] tabular-nums text-[#6E5A7F]" dir="ltr">
                          {draft.target_phone}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {due && (
                        <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          حان وقتها
                        </span>
                      )}
                      {draft.scheduled_at && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full border border-[#EBDDF4] bg-[#FFFDFE] px-2.5 py-0.5 text-[11px] font-medium text-[#6E5A7F] tabular-nums"
                          dir="ltr"
                        >
                          <CalendarClock className="h-3 w-3 text-[#4C0585]" />
                          {formatScheduleLabel(draft.scheduled_at)}
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="whitespace-pre-wrap rounded-xl border border-[#EFE4F6] bg-[#FFFDFE] p-3 text-xs leading-relaxed text-[#422859] max-h-36 overflow-y-auto">
                    {draft.message_body}
                  </p>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE4F6] pt-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSendDraft(draft)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#4C0585] px-3 py-1.5 text-xs font-semibold text-[#FFFDFE] transition hover:bg-[#3B0468] cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      إرسال
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyTextToClipboard(draft.message_body);
                        onNotify(ok ? 'success' : 'error', ok ? 'تم نسخ نص المسودة.' : 'تعذر النسخ.');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-2.5 py-1.5 text-xs font-semibold text-[#4C0585] hover:bg-[#F3E7FA] cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      نسخ
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(draft)}
                      title="تعديل"
                      className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(draft)}
                      title="حذف"
                      className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal open={Boolean(editing)} title="تعديل المسودة" onClose={() => setEditing(null)} maxWidth="max-w-lg">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass}>المستلم / المجموعة</label>
              <input
                required
                className={inputClass}
                value={editTarget}
                onChange={(e) => setEditTarget(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass}>رقم الهاتف (اختياري)</label>
              <input
                type="tel"
                dir="ltr"
                className={`${inputClass} text-left tabular-nums`}
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                placeholder="09XXXXXXXX"
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>موعد التذكير بالإرسال (اختياري)</label>
            <div dir="ltr">
              <input
                type="datetime-local"
                className={`${inputClass} text-left tabular-nums`}
                value={editSchedule}
                onChange={(e) => setEditSchedule(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>نص الرسالة *</label>
            <textarea
              required
              rows={5}
              className={inputClass}
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setEditing(null)} className={secondaryBtnClass}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ التعديل
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="حذف المسودة"
        message={`هل أنت متأكد من حذف مسودة "${deleteTarget?.target_label}"؟`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteWhatsAppDraft(deleteTarget.id);
          setDeleteTarget(null);
          onNotify('success', 'تم حذف المسودة.');
          onChanged();
        }}
      />
    </section>
  );
}
