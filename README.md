# آيلا | Ayla ERP

**نظام آيلا (Ayla ERP)** لإدارة المدارس — تطبيق ويب تقدمي (**PWA**) باللغة العربية (**RTL**) يعمل بنهج **Local-First** فوق قاعدة بيانات **SQLite** حقيقية (`sql.js` WebAssembly) محفوظة محلياً داخل المتصفح عبر **IndexedDB**، مع طابور مزامنة (`sync_queue`) وطبقة `SyncAdapter` جاهزة للربط مع خادم سحابي لاحقاً دون تعديل الواجهة أو استعلامات SQL.

**Ayla ERP (آيلا ERP)** is a Local-First, RTL Arabic School ERP Progressive Web App (**PWA**) powered by real in-browser **SQLite** (`sql.js` WebAssembly) persisted to **IndexedDB**, with a built-in `sync_queue` and pluggable `SyncAdapter` architecture ready for future cloud synchronization.

---

## الهوية البصرية | Design System
- **Very Light:** `#FFFDFE` (الخلفيات الرئيسية، البطاقات، الجداول، الحقول)
- **Soft Lavender:** `#DBB5EE` (الخلفيات الثانوية الناعمة، رؤوس الجداول، التحديدات والحدود)
- **Deep Purple:** `#4C0585` (القائمة النشطة، الأزرار الرئيسية، العناوين، الأيقونات المهمة)
- **الخطوط والأرقام:** `Cairo` / `Tajawal` مع `tabular-nums` وعملة `د.ل`، وضبط `dir="ltr"` على التواريخ والأوقات وأرقام الهواتف والرموز.

---

## الوحدات الرئيسية | Core Modules
1. **لوحة التحكم (Dashboard):** مؤشرات الأداء المالي والإداري، تنبيهات الأقساط المتأخرة، نسب السداد حسب الصف، التحصيل خلال 7 أيام، وآخر الدفعات.
2. **الطلاب (Students):** سجل الطلاب والأرشيف، **ملف الطالب** التفصيلي مع سجل الأقساط والدفعات والحضور والدرجات وقائمة المستندات، تحصيل الدفعات وعكسها، الحضور الجماعي، الدرجات، ونقل الطلاب وترحيلهم.
3. **الإعداد الدراسي (Academic Setup):** المعلمون، المواد، الصفوف والشعب، الجدول الدراسي الأسبوعي (7 حصص + توليد تلقائي + طباعة أفقية)، معالج بداية السنة، والسنوات الدراسية.
4. **المالية (Finance):** الرسوم، الأقساط (توليد غير مكرر Idempotent)، المصاريف، حصص المعلمين، المركز المالي (التقرير المالي، دفتر الصندوق والجرد، الخصومات التدقيقية، إقفال الفترة)، الخدمات والاشتراكات، والرواتب.
5. **الفواتير والطباعة الموحّدة (A4 Invoices & Reports):** فاتورة رسوم دراسية A4 ديناميكية وقالب `PrintableReportLayout` موحّد بالشعار الرسمي للمدرسة وتذييل رسمي وعزل تام للطباعة (`@media print`).
6. **واتساب (WhatsApp):** ربط مجموعات الشعب، الإعلان اليومي وملخص اليوم للمدير، المسودات، السجل، والقوالب مع متغيرات ديناميكية وفتح الروابط عبر `wa.me` بدون خادم وسيط.
7. **الإدارة (Administration):** حضور الموظفين، الموظفون، مركز التقارير (8 تقارير قابلة للطباعة وتصدير CSV بترميز UTF-8 BOM + النسخ الاحتياطي `.sqlite`/JSON والاستعادة)، المستخدمون والصلاحيات، وسجل العمليات (Audit Log).

---

## المعمارية المحلية أولاً | Local-First Architecture
```text
UI (React 19 + Tailwind CSS v4)
  └── Repositories (src/db/*Repository.ts)
        ├── SQLite Engine (sql.js WASM) ──► IndexedDB Persistence (src/db/client.ts)
        ├── Schema & Versioned Migrations (src/db/schema.ts, src/db/migrations.ts)
        └── Mutation Queue (sync_queue table with UUID & updated_at)
              └── SyncAdapter (src/sync/)
                    ├── LocalOnlyAdapter (active by default — zero external env vars required)
                    └── RemoteSyncAdapter (activated when VITE_SYNC_API_URL is configured)
```

---

## التشغيل محلياً | Run Locally

### المتطلبات | Prerequisites
- Node.js 20+ (يفضّل LTS)
- npm 10+

### الأوامر | Commands
```bash
# تثبيت الاعتماديات / Install dependencies
npm install

# تشغيل بيئة التطوير على المنفذ 3000 / Start dev server
npm run dev

# فحص الأنواع / Type check
npm run typecheck

# بناء نسخة الإنتاج / Build production bundle
npm run build

# معاينة نسخة الإنتاج محلياً / Preview production build
npm run preview
```

---

## النشر التلقائي من GitHub | Automated Deployment

### 1. GitHub Pages (مُعدّ تلقائياً)
يحتوي المشروع على سير عمل GitHub Actions جاهز في `.github/workflows/deploy.yml`:
- يعمل تلقائياً عند كل `git push` إلى الفرع `main` (أو يدوياً عبر `workflow_dispatch`).
- ينفّذ `npm run typecheck` ثم `npm run build` مع ضبط `VITE_BASE_PATH=/<repo-name>/` تلقائياً لدعم المسارات الفرعية وملفات `sql-wasm-browser.wasm` والشعار وملفات PWA.
- **التفعيل مرة واحدة فقط:** في مستودع GitHub افتح **Settings → Pages** واختر **Source: GitHub Actions**.

### 2. Cloudflare Pages (بديل مجاني وسريع)
يمكنك ربط مستودع GitHub مباشرة بـ **Cloudflare Pages** بالإعدادات التالية:
- **Framework preset:** `Vite`
- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Environment variable:** `VITE_BASE_PATH=/`

> **ملاحظة:** لا يتم رفع أي ملفات `.env` أو `.sqlite` أو `.db` أو نسخ احتياطية إلى GitHub (مُستثناة بالكامل في `.gitignore`). يتم حفظ البيانات محلياً في متصفح كل مستخدم، ويمكن تصدير/استعادة نسخة `.sqlite` أو `JSON` من داخل صفحة **التقارير**.
