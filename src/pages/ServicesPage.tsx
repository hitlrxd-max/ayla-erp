import {useEffect, useState} from 'react';
import {Ban, Check, DollarSign, Pencil, Plus, Trash2, UserPlus} from 'lucide-react';
import {
  addServiceSubscribers,
  cancelServiceSubscription,
  collectServicePayment,
  deleteService,
  generateServiceChargesForMonth,
  getGrades,
  getSections,
  getServices,
  getServiceSubscribers,
  getStudents,
  saveService,
} from '../db/repository';
import type {Grade, PaymentMethodType, Section, ServiceItem, ServiceSubscriber, Student} from '../types';
import {
  formatCurrencyFixed,
  getCurrentMonthISO,
  getTodayISO,
  PAYMENT_METHODS,
  SERVICE_TYPES,
} from '../utils/format';
import {
  ConfirmModal,
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui';

export function ServicesPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState<number>(0);
  const [subscribers, setSubscribers] = useState<ServiceSubscriber[]>([]);
  const [billingMonth, setBillingMonth] = useState(getCurrentMonthISO());
  const [onlyOverdue, setOnlyOverdue] = useState(false);

  const [serviceModal, setServiceModal] = useState(false);
  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [deleteServiceTarget, setDeleteServiceTarget] = useState<ServiceItem | null>(null);
  const [cancelSubTarget, setCancelSubTarget] = useState<ServiceSubscriber | null>(null);
  const [saving, setSaving] = useState(false);

  const [svcForm, setSvcForm] = useState({
    name: '',
    service_type: 'حافلة / نقل',
    billing_cycle: 'شهري' as ServiceItem['billing_cycle'],
    price: 150,
    capacity: '' as string | number,
    route_or_area: '',
    is_active: true,
  });

  const [subModal, setSubModal] = useState(false);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [subFilterGrade, setSubFilterGrade] = useState<number | ''>('');
  const [subFilterSection, setSubFilterSection] = useState<number | ''>('');
  const [subAmount, setSubAmount] = useState<number>(150);
  const [pickupPoint, setPickupPoint] = useState('');
  const [pickedStudentIds, setPickedStudentIds] = useState<number[]>([]);

  const [payTarget, setPayTarget] = useState<ServiceSubscriber | null>(null);
  const [payForm, setPayForm] = useState({
    amount: 0,
    method: 'نقدي' as PaymentMethodType,
    paid_at: getTodayISO(),
    notes: '',
  });

  const loadServices = async () => {
    const list = await getServices();
    setServices(list);
    const active = list.find((s) => s.id === selectedServiceId)?.id ?? list[0]?.id ?? 0;
    setSelectedServiceId(active);
    if (active) {
      setSubscribers(await getServiceSubscribers(active, billingMonth));
    } else {
      setSubscribers([]);
    }
  };

  useEffect(() => {
    void loadServices();
  }, [refreshKey, billingMonth, selectedServiceId]);

  const activeService = services.find((s) => s.id === selectedServiceId) ?? null;

  const displayedSubs = onlyOverdue
    ? subscribers.filter((s) => s.remaining > 0.01)
    : subscribers;

  const openCreateService = () => {
    setEditingService(null);
    setSvcForm({
      name: '',
      service_type: 'حافلة / نقل',
      billing_cycle: 'شهري',
      price: 150,
      capacity: '',
      route_or_area: '',
      is_active: true,
    });
    setServiceModal(true);
  };

  const openEditService = (s: ServiceItem) => {
    setEditingService(s);
    setSvcForm({
      name: s.name,
      service_type: s.service_type,
      billing_cycle: s.billing_cycle,
      price: s.price,
      capacity: s.capacity ?? '',
      route_or_area: s.route_or_area,
      is_active: Boolean(s.is_active),
    });
    setServiceModal(true);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !svcForm.name.trim()) return;
    setSaving(true);
    try {
      await saveService({
        id: editingService?.id,
        name: svcForm.name,
        service_type: svcForm.service_type,
        billing_cycle: svcForm.billing_cycle,
        price: Number(svcForm.price),
        capacity: svcForm.capacity === '' ? null : Number(svcForm.capacity),
        route_or_area: svcForm.route_or_area,
        is_active: svcForm.is_active ? 1 : 0,
      });
      setServiceModal(false);
      onNotify('success', editingService ? 'تم تحديث الخدمة.' : 'تمت إضافة الخدمة الجديدة.');
      onDataChanged();
      void loadServices();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ الخدمة.');
    } finally {
      setSaving(false);
    }
  };

  const openAddSubscribers = async () => {
    if (!activeService?.is_active) {
      onNotify('error', 'هذه الخدمة غير مفعّلة حالياً، لا يمكن إضافة مشتركين جدد.');
      return;
    }
    const [g, sec, st] = await Promise.all([getGrades(), getSections(), getStudents()]);
    setGrades(g);
    setSections(sec);
    setAllStudents(st);
    setSubAmount(activeService?.price ?? 150);
    setPickupPoint('');
    setPickedStudentIds([]);
    setSubModal(true);
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!activeService || pickedStudentIds.length === 0) {
      onNotify('error', 'اختر طالباً واحداً على الأقل.');
      return;
    }
    setSaving(true);
    try {
      await addServiceSubscribers(activeService.id, pickedStudentIds, subAmount, pickupPoint);
      setSubModal(false);
      onNotify('success', `تم إضافة ${pickedStudentIds.length} مشترك إلى ${activeService.name}.`);
      onDataChanged();
      void loadServices();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر إضافة المشتركين.');
    } finally {
      setSaving(false);
    }
  };

  const candidateStudents = allStudents.filter((st) => {
    if (subFilterGrade && st.grade_id !== Number(subFilterGrade)) return false;
    if (subFilterSection && st.section_id !== Number(subFilterSection)) return false;
    return true;
  });

  const handleGenerateMonth = async () => {
    if (!activeService || saving) return;
    setSaving(true);
    try {
      const count = await generateServiceChargesForMonth(activeService.id, billingMonth);
      onNotify('success', `تم تسجيل استحقاق شهر ${billingMonth} لـ ${count} مشترك.`);
      onDataChanged();
      void loadServices();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر تسجيل استحقاق الشهر.');
    } finally {
      setSaving(false);
    }
  };

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || saving) return;
    if (payForm.amount <= 0) {
      onNotify('error', 'الرجاء إدخال مبلغ صحيح أكبر من صفر.');
      return;
    }
    setSaving(true);
    try {
      await collectServicePayment({
        subscription_id: payTarget.id,
        billing_month: billingMonth,
        amount: payForm.amount,
        method: payForm.method,
        paid_at: payForm.paid_at,
        notes: payForm.notes,
      });
      setPayTarget(null);
      onNotify('success', 'تم تسجيل تحصيل الاشتراك.');
      onDataChanged();
      void loadServices();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'الفترة مقفلة أو تعذر التحصيل.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Upper Card: Services List */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EBDDF4] p-4">
          <h2 className="text-base font-bold text-[#1F0D30]">الخدمات والاشتراكات</h2>
          <button type="button" onClick={openCreateService} className={primaryBtnClass}>
            <Plus className="h-4 w-4" />
            خدمة جديدة
          </button>
        </div>

        {services.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="لا توجد خدمات مسجلة بعد"
              action={<button type="button" onClick={openCreateService} className={primaryBtnClass}>إضافة خدمة</button>}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">الخدمة</th>
                  <th className="px-4 py-3">النوع</th>
                  <th className="px-4 py-3">الدورية</th>
                  <th className="px-4 py-3">السعر</th>
                  <th className="px-4 py-3 text-center">المشتركون / السعة</th>
                  <th className="px-4 py-3">المحصل</th>
                  <th className="px-4 py-3">المتبقي</th>
                  <th className="px-4 py-3 text-center">الحالة</th>
                  <th className="px-4 py-3 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {services.map((s) => {
                  const isSelected = s.id === selectedServiceId;
                  const count = s.subscribers_count ?? 0;
                  const isFull = s.capacity !== null && s.capacity > 0 && count >= s.capacity;
                  return (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedServiceId(s.id)}
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-[#4C0585]/5' : 'hover:bg-[#F6EEFB]/75'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#1F0D30]">{s.name}</div>
                        <div className="text-[11px] text-[#6E5A7F]">{s.route_or_area || '-'}</div>
                      </td>
                      <td className="px-4 py-3 text-[#422859]">{s.service_type}</td>
                      <td className="px-4 py-3 text-[#6E5A7F]">{s.billing_cycle}</td>
                      <td className="px-4 py-3 font-semibold tabular-nums">{formatCurrencyFixed(s.price)}</td>
                      <td className="px-4 py-3 text-center tabular-nums font-bold">
                        <span className={isFull ? 'text-red-600' : 'text-[#1F0D30]'}>
                          {count}
                          {s.capacity ? ` / ${s.capacity}` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums text-emerald-700">
                        {formatCurrencyFixed(s.collected_amount)}
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums text-red-600">
                        {formatCurrencyFixed(s.remaining_amount)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                            s.is_active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : 'border-slate-200 bg-slate-100 text-slate-600'
                          }`}
                        >
                          {s.is_active ? 'مفعّلة' : 'موقوفة'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            title="تعديل الخدمة"
                            onClick={() => openEditService(s)}
                            className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            title="حذف الخدمة"
                            onClick={() => setDeleteServiceTarget(s)}
                            className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Lower Card: Subscribers */}
      {activeService && (
        <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EBDDF4] p-4">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-bold text-[#1F0D30]">مشتركو: {activeService.name}</h2>
              <span className="text-xs font-semibold tabular-nums text-[#6E5A7F]">
                ({subscribers.length} مشترك)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div dir="ltr">
                <input
                  type="month"
                  value={billingMonth}
                  onChange={(e) => setBillingMonth(e.target.value)}
                  className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-2.5 py-1.5 text-left text-xs font-semibold tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={() => setOnlyOverdue((v) => !v)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  onlyOverdue
                    ? 'border-red-500 bg-red-50 text-red-700'
                    : 'border-[#D5BBE6] bg-[#FFFDFE] text-[#422859] hover:bg-[#F3E7FA]'
                }`}
              >
                المتأخرون
              </button>
              <button
                type="button"
                onClick={handleGenerateMonth}
                className={secondaryBtnClass}
                disabled={saving}
              >
                تسجيل استحقاق الشهر
              </button>
              <button
                type="button"
                onClick={openAddSubscribers}
                className={primaryBtnClass}
                disabled={!activeService.is_active}
              >
                <UserPlus className="h-4 w-4" />
                إضافة مشتركين
              </button>
            </div>
          </div>

          {displayedSubs.length === 0 ? (
            <div className="p-6">
              <EmptyState title="لا يوجد مشتركون مطابقون" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead>
                  <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                    <th className="px-4 py-3">الطالب</th>
                    <th className="px-4 py-3">الصف / الشعبة</th>
                    <th className="px-4 py-3">المبلغ</th>
                    <th className="px-4 py-3">المدفوع</th>
                    <th className="px-4 py-3">المتبقي</th>
                    <th className="px-4 py-3">الحالة</th>
                    <th className="px-4 py-3">ملاحظة / الصعود</th>
                    <th className="px-4 py-3 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE4F6]">
                  {displayedSubs.map((sub) => {
                    const isCancelled = sub.status === 'ملغي';
                    return (
                      <tr key={sub.id} className={`hover:bg-[#F6EEFB]/75 ${isCancelled ? 'opacity-65' : ''}`}>
                        <td className="px-4 py-3 font-bold text-[#1F0D30]">{sub.student_name}</td>
                        <td className="px-4 py-3 text-[#6E5A7F]">
                          {sub.grade_name} / {sub.section_name}
                        </td>
                        <td className="px-4 py-3 tabular-nums">{formatCurrencyFixed(sub.amount)}</td>
                        <td className="px-4 py-3 font-bold tabular-nums text-emerald-700">
                          {formatCurrencyFixed(sub.total_paid)}
                        </td>
                        <td className="px-4 py-3 font-bold tabular-nums text-red-600">
                          {formatCurrencyFixed(sub.remaining)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                              isCancelled
                                ? 'border-red-200 bg-red-50 text-red-700'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {isCancelled ? 'ملغي' : 'نشط'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#6E5A7F]">{sub.pickup_point || sub.notes || '-'}</td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {!isCancelled && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPayTarget(sub);
                                    const monthRem = sub.month_remaining ?? 0;
                                    setPayForm({
                                      amount: monthRem > 0 ? monthRem : sub.remaining > 0 ? sub.remaining : sub.amount,
                                      method: 'نقدي',
                                      paid_at: getTodayISO(),
                                      notes: '',
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#4C0585]/30 bg-[#4C0585]/10 px-2.5 py-1 text-xs font-bold text-[#4C0585] hover:bg-[#4C0585] hover:text-white cursor-pointer"
                                >
                                  <DollarSign className="h-3.5 w-3.5" />
                                  تحصيل
                                </button>
                                <button
                                  type="button"
                                  title="إلغاء الاشتراك"
                                  onClick={() => setCancelSubTarget(sub)}
                                  className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                >
                                  <Ban className="h-4 w-4" />
                                </button>
                              </>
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
        </section>
      )}

      {/* Service Modal */}
      <Modal
        open={serviceModal}
        title={editingService ? 'تعديل خدمة' : 'خدمة جديدة'}
        onClose={() => setServiceModal(false)}
      >
        <form onSubmit={handleSaveService} className="space-y-4">
          <div>
            <label className={labelClass}>اسم الخدمة *</label>
            <input
              required
              className={inputClass}
              value={svcForm.name}
              onChange={(e) => setSvcForm({...svcForm, name: e.target.value})}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>النوع</label>
              <select
                className={inputClass}
                value={svcForm.service_type}
                onChange={(e) => setSvcForm({...svcForm, service_type: e.target.value})}
              >
                {SERVICE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>الدورية</label>
              <select
                className={inputClass}
                value={svcForm.billing_cycle}
                onChange={(e) =>
                  setSvcForm({...svcForm, billing_cycle: e.target.value as ServiceItem['billing_cycle']})
                }
              >
                <option value="شهري">شهري</option>
                <option value="فصلي">فصلي</option>
                <option value="سنوي">سنوي</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>السعر (د.ل) *</label>
              <input
                type="number"
                required
                min={0}
                step="any"
                className={`${inputClass} tabular-nums`}
                value={svcForm.price}
                onChange={(e) => setSvcForm({...svcForm, price: Number(e.target.value)})}
              />
            </div>
            <div>
              <label className={labelClass}>عدد المقاعد (اختياري)</label>
              <input
                type="number"
                min={1}
                className={`${inputClass} tabular-nums`}
                value={svcForm.capacity}
                onChange={(e) => setSvcForm({...svcForm, capacity: e.target.value})}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>الخط أو المنطقة</label>
            <input
              className={inputClass}
              value={svcForm.route_or_area}
              onChange={(e) => setSvcForm({...svcForm, route_or_area: e.target.value})}
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-[#1F0D30] cursor-pointer">
            <input
              type="checkbox"
              checked={svcForm.is_active}
              onChange={(e) => setSvcForm({...svcForm, is_active: e.target.checked})}
              className="h-4 w-4 accent-[#4C0585]"
            />
            الخدمة مفعّلة
          </label>
          <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setServiceModal(false)} className={secondaryBtnClass} disabled={saving}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass} disabled={saving}>
              <Check className="h-4 w-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Subscribers Modal */}
      <Modal
        open={subModal}
        title="إضافة مشتركين"
        subtitle={activeService?.name}
        onClose={() => setSubModal(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubscribe} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>الصف</label>
              <select
                className={inputClass}
                value={subFilterGrade}
                onChange={(e) => setSubFilterGrade(e.target.value ? Number(e.target.value) : '')}
              >
                <option value="">كل الصفوف</option>
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>الشعبة</label>
              <select
                className={inputClass}
                value={subFilterSection}
                onChange={(e) => setSubFilterSection(e.target.value ? Number(e.target.value) : '')}
              >
                <option value="">كل الشعب</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.grade_name} / {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>المبلغ لكل مشترك (د.ل)</label>
              <input
                type="number"
                min={0}
                step="any"
                className={`${inputClass} tabular-nums`}
                value={subAmount}
                onChange={(e) => setSubAmount(Number(e.target.value))}
              />
            </div>
            <div>
              <label className={labelClass}>نقطة الصعود</label>
              <input
                className={inputClass}
                value={pickupPoint}
                onChange={(e) => setPickupPoint(e.target.value)}
                placeholder="مثال: مفترق قرقارش"
              />
            </div>
          </div>

          <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-[#EBDDF4] p-2">
            {candidateStudents.map((st) => {
              const checked = pickedStudentIds.includes(st.id);
              return (
                <label
                  key={st.id}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer ${
                    checked ? 'bg-[#4C0585]/10 text-[#1F0D30]' : 'hover:bg-[#FBF7FE]'
                  }`}
                >
                  <span>
                    {st.full_name} <span className="font-normal text-[#6E5A7F]">({st.grade_name})</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setPickedStudentIds((prev) =>
                        prev.includes(st.id) ? prev.filter((id) => id !== st.id) : [...prev, st.id]
                      )
                    }
                    className="h-4 w-4 accent-[#4C0585]"
                  />
                </label>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setSubModal(false)} className={secondaryBtnClass} disabled={saving}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass} disabled={saving}>
              {saving ? 'جاري الإضافة...' : `اشتراك (${pickedStudentIds.length})`}
            </button>
          </div>
        </form>
      </Modal>

      {/* Collect Service Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        title="تحصيل اشتراك خدمة"
        subtitle={payTarget ? `${payTarget.student_name} — شهر ${billingMonth}` : ''}
        onClose={() => setPayTarget(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCollect} className="space-y-4">
          <div>
            <label className={labelClass}>المبلغ (د.ل)</label>
            <input
              type="number"
              required
              min={0.01}
              step="any"
              className={`${inputClass} tabular-nums`}
              value={payForm.amount || ''}
              onChange={(e) => setPayForm({...payForm, amount: Number(e.target.value)})}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>الطريقة</label>
              <select
                className={inputClass}
                value={payForm.method}
                onChange={(e) => setPayForm({...payForm, method: e.target.value as PaymentMethodType})}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>التاريخ</label>
              <div dir="ltr">
                <input
                  type="date"
                  required
                  className={`${inputClass} text-left tabular-nums`}
                  value={payForm.paid_at}
                  onChange={(e) => setPayForm({...payForm, paid_at: e.target.value})}
                />
              </div>
            </div>
          </div>
          <div>
            <label className={labelClass}>ملاحظات</label>
            <input
              className={inputClass}
              value={payForm.notes}
              onChange={(e) => setPayForm({...payForm, notes: e.target.value})}
            />
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setPayTarget(null)} className={secondaryBtnClass} disabled={saving}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass} disabled={saving}>
              {saving ? 'جاري التسجيل...' : 'تسجيل التحصيل'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteServiceTarget)}
        title="حذف الخدمة"
        message={`هل أنت متأكد من حذف الخدمة "${deleteServiceTarget?.name}"؟ لا يمكن الحذف إذا كان هناك مشتركون أو دفعات مرتبطة.`}
        onCancel={() => setDeleteServiceTarget(null)}
        onConfirm={async () => {
          if (!deleteServiceTarget) return;
          try {
            await deleteService(deleteServiceTarget.id);
            setDeleteServiceTarget(null);
            onNotify('success', 'تم حذف الخدمة.');
            onDataChanged();
            void loadServices();
          } catch (err) {
            setDeleteServiceTarget(null);
            onNotify('error', err instanceof Error ? err.message : 'تعذر حذف الخدمة.');
          }
        }}
      />

      <ConfirmModal
        open={Boolean(cancelSubTarget)}
        title="إلغاء اشتراك الطالب"
        message={`هل أنت متأكد من إلغاء اشتراك "${cancelSubTarget?.student_name}" في خدمة "${activeService?.name}"؟ (تُحفظ الدفعات السابقة للسجل المالي)`}
        confirmLabel="نعم، إلغاء الاشتراك"
        onCancel={() => setCancelSubTarget(null)}
        onConfirm={async () => {
          if (!cancelSubTarget) return;
          try {
            const res = await cancelServiceSubscription(cancelSubTarget.id);
            setCancelSubTarget(null);
            onNotify(
              'success',
              res === 'deleted' ? 'تم حذف الاشتراك.' : 'تم إلغاء الاشتراك مع الاحتفاظ بسجل الدفعات السابقة.'
            );
            onDataChanged();
            void loadServices();
          } catch (err) {
            setCancelSubTarget(null);
            onNotify('error', err instanceof Error ? err.message : 'تعذر إلغاء الاشتراك.');
          }
        }}
      />
    </div>
  );
}
