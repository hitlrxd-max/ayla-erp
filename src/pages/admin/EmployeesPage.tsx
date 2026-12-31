import {useEffect, useState} from 'react';
import {Check, Pencil, Plus, Search, Trash2} from 'lucide-react';
import {deleteEmployee, getEmployees, saveEmployee} from '../../db/adminRepository';
import type {StaffMember} from '../../types';
import {formatCurrencyFixed} from '../../utils/format';
import {
  ConfirmModal,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui';

export function EmployeesPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [employees, setEmployees] = useState<StaffMember[]>([]);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffMember | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    full_name: '',
    national_id: '',
    role_title: '',
    phone: '',
    base_salary: 0,
    annual_leave_balance: 30,
    address: '',
  });

  const load = async () => {
    setEmployees(await getEmployees(search));
  };

  useEffect(() => {
    void load();
  }, [refreshKey, search]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      full_name: '',
      national_id: '',
      role_title: '',
      phone: '',
      base_salary: 0,
      annual_leave_balance: 30,
      address: '',
    });
    setModalOpen(true);
  };

  const openEdit = (emp: StaffMember) => {
    setEditing(emp);
    setForm({
      full_name: emp.full_name,
      national_id: emp.national_id ?? '',
      role_title: emp.role_title,
      phone: emp.phone,
      base_salary: emp.base_salary,
      annual_leave_balance: emp.annual_leave_balance ?? 30,
      address: emp.address ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.full_name.trim()) {
      onNotify('error', 'الرجاء إدخال الاسم الكامل.');
      return;
    }
    const nidDigits = form.national_id.replace(/\D/g, '');
    if (nidDigits.length !== 12) {
      onNotify('error', 'الرقم الوطني يجب أن يتكون من 12 رقماً.');
      return;
    }
    if (!form.role_title.trim()) {
      onNotify('error', 'الرجاء إدخال الوظيفة.');
      return;
    }
    const phoneDigits = form.phone.replace(/\D/g, '');
    if (phoneDigits.length !== 10) {
      onNotify('error', 'رقم الهاتف يجب أن يتكون من 10 أرقام.');
      return;
    }
    if (Number(form.base_salary) <= 0) {
      onNotify('error', 'الرجاء إدخال راتب أساسي صحيح أكبر من صفر.');
      return;
    }
    if (!form.address.trim()) {
      onNotify('error', 'الرجاء إدخال عنوان السكن.');
      return;
    }

    setSaving(true);
    try {
      await saveEmployee({
        id: editing?.id,
        full_name: form.full_name,
        national_id: nidDigits,
        role_title: form.role_title,
        phone: phoneDigits,
        base_salary: Number(form.base_salary),
        annual_leave_balance: Number(form.annual_leave_balance ?? 30),
        address: form.address,
      });
      setModalOpen(false);
      onNotify('success', editing ? 'تم تحديث بيانات الموظف.' : 'تمت إضافة الموظف بنجاح.');
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ بيانات الموظف.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-4 shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E5A7F]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث باسم الموظف أو الرقم الوطني..."
            className="w-full rounded-xl border border-[#D5BBE6] bg-[#FFFDFE] py-2 pl-3 pr-9 text-sm text-[#1F0D30] placeholder:text-[#9380A6] focus:border-[#4C0585] focus:outline-none focus:ring-2 focus:ring-[#4C0585]/15"
          />
        </div>
        <button type="button" onClick={openCreate} className={primaryBtnClass}>
          <Plus className="h-4 w-4" />
          موظف جديد
        </button>
      </div>

      {/* Table */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-5 py-3">الموظف</th>
                <th className="px-5 py-3">الوظيفة</th>
                <th className="px-5 py-3">الراتب</th>
                <th className="px-5 py-3">الهاتف</th>
                <th className="px-5 py-3 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {employees.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-sm text-[#6E5A7F]">
                    لا يوجد موظفون مسجلون بعد
                  </td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr key={emp.id} className="transition hover:bg-[#F6EEFB]/60">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-[#1F0D30]">{emp.full_name}</div>
                      <div className="text-[11px] tabular-nums text-[#6E5A7F]">
                        {emp.code}
                        {emp.national_id ? ` · ${emp.national_id}` : ''}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-[#422859]">{emp.role_title}</td>
                    <td className="px-5 py-3.5 font-bold tabular-nums text-[#4C0585]">
                      {formatCurrencyFixed(emp.base_salary)}
                    </td>
                    <td className="px-5 py-3.5 tabular-nums text-[#6E5A7F]" dir="ltr">
                      {emp.phone || '-'}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          title="تعديل"
                          onClick={() => openEdit(emp)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="حذف"
                          onClick={() => setDeleteTarget(emp)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add/Edit Employee Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'تعديل بيانات موظف' : 'إضافة موظف'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className={labelClass}>الاسم الكامل *</label>
            <input
              required
              className={inputClass}
              value={form.full_name}
              onChange={(e) => setForm({...form, full_name: e.target.value})}
              placeholder="أدخل الاسم الكامل للموظف"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>الرقم الوطني (12 رقماً) *</label>
              <input
                required
                dir="ltr"
                maxLength={12}
                className={`${inputClass} text-left tabular-nums`}
                value={form.national_id}
                onChange={(e) => setForm({...form, national_id: e.target.value.replace(/\D/g, '')})}
                placeholder="12 رقماً"
              />
            </div>

            <div>
              <label className={labelClass}>الوظيفة *</label>
              <input
                required
                className={inputClass}
                value={form.role_title}
                onChange={(e) => setForm({...form, role_title: e.target.value})}
                placeholder="مثال: إداري / سكرتارية / حارس"
              />
            </div>

            <div>
              <label className={labelClass}>الهاتف (10 أرقام) *</label>
              <input
                required
                dir="ltr"
                maxLength={10}
                className={`${inputClass} text-left tabular-nums`}
                value={form.phone}
                onChange={(e) => setForm({...form, phone: e.target.value.replace(/\D/g, '')})}
                placeholder="09XXXXXXXX"
              />
            </div>

            <div>
              <label className={labelClass}>الراتب الأساسي (د.ل) *</label>
              <input
                required
                type="number"
                min={1}
                step="any"
                className={`${inputClass} tabular-nums`}
                value={form.base_salary || ''}
                onChange={(e) => setForm({...form, base_salary: Number(e.target.value)})}
                placeholder="0"
              />
            </div>

            <div>
              <label className={labelClass}>رصيد الإجازات السنوية</label>
              <input
                type="number"
                min={0}
                className={`${inputClass} tabular-nums`}
                value={form.annual_leave_balance}
                onChange={(e) =>
                  setForm({...form, annual_leave_balance: Number(e.target.value || 0)})
                }
              />
            </div>

            <div>
              <label className={labelClass}>العنوان *</label>
              <input
                required
                className={inputClass}
                value={form.address}
                onChange={(e) => setForm({...form, address: e.target.value})}
                placeholder="المدينة - الحي"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              إلغاء
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ الموظف
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="حذف الموظف"
        message={`هل أنت متأكد من حذف الموظف "${deleteTarget?.full_name}"؟`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteEmployee(deleteTarget.id);
            setDeleteTarget(null);
            onNotify('success', 'تم حذف الموظف.');
            onDataChanged();
            void load();
          } catch (err) {
            setDeleteTarget(null);
            onNotify('error', err instanceof Error ? err.message : 'لا يمكن حذف الموظف.');
          }
        }}
      />
    </div>
  );
}
