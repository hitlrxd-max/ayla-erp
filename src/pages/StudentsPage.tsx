import {useEffect, useState} from 'react';
import {Archive, Check, ChevronDown, Eye, FileText, Pencil, Plus, Search, Trash2, Users} from 'lucide-react';
import {
  deleteStudent,
  getAcademicYears,
  getGrades,
  getSections,
  getStudents,
  saveStudent,
  toggleStudentArchive,
} from '../db/repository';
import {
  parseDeliveredDocs,
  REQUIRED_STUDENT_DOCUMENTS,
} from '../db/studentProfileRepository';
import type {AcademicYear, Grade, Section, Student} from '../types';
import {formatCurrencyFixed} from '../utils/format';
import {
  ConfirmModal,
  EmptyState,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui';
import {TuitionInvoiceModal} from '../components/TuitionInvoiceModal';

export function StudentsPage({
  refreshKey,
  initialSearch = '',
  onOpenProfile,
  onNotify,
  onDataChanged,
}: {
  refreshKey: number;
  initialSearch?: string;
  onOpenProfile?: (studentId: number) => void;
  onNotify: (t: 'success' | 'error', m: string) => void;
  onDataChanged: () => void;
}) {
  const [students, setStudents] = useState<Student[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [search, setSearch] = useState(initialSearch);
  const [gradeFilter, setGradeFilter] = useState<number | ''>('');
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [archiveSuggestion, setArchiveSuggestion] = useState<{student: Student; message: string} | null>(null);
  const [invoiceStudentId, setInvoiceStudentId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Student | null>(null);
  const [healthOpen, setHealthOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [documentsChecked, setDocumentsChecked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    full_name: '',
    nationality: 'ليبيا',
    national_id: '',
    birth_date: '',
    grade_id: 0,
    section_id: 0,
    academic_year_id: 0,
    total_fees: 0,
    guardian_name: '',
    guardian_phone: '',
    student_phone: '',
    gender: 'ذكر' as 'ذكر' | 'أنثى',
    academic_level: '',
    health_notes: '',
    documents_notes: '',
    address: '',
  });

  useEffect(() => {
    setSearch(initialSearch);
  }, [initialSearch]);

  const load = async () => {
    const [g, sec, y, st] = await Promise.all([
      getGrades(),
      getSections(),
      getAcademicYears(),
      getStudents({
        search,
        gradeId: gradeFilter ? Number(gradeFilter) : undefined,
        onlyArchived: showArchived,
      }),
    ]);
    setGrades(g);
    setSections(sec);
    setYears(y);
    setStudents(st);
  };

  useEffect(() => {
    void load();
  }, [refreshKey, search, gradeFilter, showArchived]);

  const openCreate = () => {
    const gId = grades[0]?.id ?? 0;
    const firstSec = sections.find((s) => s.grade_id === gId)?.id ?? sections[0]?.id ?? 0;
    const activeY = years.find((y) => y.is_current)?.id ?? years[0]?.id ?? 0;
    const gFee = grades[0]?.annual_fee ?? 0;
    setEditing(null);
    setHealthOpen(false);
    setDocsOpen(false);
    setDocumentsChecked([]);
    setForm({
      full_name: '',
      nationality: 'ليبيا',
      national_id: '',
      birth_date: '',
      grade_id: gId,
      section_id: firstSec,
      academic_year_id: activeY,
      total_fees: gFee,
      guardian_name: '',
      guardian_phone: '',
      student_phone: '',
      gender: 'ذكر',
      academic_level: '',
      health_notes: '',
      documents_notes: '',
      address: '',
    });
    setModalOpen(true);
  };

  const openEdit = (st: Student) => {
    const parsedDocs = parseDeliveredDocs(st.documents_json);
    setEditing(st);
    setHealthOpen(Boolean(st.health_notes));
    setDocsOpen(Boolean(st.documents_notes) || parsedDocs.length > 0);
    setDocumentsChecked(parsedDocs);
    setForm({
      full_name: st.full_name,
      nationality: st.nationality,
      national_id: st.national_id,
      birth_date: st.birth_date,
      grade_id: st.grade_id,
      section_id: st.section_id,
      academic_year_id: st.academic_year_id,
      total_fees: st.total_fees,
      guardian_name: st.guardian_name,
      guardian_phone: st.guardian_phone,
      student_phone: st.student_phone,
      gender: st.gender,
      academic_level: st.academic_level,
      health_notes: st.health_notes,
      documents_notes: st.documents_notes,
      address: st.address,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!form.full_name.trim()) {
      onNotify('error', 'الرجاء إدخال الاسم الرباعي للطالب.');
      return;
    }
    if (!form.grade_id || !form.section_id || !form.academic_year_id) {
      onNotify('error', 'الرجاء إعداد السنة الدراسية والصفوف والشعب أولاً من الإعداد الدراسي.');
      return;
    }
    setSaving(true);
    try {
      await saveStudent({
        id: editing?.id,
        ...form,
        documents_json: JSON.stringify(documentsChecked),
        is_archived: editing?.is_archived ?? 0,
        status: editing?.status ?? 'منتظم',
      });
      setModalOpen(false);
      onNotify('success', editing ? 'تم تحديث بيانات الطالب.' : 'تم تسجيل الطالب الجديد بنجاح.');
      onDataChanged();
      void load();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'حدث خطأ أثناء الحفظ.');
    } finally {
      setSaving(false);
    }
  };

  const gradeSections = sections.filter((s) => s.grade_id === Number(form.grade_id));

  return (
    <div className="space-y-4">
      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-4">
        <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E5A7F]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم الطالب أو الرقم الوطني..."
              className="w-full rounded-lg border border-[#D5BBE6] bg-[#FBF7FE] py-2 pl-3 pr-9 text-sm focus:border-[#4C0585] focus:bg-[#FFFDFE] focus:outline-none focus:ring-2 focus:ring-[#4C0585]/20"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              showArchived
                ? 'border-[#4C0585] bg-[#4C0585] text-[#FFFDFE]'
                : 'border-[#D5BBE6] bg-[#FFFDFE] text-[#422859] hover:bg-[#F3E7FA]'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            الأرشيف
          </button>

          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value ? Number(e.target.value) : '')}
            className="rounded-lg border border-[#D5BBE6] bg-[#FFFDFE] px-3 py-2 text-xs font-semibold text-[#422859] focus:border-[#4C0585] focus:outline-none"
          >
            <option value="">كل الصفوف ({students.length})</option>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#4C0585]/10 px-3 py-2 text-xs font-bold text-[#4C0585] tabular-nums whitespace-nowrap">
            <Users className="h-3.5 w-3.5" />
            إجمالي الطلاب: {students.length}
          </div>
          <button type="button" onClick={openCreate} className={primaryBtnClass}>
            <Plus className="h-4 w-4" />
            طالب جديد
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] overflow-hidden">
        {students.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={showArchived ? 'لا يوجد طلاب في الأرشيف' : 'لا توجد سجلات طلاب مطابقة'}
              description="يمكنك إضافة طالب جديد أو تعديل معايير البحث والفلترة."
              action={
                !showArchived && (
                  <button type="button" onClick={openCreate} className={primaryBtnClass}>
                    <Plus className="h-4 w-4" />
                    إضافة أول طالب
                  </button>
                )
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="border-b border-[#EBDDF4] bg-[#F3E7FA] text-xs font-bold text-[#4C0585]">
                  <th className="px-4 py-3">الاسم</th>
                  <th className="px-4 py-3">الصف / الشعبة</th>
                  <th className="px-4 py-3">الهاتف</th>
                  <th className="px-4 py-3">المدفوع</th>
                  <th className="px-4 py-3">المتبقي</th>
                  <th className="px-4 py-3 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE4F6]">
                {students.map((st) => (
                  <tr key={st.id} className="transition hover:bg-[#F6EEFB]/75">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onOpenProfile?.(st.id)}
                        className="text-right font-bold text-[#1F0D30] transition hover:text-[#4C0585] cursor-pointer"
                      >
                        {st.full_name}
                      </button>
                      <div dir="ltr" className="text-right text-[11px] font-mono tabular-nums text-[#6E5A7F]">
                        {st.code}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#422859]">
                      {st.grade_name} / {st.section_name}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-right text-[#6E5A7F]" dir="ltr">
                      {st.guardian_phone || st.student_phone || '-'}
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums text-emerald-700">
                      {formatCurrencyFixed(st.paid_amount)}
                    </td>
                    <td className="px-4 py-3 font-bold tabular-nums text-red-600">
                      {formatCurrencyFixed(st.remaining_amount)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          title="عرض الملف"
                          onClick={() => onOpenProfile?.(st.id)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] transition hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="فاتورة الرسوم"
                          onClick={() => setInvoiceStudentId(st.id)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] transition hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <FileText className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="تعديل"
                          onClick={() => openEdit(st)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] transition hover:bg-[#F3E7FA] hover:text-[#4C0585] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title={st.is_archived ? 'استعادة من الأرشيف' : 'أرشفة'}
                          onClick={async () => {
                            try {
                              await toggleStudentArchive(st.id, !st.is_archived);
                              onNotify('success', st.is_archived ? 'تمت استعادة الطالب.' : 'تم نقل الطالب للأرشيف.');
                              onDataChanged();
                              void load();
                            } catch (err) {
                              onNotify('error', err instanceof Error ? err.message : 'تعذر تحديث حالة الأرشفة.');
                            }
                          }}
                          className="rounded-lg p-1.5 text-[#6E5A7F] transition hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
                        >
                          <Archive className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="حذف"
                          onClick={() => setDeleteTarget(st)}
                          className="rounded-lg p-1.5 text-[#6E5A7F] transition hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Student Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'تعديل بيانات طالب' : 'تسجيل طالب جديد'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className={labelClass}>الاسم الرباعي *</label>
            <input
              required
              className={inputClass}
              value={form.full_name}
              onChange={(e) => setForm({...form, full_name: e.target.value})}
              placeholder="أدخل الاسم الرباعي الكامل"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>الجنسية</label>
              <select
                className={inputClass}
                value={form.nationality}
                onChange={(e) => setForm({...form, nationality: e.target.value})}
              >
                <option value="ليبيا">ليبيا</option>
                <option value="تونس">تونس</option>
                <option value="مصر">مصر</option>
                <option value="الجزائر">الجزائر</option>
                <option value="أخرى">أخرى</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>الرقم الوطني (12 رقماً) *</label>
              <input
                dir="ltr"
                className={`${inputClass} text-left tabular-nums`}
                value={form.national_id}
                onChange={(e) => setForm({...form, national_id: e.target.value})}
                placeholder="12 رقماً"
              />
            </div>

            <div>
              <label className={labelClass}>تاريخ الميلاد</label>
              <div dir="ltr">
                <input
                  type="date"
                  className={`${inputClass} text-left tabular-nums`}
                  value={form.birth_date}
                  onChange={(e) => setForm({...form, birth_date: e.target.value})}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>الصف *</label>
              <select
                className={inputClass}
                value={form.grade_id}
                onChange={(e) => {
                  const gId = Number(e.target.value);
                  const sec = sections.find((s) => s.grade_id === gId);
                  const fee = grades.find((g) => g.id === gId)?.annual_fee ?? form.total_fees;
                  setForm({
                    ...form,
                    grade_id: gId,
                    section_id: sec?.id ?? form.section_id,
                    total_fees: editing ? form.total_fees : fee,
                  });
                }}
              >
                {grades.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>الشعبة *</label>
              <select
                className={inputClass}
                value={form.section_id}
                onChange={(e) => setForm({...form, section_id: Number(e.target.value)})}
              >
                {gradeSections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>السنة الدراسية *</label>
              <select
                className={inputClass}
                value={form.academic_year_id}
                onChange={(e) => setForm({...form, academic_year_id: Number(e.target.value)})}
              >
                {years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>إجمالي الرسوم (د.ل) *</label>
              <input
                type="number"
                min={0}
                className={`${inputClass} tabular-nums`}
                value={form.total_fees}
                onChange={(e) => setForm({...form, total_fees: Number(e.target.value)})}
              />
            </div>
            <div>
              <label className={labelClass}>اسم ولي الأمر *</label>
              <input
                className={inputClass}
                value={form.guardian_name}
                onChange={(e) => setForm({...form, guardian_name: e.target.value})}
                placeholder="أدخل اسم ولي الأمر"
              />
            </div>

            <div>
              <label className={labelClass}>هاتف ولي الأمر (10 أرقام)</label>
              <input
                dir="ltr"
                className={`${inputClass} text-left tabular-nums`}
                value={form.guardian_phone}
                onChange={(e) => setForm({...form, guardian_phone: e.target.value})}
                placeholder="09XXXXXXXX"
              />
            </div>
            <div>
              <label className={labelClass}>هاتف الطالب (اختياري)</label>
              <input
                dir="ltr"
                className={`${inputClass} text-left tabular-nums`}
                value={form.student_phone}
                onChange={(e) => setForm({...form, student_phone: e.target.value})}
                placeholder="09XXXXXXXX"
              />
            </div>

            <div>
              <label className={labelClass}>الجنس *</label>
              <select
                className={inputClass}
                value={form.gender}
                onChange={(e) => setForm({...form, gender: e.target.value as 'ذكر' | 'أنثى'})}
              >
                <option value="ذكر">ذكر</option>
                <option value="أنثى">أنثى</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>المستوى الدراسي</label>
            <input
              className={inputClass}
              value={form.academic_level}
              onChange={(e) => setForm({...form, academic_level: e.target.value})}
              placeholder="ملاحظة الموظف: ممتاز، يحتاج متابعة..."
            />
          </div>

          {/* Collapsible Health Notes */}
          <div className="rounded-lg border border-[#EBDDF4]">
            <button
              type="button"
              onClick={() => setHealthOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-bold text-[#422859] cursor-pointer"
            >
              <span>الحالة الصحية</span>
              <ChevronDown className={`h-4 w-4 transition ${healthOpen ? 'rotate-180' : ''}`} />
            </button>
            {healthOpen && (
              <div className="border-t border-[#EBDDF4] p-3">
                <textarea
                  rows={2}
                  className={inputClass}
                  value={form.health_notes}
                  onChange={(e) => setForm({...form, health_notes: e.target.value})}
                  placeholder="حساسية، أمراض مزمنة، ملاحظات طبية..."
                />
              </div>
            )}
          </div>

          {/* Collapsible Documents */}
          <div className="rounded-lg border border-[#EBDDF4]">
            <button
              type="button"
              onClick={() => setDocsOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-bold text-[#422859] cursor-pointer"
            >
              <span>تسليم الملف والمستندات</span>
              <ChevronDown className={`h-4 w-4 transition ${docsOpen ? 'rotate-180' : ''}`} />
            </button>
            {docsOpen && (
              <div className="space-y-3 border-t border-[#EBDDF4] p-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {REQUIRED_STUDENT_DOCUMENTS.map((doc) => {
                    const checked = documentsChecked.includes(doc);
                    return (
                      <label
                        key={doc}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                          checked
                            ? 'border-[#4C0585]/40 bg-[#F3E7FA] text-[#4C0585]'
                            : 'border-[#EBDDF4] bg-[#FFFDFE] text-[#422859] hover:bg-[#FCF9FE]'
                        }`}
                      >
                        <span>{doc}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setDocumentsChecked((prev) =>
                              prev.includes(doc) ? prev.filter((d) => d !== doc) : [...prev, doc]
                            )
                          }
                          className="h-4 w-4 accent-[#4C0585]"
                        />
                      </label>
                    );
                  })}
                </div>
                <textarea
                  rows={2}
                  className={inputClass}
                  value={form.documents_notes}
                  onChange={(e) => setForm({...form, documents_notes: e.target.value})}
                  placeholder="ملاحظات إضافية عن المستندات أو اسم المسلِّم..."
                />
              </div>
            )}
          </div>

          <div>
            <label className={labelClass}>مكان السكن</label>
            <input
              className={inputClass}
              value={form.address}
              onChange={(e) => setForm({...form, address: e.target.value})}
              placeholder="المدينة - الحي"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#EBDDF4] pt-4">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass} disabled={saving}>
              إلغاء
            </button>
            <button type="submit" className={primaryBtnClass} disabled={saving}>
              <Check className="h-4 w-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ الطالب'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="حذف سجل الطالب"
        message={`هل أنت متأكد من حذف الطالب "${deleteTarget?.full_name}"؟ سيُرفض الحذف تلقائياً إذا كانت هناك دفعات أو سجلات مالية مرتبطة.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          try {
            await deleteStudent(target.id);
            setDeleteTarget(null);
            onNotify('success', 'تم حذف سجل الطالب.');
            onDataChanged();
            void load();
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'تعذر حذف الطالب.';
            setDeleteTarget(null);
            if (!target.is_archived) {
              setArchiveSuggestion({student: target, message: msg});
            } else {
              onNotify('error', msg);
            }
          }
        }}
      />

      <ConfirmModal
        open={Boolean(archiveSuggestion)}
        title="لا يمكن حذف الطالب — هل تريد أرشفته؟"
        message={`${archiveSuggestion?.message ?? ''} هل ترغب في نقل الطالب "${archiveSuggestion?.student.full_name}" إلى الأرشيف بدلاً من الحذف للحفاظ على السجلات المالية؟`}
        confirmLabel="نعم، نقل للأرشيف"
        onCancel={() => setArchiveSuggestion(null)}
        onConfirm={async () => {
          if (!archiveSuggestion) return;
          try {
            await toggleStudentArchive(archiveSuggestion.student.id, true);
            setArchiveSuggestion(null);
            onNotify('success', 'تم نقل الطالب إلى الأرشيف بأمان.');
            onDataChanged();
            void load();
          } catch (err) {
            setArchiveSuggestion(null);
            onNotify('error', err instanceof Error ? err.message : 'تعذر أرشفة الطالب.');
          }
        }}
      />
      <TuitionInvoiceModal
        open={invoiceStudentId !== null}
        studentId={invoiceStudentId}
        onClose={() => setInvoiceStudentId(null)}
        onNotify={onNotify}
        onDataChanged={() => {
          onDataChanged();
          void load();
        }}
      />
    </div>
  );
}
