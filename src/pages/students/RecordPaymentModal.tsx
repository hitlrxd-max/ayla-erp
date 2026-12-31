import {useEffect, useState} from 'react';
import {ChevronDown, DollarSign} from 'lucide-react';
import type {Installment, PaymentMethodType} from '../../types';
import {
  recordStudentPayment,
  STUDENT_PAYMENT_METHODS,
} from '../../db/studentProfileRepository';
import {formatCurrency, getTodayISO} from '../../utils/format';
import {inputClass, labelClass, Modal, secondaryBtnClass} from '../../components/ui';

export function RecordPaymentModal({
  open,
  studentId,
  installments,
  overallRemaining,
  initialInstallmentId,
  onClose,
  onSaved,
  onNotify,
}: {
  open: boolean;
  studentId: number;
  installments: Installment[];
  overallRemaining: number;
  initialInstallmentId?: number | 'general';
  onClose: () => void;
  onSaved: (receiptNo: string) => void;
  onNotify: (t: 'success' | 'error', m: string) => void;
}) {
  const unpaidInstallments = installments.filter((i) => i.remaining_amount > 0.01);

  const [selectedInstallment, setSelectedInstallment] = useState<string>('general');
  const [amount, setAmount] = useState<string>('');
  const [method, setMethod] = useState<PaymentMethodType>('نقدي');
  const [paidAt, setPaidAt] = useState<string>(getTodayISO());
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialInstallmentId && initialInstallmentId !== 'general') {
      const target = unpaidInstallments.find((i) => i.id === initialInstallmentId);
      if (target) {
        setSelectedInstallment(String(target.id));
        setAmount(String(target.remaining_amount));
      } else {
        setSelectedInstallment('general');
        setAmount(overallRemaining > 0 ? String(overallRemaining) : '');
      }
    } else {
      setSelectedInstallment('general');
      setAmount('');
    }
    setMethod('نقدي');
    setPaidAt(getTodayISO());
    setNotes('');
  }, [open, initialInstallmentId, overallRemaining]);

  const activeInst =
    selectedInstallment === 'general'
      ? null
      : unpaidInstallments.find((i) => String(i.id) === selectedInstallment) ?? null;

  const maxAllowed = activeInst ? activeInst.remaining_amount : Math.max(0, overallRemaining);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      onNotify('error', 'الرجاء إدخال مبلغ صحيح أكبر من صفر.');
      return;
    }
    if (numericAmount > maxAllowed + 0.01) {
      onNotify('error', `المبلغ يتجاوز الحد الأقصى المتبقي (${formatCurrency(maxAllowed)}).`);
      return;
    }

    setSaving(true);
    try {
      const receiptNo = await recordStudentPayment({
        student_id: studentId,
        installment_id: activeInst ? activeInst.id : 'general',
        amount: numericAmount,
        method,
        paid_at: paidAt,
        notes,
      });
      onNotify('success', `تم تحصيل ${formatCurrency(numericAmount)} بنجاح — إيصال ${receiptNo}`);
      onSaved(receiptNo);
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تسجيل الدفعة المالية.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="تسجيل دفعة مالية"
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className={labelClass}>القسط</label>
          <div className="relative">
            <select
              value={selectedInstallment}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedInstallment(val);
                if (val === 'general') {
                  setAmount('');
                } else {
                  const found = unpaidInstallments.find((i) => String(i.id) === val);
                  if (found) setAmount(String(found.remaining_amount));
                }
              }}
              className={`${inputClass} appearance-none pr-3.5 pl-9`}
            >
              {unpaidInstallments.map((inst) => (
                <option key={inst.id} value={String(inst.id)}>
                  {inst.label} (الحد الأقصى {inst.remaining_amount} د.ل)
                </option>
              ))}
              <option value="general">
                دفعة عامة (الحد الأقصى {overallRemaining} د.ل)
              </option>
            </select>
            <ChevronDown className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E5A7F]" />
          </div>
        </div>

        <div>
          <label className={labelClass}>
            المبلغ * <span className="text-[#6E5A7F] font-normal">(الحد الأقصى {maxAllowed} د.ل)</span>
          </label>
          <input
            type="number"
            required
            step="any"
            min="0.01"
            max={maxAllowed > 0 ? maxAllowed : undefined}
            dir="ltr"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className={`${inputClass} text-left tabular-nums`}
          />
        </div>

        <div>
          <label className={labelClass}>طريقة الدفع</label>
          <div className="relative">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethodType)}
              className={`${inputClass} appearance-none pr-3.5 pl-9`}
            >
              {STUDENT_PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E5A7F]" />
          </div>
        </div>

        <div>
          <label className={labelClass}>التاريخ</label>
          <div dir="ltr">
            <input
              type="date"
              required
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
              className={`${inputClass} text-left tabular-nums`}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[#EBDDF4] pt-4">
          <button type="button" onClick={onClose} className={secondaryBtnClass}>
            إلغاء
          </button>
          <button
            type="submit"
            disabled={saving || maxAllowed <= 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <DollarSign className="h-4 w-4" />
            تحصيل
          </button>
        </div>
      </form>
    </Modal>
  );
}
