import {useRef, useState} from 'react';
import {Check, Pencil, Plus, Trash2} from 'lucide-react';
import type {
  WhatsAppTemplate,
  WhatsAppTemplateAudience,
  WhatsAppTemplateCategory,
} from '../../types';
import {deleteWhatsAppTemplate, saveWhatsAppTemplate} from '../../db/whatsappRepository';
import {
  TEMPLATE_AUDIENCES,
  TEMPLATE_CATEGORIES,
  WHATSAPP_VARIABLES,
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

export function TemplatesTab({
  templates,
  onChanged,
  onNotify,
}: {
  templates: WhatsAppTemplate[];
  onChanged: () => void;
  onNotify: (t: 'success' | 'error', m: string) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WhatsAppTemplate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WhatsAppTemplate | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<WhatsAppTemplateCategory>('إعلان');
  const [audience, setAudience] = useState<WhatsAppTemplateAudience>('مجموعة');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCategory('إعلان');
    setAudience('مجموعة');
    setBody('');
    setModalOpen(true);
  };

  const openEdit = (tpl: WhatsAppTemplate) => {
    setEditing(tpl);
    setName(tpl.name);
    setCategory(tpl.category);
    setAudience(tpl.audience);
    setBody(tpl.body);
    setModalOpen(true);
  };

  const insertTokenAtCursor = (token: string) => {
    const el = textareaRef.current;
    if (!el) {
      setBody((prev) => `${prev}${prev ? ' ' : ''}${token}`);
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = body.slice(0, start) + token + body.slice(end);
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + token.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !body.trim()) {
      onNotify('error', 'الرجاء إدخال اسم القالب ونص الرسالة.');
      return;
    }
    setSaving(true);
    try {
      await saveWhatsAppTemplate({
        id: editing?.id,
        name,
        category,
        audience,
        body,
      });
      setModalOpen(false);
      onNotify('success', editing ? 'تم تحديث القالب بنجاح.' : 'تم إنشاء القالب بنجاح.');
      onChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ القالب.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-5 shadow-[0_1px_3px_rgba(76,5,133,0.04)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE4F6] pb-3.5">
        <div>
          <h2 className="text-base font-bold text-[#4C0585]">قوالب الرسائل</h2>
          <p className="mt-0.5 text-xs text-[#6E5A7F]">
            أنشئ قوالب جاهزة باستخدام المتغيرات العربية لإدراجها بسرعة في الإعلانات اليومية.
          </p>
        </div>
        <button type="button" onClick={openCreate} className={primaryBtnClass}>
          <Plus className="h-4 w-4" />
          قالب جديد
        </button>
      </div>

      {templates.length === 0 ? (
        <EmptyState
          title="لا توجد قوالب محفوظة بعد"
          description="أضف قالب رسالة جديد لاستخدامه لاحقاً في الإعلان اليومي أو تذكيرات أولياء الأمور."
          action={
            <button type="button" onClick={openCreate} className={primaryBtnClass}>
              <Plus className="h-4 w-4" />
              إضافة أول قالب
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {templates.map((tpl) => (
            <article
              key={tpl.id}
              className="flex flex-col justify-between rounded-2xl border border-[#EBDDF4] bg-[#FCF9FE] p-4 transition hover:border-[#D5BBE6]"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#1F0D30]">{tpl.name}</h3>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md border border-[#DBB5EE] bg-[#F3E7FA] px-2 py-0.5 text-[11px] font-bold text-[#4C0585]">
                        {tpl.category}
                      </span>
                      <span className="rounded-md border border-[#EBDDF4] bg-[#FFFDFE] px-2 py-0.5 text-[11px] font-semibold text-[#6E5A7F]">
                        {tpl.audience}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(tpl)}
                      title="تعديل"
                      className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(tpl)}
                      title="حذف"
                      className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <p className="whitespace-pre-wrap rounded-xl border border-[#EFE4F6] bg-[#FFFDFE] p-3 text-xs leading-relaxed text-[#422859]">
                  {tpl.body}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'تعديل قالب رسالة' : 'إضافة قالب جديد'}
        subtitle="اضغط على أي متغير بالأسفل لإدراجه في موضع المؤشر داخل نص الرسالة"
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className={labelClass}>اسم القالب *</label>
            <input
              required
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: تذكير سداد قسط / إعلان عطلة"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>التصنيف *</label>
              <select
                className={inputClass}
                value={category}
                onChange={(e) => setCategory(e.target.value as WhatsAppTemplateCategory)}
              >
                {TEMPLATE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>الفئة المستهدفة *</label>
              <select
                className={inputClass}
                value={audience}
                onChange={(e) => setAudience(e.target.value as WhatsAppTemplateAudience)}
              >
                {TEMPLATE_AUDIENCES.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className={`${labelClass} mb-0`}>نص الرسالة *</label>
              <span className="text-[11px] text-[#6E5A7F]">متغيرات عربية جاهزة للإدراج</span>
            </div>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {WHATSAPP_VARIABLES.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  onClick={() => insertTokenAtCursor(v.token)}
                  className="rounded-lg border border-[#D5BBE6] bg-[#F3E7FA] px-2.5 py-1 text-xs font-bold text-[#4C0585] transition hover:bg-[#DBB5EE] cursor-pointer"
                >
                  {v.token}
                </button>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              required
              rows={5}
              className={inputClass}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="السلام عليكم ولي أمر الطالب {اسم_الطالب}..."
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              إلغاء
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ القالب
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="حذف القالب"
        message={`هل أنت متأكد من حذف القالب "${deleteTarget?.name}"؟`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteWhatsAppTemplate(deleteTarget.id);
          setDeleteTarget(null);
          onNotify('success', 'تم حذف القالب.');
          onChanged();
        }}
      />
    </section>
  );
}
