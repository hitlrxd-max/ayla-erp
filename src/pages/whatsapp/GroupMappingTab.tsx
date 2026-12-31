import {useState} from 'react';
import {Check, ExternalLink, Link2, Unlink} from 'lucide-react';
import type {WhatsAppSectionMapping} from '../../types';
import {saveWhatsAppGroupLink} from '../../db/whatsappRepository';
import {isSafeHttpUrl, launchWhatsAppLink} from '../../utils/whatsapp';
import {
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui';

export function GroupMappingTab({
  mappings,
  onChanged,
  onNotify,
}: {
  mappings: WhatsAppSectionMapping[];
  onChanged: () => void;
  onNotify: (t: 'success' | 'error', m: string) => void;
}) {
  const [editing, setEditing] = useState<WhatsAppSectionMapping | null>(null);
  const [groupName, setGroupName] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [saving, setSaving] = useState(false);

  const openEdit = (row: WhatsAppSectionMapping) => {
    setEditing(row);
    setGroupName(row.group_name);
    setInviteLink(row.invite_link);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const trimmedLink = inviteLink.trim();
    if (trimmedLink && !isSafeHttpUrl(trimmedLink)) {
      onNotify('error', 'يرجى إدخال رابط مجموعة صحيح يبدأ بـ https://');
      return;
    }

    setSaving(true);
    try {
      await saveWhatsAppGroupLink({
        section_id: editing.section_id,
        group_name: groupName,
        invite_link: trimmedLink,
      });
      setEditing(null);
      onNotify('success', 'تم تحديث ربط المجموعة بنجاح.');
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ الربط.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnlink = async (row: WhatsAppSectionMapping) => {
    await saveWhatsAppGroupLink({
      section_id: row.section_id,
      group_name: '',
      invite_link: '',
    });
    onNotify('success', `تم إلغاء ربط الشعبة "${row.label}".`);
    onChanged();
  };

  return (
    <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EBDDF4] px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-[#4C0585]">ربط الشُعب بمجموعات واتساب</h2>
          <p className="mt-0.5 text-xs text-[#6E5A7F]">
            اربط كل صف وشعبة باسم مجموعة واتساب أو رابط الدعوة لتسهيل إرسال الملخصات اليومية.
          </p>
        </div>
        <span className="rounded-full bg-[#F3E7FA] px-3 py-1 text-xs font-bold text-[#4C0585] tabular-nums">
          {mappings.length} شعبة
        </span>
      </div>

      {mappings.length === 0 ? (
        <div className="p-6">
          <EmptyState
            title="لا توجد شُعب مضافة بعد"
            description="أضف الصفوف والشُعب من وحدة الإعداد الدراسي أولاً لتظهر هنا وتتمكن من ربطها بمجموعات واتساب."
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-5 py-3">الصف / الشعبة</th>
                <th className="px-5 py-3">المجموعة المربوطة</th>
                <th className="px-5 py-3 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {mappings.map((row) => {
                const isLinked = Boolean(row.group_name.trim() || row.invite_link.trim());
                return (
                  <tr key={row.section_id} className="transition hover:bg-[#F6EEFB]/70">
                    <td className="px-5 py-3.5 font-bold text-[#1F0D30]">{row.label}</td>
                    <td className="px-5 py-3.5">
                      {isLinked ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                            <Link2 className="h-3 w-3" />
                            {row.group_name || 'مجموعة مربوطة'}
                          </span>
                          {row.invite_link && isSafeHttpUrl(row.invite_link) && (
                            <button
                              type="button"
                              onClick={() => launchWhatsAppLink(row.invite_link)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4C0585] hover:underline cursor-pointer"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              فتح الرابط
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-[#EBDDF4] bg-[#FBF7FE] px-2.5 py-0.5 text-xs font-semibold text-[#6E5A7F]">
                          غير مربوط
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-1.5 text-xs font-semibold text-[#4C0585] transition hover:bg-[#F3E7FA] cursor-pointer"
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          {isLinked ? 'تعديل الربط' : 'ربط مجموعة'}
                        </button>
                        {isLinked && (
                          <button
                            type="button"
                            onClick={() => void handleUnlink(row)}
                            title="فصل الربط"
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-100 cursor-pointer"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            فصل
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        title={editing ? `ربط شعبة: ${editing.label}` : 'ربط مجموعة'}
        onClose={() => setEditing(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className={labelClass}>اسم مجموعة واتساب</label>
            <input
              className={inputClass}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="مثال: أولياء أمور الصف الأول - أ"
            />
          </div>
          <div>
            <label className={labelClass}>رابط دعوة المجموعة (اختياري)</label>
            <input
              type="url"
              dir="ltr"
              className={`${inputClass} text-left`}
              value={inviteLink}
              onChange={(e) => setInviteLink(e.target.value)}
              placeholder="https://chat.whatsapp.com/..."
            />
          </div>
          <div className="flex items-center justify-end gap-2.5 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setEditing(null)} className={secondaryBtnClass}>
              إلغاء
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ الربط
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
