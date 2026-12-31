import {useEffect, useState} from 'react';
import {Check, Phone, ShieldAlert} from 'lucide-react';
import type {WhatsAppSettings} from '../../types';
import {saveWhatsAppSettings} from '../../db/whatsappRepository';
import {isValidWhatsAppPhone, normalizePhoneForWhatsApp} from '../../utils/whatsapp';
import {inputClass, labelClass, Modal, primaryBtnClass, secondaryBtnClass} from '../../components/ui';

export function SettingsModal({
  open,
  settings,
  onClose,
  onSaved,
  onNotify,
}: {
  open: boolean;
  settings: WhatsAppSettings;
  onClose: () => void;
  onSaved: (next: WhatsAppSettings) => void;
  onNotify: (t: 'success' | 'error', m: string) => void;
}) {
  const [connectedPhone, setConnectedPhone] = useState('');
  const [managerPhone, setManagerPhone] = useState('');
  const [schoolSignature, setSchoolSignature] = useState('');
  const [countryCode, setCountryCode] = useState('+218');
  const [mode, setMode] = useState<'manual' | 'connected'>('manual');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConnectedPhone(settings.connected_phone || '');
    setManagerPhone(settings.manager_phone || '');
    setSchoolSignature(settings.school_signature || '');
    setCountryCode(settings.default_country_code || '+218');
    setMode(settings.mode || 'manual');
  }, [open, settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cc = countryCode.trim() || '+218';

    if (connectedPhone.trim()) {
      const norm = normalizePhoneForWhatsApp(connectedPhone, cc);
      if (!isValidWhatsAppPhone(norm)) {
        onNotify('error', 'رقم واتساب المدرسة غير صالح. يرجى إدخال رقم صحيح.');
        return;
      }
    }
    if (managerPhone.trim()) {
      const normMgr = normalizePhoneForWhatsApp(managerPhone, cc);
      if (!isValidWhatsAppPhone(normMgr)) {
        onNotify('error', 'رقم المدير غير صالح. يرجى إدخال رقم صحيح.');
        return;
      }
    }

    setSaving(true);
    try {
      const saved = await saveWhatsAppSettings({
        connected_phone: connectedPhone,
        manager_phone: managerPhone,
        school_signature: schoolSignature,
        default_country_code: cc,
        mode: connectedPhone.trim() ? mode : 'manual',
      });
      onSaved(saved);
      onNotify('success', 'تم حفظ إعدادات واتساب المحلية بنجاح.');
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="إعدادات الربط المحلي لواتساب"
      subtitle="تُحفظ الإعدادات محلياً في قاعدة البيانات وتُجهّز للمزامنة السحابية لاحقاً"
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-[#EBDDF4] bg-[#FBF7FE] p-3 text-xs text-[#422859]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#4C0585]" />
          <p className="leading-relaxed">
            الوضع الافتراضي هو الإرسال اليدوي عبر روابط <span dir="ltr" className="font-semibold">wa.me</span> أو نسخ الرسالة. يمكنك حفظ رقم المدرسة والمدير والتوقيع الافتراضي لتسهيل تجهيز الرسائل يومياً.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className={labelClass}>رقم واتساب المدرسة</label>
            <div className="relative">
              <Phone className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9380A6]" />
              <input
                type="tel"
                dir="ltr"
                value={connectedPhone}
                onChange={(e) => setConnectedPhone(e.target.value)}
                placeholder="09XXXXXXXX"
                className={`${inputClass} pr-9 text-left tabular-nums`}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>رمز الدولة</label>
            <input
              type="text"
              dir="ltr"
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              placeholder="+218"
              className={`${inputClass} text-left tabular-nums`}
            />
          </div>
        </div>

        <div>
          <label className={labelClass}>رقم المدير (لملخص اليوم الإداري)</label>
          <input
            type="tel"
            dir="ltr"
            value={managerPhone}
            onChange={(e) => setManagerPhone(e.target.value)}
            placeholder="09XXXXXXXX"
            className={`${inputClass} text-left tabular-nums`}
          />
          {managerPhone.trim() && (
            <p className="mt-1 text-[11px] text-[#6E5A7F]" dir="ltr">
              wa.me/{normalizePhoneForWhatsApp(managerPhone, countryCode)}
            </p>
          )}
        </div>

        <div>
          <label className={labelClass}>وضع التشغيل</label>
          <select
            className={inputClass}
            value={mode}
            onChange={(e) => setMode(e.target.value as 'manual' | 'connected')}
          >
            <option value="manual">وضع يدوي (wa.me / نسخ الرسالة)</option>
            <option value="connected" disabled={!connectedPhone.trim()}>
              رقم محلي مفعّل (مربوط يدوياً للإرسال المباشر)
            </option>
          </select>
        </div>

        <div>
          <label className={labelClass}>توقيع المدرسة الافتراضي (اختياري)</label>
          <textarea
            rows={2}
            className={inputClass}
            value={schoolSignature}
            onChange={(e) => setSchoolSignature(e.target.value)}
            placeholder="مثال: إدارة المدرسة — آيلا"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[#EBDDF4] pt-4">
          <button type="button" onClick={onClose} className={secondaryBtnClass}>
            إلغاء
          </button>
          <button type="submit" disabled={saving} className={primaryBtnClass}>
            <Check className="h-4 w-4" />
            حفظ الإعدادات
          </button>
        </div>
      </form>
    </Modal>
  );
}
