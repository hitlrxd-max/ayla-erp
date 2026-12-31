import {useEffect, useState} from 'react';
import {Check, Pencil, Plus, ShieldCheck, Trash2, UserCheck, UserX} from 'lucide-react';
import {
  deleteAppUser,
  getAppUsers,
  saveAppUser,
  toggleAppUserActive,
} from '../../db/adminRepository';
import type {AppUser, AppUserRole} from '../../types';
import {APP_USER_ROLES, ROLE_PERMISSIONS_SUMMARY} from '../../utils/admin';
import {
  ConfirmModal,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui';

export function UsersPage({
  refreshKey,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [users, setUsers] = useState<AppUser[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppUser | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    username: '',
    full_name: '',
    role: 'مدير النظام' as AppUserRole,
    password: '',
    is_active: true,
  });

  const load = async () => {
    setUsers(await getAppUsers());
  };

  useEffect(() => {
    void load();
  }, [refreshKey]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      username: '',
      full_name: '',
      role: users.length === 0 ? 'مدير النظام' : 'موظف إداري',
      password: '',
      is_active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (u: AppUser) => {
    setEditing(u);
    setForm({
      username: u.username,
      full_name: u.full_name,
      role: u.role,
      password: '',
      is_active: Boolean(u.is_active),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[a-zA-Z0-9._-]{3,}$/.test(form.username.trim())) {
      onNotify('error', 'اسم المستخدم يجب أن يكون 3 أحرف إنجليزية أو أرقام على الأقل.');
      return;
    }
    if (!form.full_name.trim()) {
      onNotify('error', 'الرجاء إدخال الاسم الكامل.');
      return;
    }
    if (!editing && form.password.trim().length < 6) {
      onNotify('error', 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
      return;
    }
    if (editing && form.password.trim() && form.password.trim().length < 6) {
      onNotify('error', 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.');
      return;
    }

    setSaving(true);
    try {
      await saveAppUser({
        id: editing?.id,
        username: form.username,
        full_name: form.full_name,
        role: form.role,
        password: form.password || undefined,
        is_active: form.is_active,
      });
      setModalOpen(false);
      onNotify('success', editing ? 'تم تحديث بيانات المستخدم.' : 'تم إنشاء حساب المستخدم بنجاح.');
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'اسم المستخدم مستخدم مسبقاً.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#6E5A7F]">
          <ShieldCheck className="h-4 w-4 text-[#4C0585]" />
          <span>حسابات المستخدمين والأدوار المحلية (كلمات المرور مشفرة بـ SHA-256)</span>
        </div>
        <button type="button" onClick={openCreate} className={primaryBtnClass}>
          <Plus className="h-4 w-4" />
          مستخدم جديد
        </button>
      </div>

      {/* Users Table */}
      <section className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden shadow-[0_1px_3px_rgba(76,5,133,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                <th className="px-5 py-3">اسم المستخدم</th>
                <th className="px-5 py-3">الاسم الكامل</th>
                <th className="px-5 py-3">الدور</th>
                <th className="px-5 py-3">الحالة</th>
                <th className="px-5 py-3 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE4F6]">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-sm text-[#6E5A7F]">
                    لا يوجد مستخدمون مضافون بعد — أنشئ أول حساب مستخدم للبدء
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="transition hover:bg-[#F6EEFB]/60">
                    <td className="px-5 py-3.5 font-mono text-xs font-bold text-[#4C0585]" dir="ltr">
                      {u.username}
                    </td>
                    <td className="px-5 py-3.5 font-bold text-[#1F0D30]">{u.full_name}</td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex rounded-full border border-[#DBB5EE] bg-[#F3E7FA] px-2.5 py-0.5 text-xs font-bold text-[#4C0585]">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      {u.is_active ? (
                        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                          نشط
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full border border-[#EBDDF4] bg-[#FBF7FE] px-2.5 py-0.5 text-xs font-semibold text-[#6E5A7F]">
                          معطل
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          title={u.is_active ? 'تعطيل الحساب' : 'تفعيل الحساب'}
                          onClick={async () => {
                            await toggleAppUserActive(u.id, !u.is_active);
                            onNotify(
                              'success',
                              u.is_active ? 'تم تعطيل حساب المستخدم.' : 'تم تفعيل حساب المستخدم.'
                            );
                            onDataChanged();
                            void load();
                          }}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          {u.is_active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          title="تعديل"
                          onClick={() => openEdit(u)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="حذف"
                          onClick={() => setDeleteTarget(u)}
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

      {/* Add/Edit User Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'تعديل حساب مستخدم' : 'مستخدم جديد'}
        subtitle={users.length === 0 && !editing ? 'إعداد أول حساب إداري للنظام' : undefined}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>اسم المستخدم *</label>
              <input
                required
                dir="ltr"
                className={`${inputClass} text-left font-mono`}
                value={form.username}
                onChange={(e) => setForm({...form, username: e.target.value})}
                placeholder="username"
              />
            </div>
            <div>
              <label className={labelClass}>الاسم الكامل *</label>
              <input
                required
                className={inputClass}
                value={form.full_name}
                onChange={(e) => setForm({...form, full_name: e.target.value})}
                placeholder="أدخل الاسم الكامل"
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>الدور والصلاحية *</label>
            <select
              className={inputClass}
              value={form.role}
              onChange={(e) => setForm({...form, role: e.target.value as AppUserRole})}
            >
              {APP_USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-[#6E5A7F]">
              {ROLE_PERMISSIONS_SUMMARY[form.role]}
            </p>
          </div>

          <div>
            <label className={labelClass}>
              {editing ? 'كلمة مرور جديدة (اتركها فارغة للإبقاء على الحالية)' : 'كلمة المرور *'}
            </label>
            <input
              type="password"
              dir="ltr"
              required={!editing}
              className={`${inputClass} text-left`}
              value={form.password}
              onChange={(e) => setForm({...form, password: e.target.value})}
              placeholder="••••••"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-[#422859] cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm({...form, is_active: e.target.checked})}
              className="h-4 w-4 rounded border-[#D5BBE6] accent-[#4C0585]"
            />
            حساب نشط
          </label>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              إلغاء
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              <Check className="h-4 w-4" />
              حفظ المستخدم
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="حذف حساب المستخدم"
        message={`هل أنت متأكد من حذف حساب "${deleteTarget?.full_name}"؟`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteAppUser(deleteTarget.id);
          setDeleteTarget(null);
          onNotify('success', 'تم حذف حساب المستخدم.');
          onDataChanged();
          void load();
        }}
      />
    </div>
  );
}
