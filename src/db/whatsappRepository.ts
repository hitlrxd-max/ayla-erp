import {execute, getDB, queryAll, queryOne} from './client';
import type {
  DailyManagerSummary,
  TimetableSlot,
  WhatsAppDraft,
  WhatsAppLessonDetail,
  WhatsAppLog,
  WhatsAppLogStatus,
  WhatsAppSectionMapping,
  WhatsAppSettings,
  WhatsAppTemplate,
  WhatsAppTemplateAudience,
  WhatsAppTemplateCategory,
} from '../types';
import {formatCurrencyFixed, getDayName, getTodayISO} from '../utils/format';
import {applySignature, generateUUID, getTodayTimetableDay} from '../utils/whatsapp';
import {logAudit} from './repository';

function nowISO(): string {
  return new Date().toISOString();
}

async function enqueueSync(
  entityType: string,
  entityUuid: string,
  operation: 'CREATE' | 'UPDATE' | 'DELETE',
  payload: Record<string, unknown>
): Promise<void> {
  const db = await getDB();
  const ts = nowISO();
  execute(
    db,
    `INSERT INTO sync_queue (uuid, entity_type, entity_uuid, operation, payload_json, synced, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
    [generateUUID(), entityType, entityUuid, operation, JSON.stringify(payload), ts, ts]
  );
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function getWhatsAppSettings(): Promise<WhatsAppSettings> {
  const db = await getDB();
  const row = queryOne<WhatsAppSettings>(db, 'SELECT * FROM whatsapp_settings WHERE id = 1');
  if (row) {
    return {
      ...row,
      mode: row.connected_phone?.trim() ? (row.mode === 'connected' ? 'connected' : 'manual') : 'manual',
      default_country_code: row.default_country_code || '+218',
    };
  }
  return {
    id: 1,
    uuid: '',
    connected_phone: '',
    manager_phone: '',
    school_signature: '',
    default_country_code: '+218',
    mode: 'manual',
    updated_at: '',
  };
}

export async function saveWhatsAppSettings(input: {
  connected_phone: string;
  manager_phone: string;
  school_signature: string;
  default_country_code: string;
  mode?: 'manual' | 'connected';
}): Promise<WhatsAppSettings> {
  const db = await getDB();
  const existing = queryOne<WhatsAppSettings>(db, 'SELECT * FROM whatsapp_settings WHERE id = 1');
  const uuid = existing?.uuid || generateUUID();
  const ts = nowISO();
  const connectedPhone = input.connected_phone.trim();
  const managerPhone = input.manager_phone.trim();
  const signature = input.school_signature.trim();
  const countryCode = input.default_country_code.trim() || '+218';
  const mode: 'manual' | 'connected' =
    connectedPhone && input.mode === 'connected' ? 'connected' : 'manual';

  execute(
    db,
    `INSERT INTO whatsapp_settings (id, uuid, connected_phone, manager_phone, school_signature, default_country_code, mode, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       connected_phone = excluded.connected_phone,
       manager_phone = excluded.manager_phone,
       school_signature = excluded.school_signature,
       default_country_code = excluded.default_country_code,
       mode = excluded.mode,
       updated_at = excluded.updated_at`,
    [uuid, connectedPhone, managerPhone, signature, countryCode, mode, ts]
  );

  await enqueueSync('whatsapp_settings', uuid, existing ? 'UPDATE' : 'CREATE', {
    connected_phone: connectedPhone,
    manager_phone: managerPhone,
    school_signature: signature,
    default_country_code: countryCode,
    mode,
    updated_at: ts,
  });
  await logAudit('whatsapp_settings', uuid, existing ? 'UPDATE' : 'CREATE', 'تحديث إعدادات واتساب المحلية');

  return {
    id: 1,
    uuid,
    connected_phone: connectedPhone,
    manager_phone: managerPhone,
    school_signature: signature,
    default_country_code: countryCode,
    mode,
    updated_at: ts,
  };
}

// ---------------------------------------------------------------------------
// Group Links Mapping
// ---------------------------------------------------------------------------

export async function getWhatsAppSectionMappings(): Promise<WhatsAppSectionMapping[]> {
  const db = await getDB();
  const rows = queryAll<{
    section_id: number;
    section_name: string;
    grade_id: number;
    grade_name: string;
    link_id: number | null;
    link_uuid: string | null;
    group_name: string | null;
    invite_link: string | null;
    updated_at: string | null;
  }>(
    db,
    `SELECT
       sec.id AS section_id,
       sec.name AS section_name,
       g.id AS grade_id,
       g.name AS grade_name,
       wl.id AS link_id,
       wl.uuid AS link_uuid,
       wl.group_name AS group_name,
       wl.invite_link AS invite_link,
       wl.updated_at AS updated_at
     FROM sections sec
     JOIN grades g ON g.id = sec.grade_id
     LEFT JOIN whatsapp_group_links wl ON wl.section_id = sec.id
     ORDER BY g.sort_order ASC, g.id ASC, sec.name ASC`
  );
  return rows.map((r) => ({
    section_id: r.section_id,
    section_name: r.section_name,
    grade_id: r.grade_id,
    grade_name: r.grade_name,
    label: `${r.grade_name} - ${r.section_name}`,
    link_id: r.link_id,
    link_uuid: r.link_uuid,
    group_name: r.group_name ?? '',
    invite_link: r.invite_link ?? '',
    updated_at: r.updated_at,
  }));
}

export async function saveWhatsAppGroupLink(input: {
  section_id: number;
  group_name: string;
  invite_link: string;
}): Promise<void> {
  const db = await getDB();
  const existing = queryOne<{id: number; uuid: string}>(
    db,
    'SELECT id, uuid FROM whatsapp_group_links WHERE section_id = ?',
    [input.section_id]
  );
  const ts = nowISO();
  const groupName = input.group_name.trim();
  const inviteLink = input.invite_link.trim();

  if (!groupName && !inviteLink) {
    if (existing) {
      execute(db, 'DELETE FROM whatsapp_group_links WHERE section_id = ?', [input.section_id]);
      await enqueueSync('whatsapp_group_links', existing.uuid, 'DELETE', {
        section_id: input.section_id,
        updated_at: ts,
      });
      await logAudit('whatsapp_group_links', existing.uuid, 'DELETE', `فصل ربط الشعبة #${input.section_id}`);
    }
    return;
  }

  const uuid = existing?.uuid || generateUUID();
  execute(
    db,
    `INSERT INTO whatsapp_group_links (uuid, section_id, group_name, invite_link, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(section_id) DO UPDATE SET
       group_name = excluded.group_name,
       invite_link = excluded.invite_link,
       updated_at = excluded.updated_at`,
    [uuid, input.section_id, groupName, inviteLink, ts]
  );

  await enqueueSync('whatsapp_group_links', uuid, existing ? 'UPDATE' : 'CREATE', {
    section_id: input.section_id,
    group_name: groupName,
    invite_link: inviteLink,
    updated_at: ts,
  });
  await logAudit(
    'whatsapp_group_links',
    uuid,
    existing ? 'UPDATE' : 'CREATE',
    `ربط الشعبة #${input.section_id} بمجموعة: ${groupName || inviteLink}`
  );
}

// ---------------------------------------------------------------------------
// Today's Lessons & Optional Details
// ---------------------------------------------------------------------------

export async function getTodayLessonsForSection(sectionId: number): Promise<TimetableSlot[]> {
  if (!sectionId) return [];
  const db = await getDB();
  const dayOfWeek = getTodayTimetableDay();
  return queryAll<TimetableSlot>(
    db,
    `SELECT ts.*, sub.name AS subject_name, tc.full_name AS teacher_name
     FROM timetable_slots ts
     LEFT JOIN subjects sub ON sub.id = ts.subject_id
     LEFT JOIN teachers tc ON tc.id = ts.teacher_id
     WHERE ts.section_id = ? AND ts.day_of_week = ? AND ts.subject_id IS NOT NULL
     ORDER BY ts.period_no ASC`,
    [sectionId, dayOfWeek]
  );
}

export async function getLessonDetailsForDate(
  sectionId: number,
  detailDate: string
): Promise<WhatsAppLessonDetail[]> {
  if (!sectionId) return [];
  const db = await getDB();
  return queryAll<WhatsAppLessonDetail>(
    db,
    `SELECT * FROM whatsapp_lesson_details
     WHERE section_id = ? AND detail_date = ?
     ORDER BY id ASC`,
    [sectionId, detailDate]
  );
}

export async function saveLessonDetailsForDate(
  sectionId: number,
  detailDate: string,
  items: Array<{
    subject_name: string;
    lesson_note: string;
    homework_note: string;
    exam_note: string;
    memorization_note: string;
  }>
): Promise<void> {
  const db = await getDB();
  const ts = nowISO();
  for (const item of items) {
    const subjectName = item.subject_name.trim();
    if (!subjectName) continue;
    const lesson = item.lesson_note.trim();
    const homework = item.homework_note.trim();
    const exam = item.exam_note.trim();
    const memo = item.memorization_note.trim();

    const existing = queryOne<{id: number; uuid: string}>(
      db,
      `SELECT id, uuid FROM whatsapp_lesson_details
       WHERE section_id = ? AND detail_date = ? AND subject_name = ?`,
      [sectionId, detailDate, subjectName]
    );

    if (!lesson && !homework && !exam && !memo) {
      if (existing) {
        execute(db, 'DELETE FROM whatsapp_lesson_details WHERE id = ?', [existing.id]);
        await enqueueSync('whatsapp_lesson_details', existing.uuid, 'DELETE', {
          section_id: sectionId,
          detail_date: detailDate,
          subject_name: subjectName,
          updated_at: ts,
        });
      }
      continue;
    }

    const uuid = existing?.uuid || generateUUID();
    execute(
      db,
      `INSERT INTO whatsapp_lesson_details (uuid, section_id, detail_date, subject_name, lesson_note, homework_note, exam_note, memorization_note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(section_id, detail_date, subject_name) DO UPDATE SET
         lesson_note = excluded.lesson_note,
         homework_note = excluded.homework_note,
         exam_note = excluded.exam_note,
         memorization_note = excluded.memorization_note,
         updated_at = excluded.updated_at`,
      [uuid, sectionId, detailDate, subjectName, lesson, homework, exam, memo, ts]
    );
    await enqueueSync('whatsapp_lesson_details', uuid, existing ? 'UPDATE' : 'CREATE', {
      section_id: sectionId,
      detail_date: detailDate,
      subject_name: subjectName,
      lesson_note: lesson,
      homework_note: homework,
      exam_note: exam,
      memorization_note: memo,
      updated_at: ts,
    });
  }
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export async function getWhatsAppTemplates(): Promise<WhatsAppTemplate[]> {
  const db = await getDB();
  return queryAll<WhatsAppTemplate>(
    db,
    'SELECT * FROM whatsapp_templates ORDER BY updated_at DESC, id DESC'
  );
}

export async function saveWhatsAppTemplate(input: {
  id?: number;
  name: string;
  category: WhatsAppTemplateCategory;
  audience: WhatsAppTemplateAudience;
  body: string;
}): Promise<WhatsAppTemplate> {
  const db = await getDB();
  const ts = nowISO();
  const name = input.name.trim();
  const body = input.body.trim();

  if (input.id) {
    const existing = queryOne<WhatsAppTemplate>(
      db,
      'SELECT * FROM whatsapp_templates WHERE id = ?',
      [input.id]
    );
    const uuid = existing?.uuid || generateUUID();
    execute(
      db,
      `UPDATE whatsapp_templates
       SET name = ?, category = ?, audience = ?, body = ?, updated_at = ?
       WHERE id = ?`,
      [name, input.category, input.audience, body, ts, input.id]
    );
    await enqueueSync('whatsapp_templates', uuid, 'UPDATE', {
      name,
      category: input.category,
      audience: input.audience,
      body,
      updated_at: ts,
    });
    await logAudit('whatsapp_templates', uuid, 'UPDATE', `تعديل قالب واتساب: ${name}`);
    return queryOne<WhatsAppTemplate>(db, 'SELECT * FROM whatsapp_templates WHERE id = ?', [
      input.id,
    ])!;
  }

  const uuid = generateUUID();
  execute(
    db,
    `INSERT INTO whatsapp_templates (uuid, name, category, audience, body, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'admin', ?, ?)`,
    [uuid, name, input.category, input.audience, body, ts, ts]
  );
  const created = queryOne<WhatsAppTemplate>(
    db,
    'SELECT * FROM whatsapp_templates WHERE uuid = ?',
    [uuid]
  )!;
  await enqueueSync('whatsapp_templates', uuid, 'CREATE', {
    name,
    category: input.category,
    audience: input.audience,
    body,
    updated_at: ts,
  });
  await logAudit('whatsapp_templates', uuid, 'CREATE', `إنشاء قالب واتساب: ${name}`);
  return created;
}

export async function deleteWhatsAppTemplate(id: number): Promise<void> {
  const db = await getDB();
  const existing = queryOne<WhatsAppTemplate>(
    db,
    'SELECT * FROM whatsapp_templates WHERE id = ?',
    [id]
  );
  if (!existing) return;
  execute(db, 'DELETE FROM whatsapp_templates WHERE id = ?', [id]);
  await enqueueSync('whatsapp_templates', existing.uuid, 'DELETE', {
    id,
    updated_at: nowISO(),
  });
  await logAudit('whatsapp_templates', existing.uuid, 'DELETE', `حذف قالب واتساب: ${existing.name}`);
}

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

export async function getWhatsAppDrafts(): Promise<WhatsAppDraft[]> {
  const db = await getDB();
  return queryAll<WhatsAppDraft>(
    db,
    `SELECT * FROM whatsapp_drafts
     WHERE status = 'مسودة'
     ORDER BY CASE WHEN scheduled_at = '' THEN 1 ELSE 0 END ASC, scheduled_at ASC, id DESC`
  );
}

export async function saveWhatsAppDraft(input: {
  id?: number;
  section_id: number | null;
  target_label: string;
  target_phone: string;
  target_link: string;
  message_body: string;
  scheduled_at: string;
}): Promise<WhatsAppDraft> {
  const db = await getDB();
  const ts = nowISO();
  const targetLabel = input.target_label.trim();
  const targetPhone = input.target_phone.trim();
  const targetLink = input.target_link.trim();
  const messageBody = input.message_body.trim();
  const scheduledAt = input.scheduled_at.trim();

  if (input.id) {
    const existing = queryOne<WhatsAppDraft>(db, 'SELECT * FROM whatsapp_drafts WHERE id = ?', [
      input.id,
    ]);
    const uuid = existing?.uuid || generateUUID();
    execute(
      db,
      `UPDATE whatsapp_drafts
       SET section_id = ?, target_label = ?, target_phone = ?, target_link = ?, message_body = ?, scheduled_at = ?, updated_at = ?
       WHERE id = ?`,
      [input.section_id, targetLabel, targetPhone, targetLink, messageBody, scheduledAt, ts, input.id]
    );
    await enqueueSync('whatsapp_drafts', uuid, 'UPDATE', {
      section_id: input.section_id,
      target_label: targetLabel,
      target_phone: targetPhone,
      target_link: targetLink,
      message_body: messageBody,
      scheduled_at: scheduledAt,
      updated_at: ts,
    });
    return queryOne<WhatsAppDraft>(db, 'SELECT * FROM whatsapp_drafts WHERE id = ?', [input.id])!;
  }

  const uuid = generateUUID();
  execute(
    db,
    `INSERT INTO whatsapp_drafts (uuid, section_id, target_label, target_phone, target_link, message_body, scheduled_at, status, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'مسودة', 'admin', ?, ?)`,
    [uuid, input.section_id, targetLabel, targetPhone, targetLink, messageBody, scheduledAt, ts, ts]
  );
  const created = queryOne<WhatsAppDraft>(db, 'SELECT * FROM whatsapp_drafts WHERE uuid = ?', [
    uuid,
  ])!;
  await enqueueSync('whatsapp_drafts', uuid, 'CREATE', {
    section_id: input.section_id,
    target_label: targetLabel,
    target_phone: targetPhone,
    target_link: targetLink,
    message_body: messageBody,
    scheduled_at: scheduledAt,
    status: 'مسودة',
    updated_at: ts,
  });
  await logAudit('whatsapp_drafts', uuid, 'CREATE', `حفظ مسودة واتساب إلى: ${targetLabel}`);
  return created;
}

export async function markWhatsAppDraftSent(id: number): Promise<void> {
  const db = await getDB();
  const existing = queryOne<WhatsAppDraft>(db, 'SELECT * FROM whatsapp_drafts WHERE id = ?', [id]);
  if (!existing) return;
  const ts = nowISO();
  execute(db, "UPDATE whatsapp_drafts SET status = 'مُرسل', updated_at = ? WHERE id = ?", [ts, id]);
  await enqueueSync('whatsapp_drafts', existing.uuid, 'UPDATE', {
    status: 'مُرسل',
    updated_at: ts,
  });
}

export async function deleteWhatsAppDraft(id: number): Promise<void> {
  const db = await getDB();
  const existing = queryOne<WhatsAppDraft>(db, 'SELECT * FROM whatsapp_drafts WHERE id = ?', [id]);
  if (!existing) return;
  execute(db, 'DELETE FROM whatsapp_drafts WHERE id = ?', [id]);
  await enqueueSync('whatsapp_drafts', existing.uuid, 'DELETE', {
    id,
    updated_at: nowISO(),
  });
  await logAudit('whatsapp_drafts', existing.uuid, 'DELETE', `حذف مسودة واتساب إلى: ${existing.target_label}`);
}

// ---------------------------------------------------------------------------
// Message Logs
// ---------------------------------------------------------------------------

export async function getWhatsAppLogs(statusFilter?: string): Promise<WhatsAppLog[]> {
  const db = await getDB();
  if (statusFilter && statusFilter !== 'all') {
    return queryAll<WhatsAppLog>(
      db,
      'SELECT * FROM whatsapp_logs WHERE status = ? ORDER BY id DESC',
      [statusFilter]
    );
  }
  return queryAll<WhatsAppLog>(db, 'SELECT * FROM whatsapp_logs ORDER BY id DESC');
}

export async function createWhatsAppLog(input: {
  section_id?: number | null;
  recipient_label: string;
  recipient_phone: string;
  message_body: string;
  status: WhatsAppLogStatus;
  failure_reason?: string;
  channel: 'wa.me' | 'copy' | 'group_link';
}): Promise<WhatsAppLog> {
  const db = await getDB();
  const uuid = generateUUID();
  const ts = nowISO();
  execute(
    db,
    `INSERT INTO whatsapp_logs (uuid, section_id, recipient_label, recipient_phone, message_body, status, failure_reason, sent_by, channel, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'مدير النظام', ?, ?, ?)`,
    [
      uuid,
      input.section_id ?? null,
      input.recipient_label.trim(),
      input.recipient_phone.trim(),
      input.message_body,
      input.status,
      input.failure_reason?.trim() ?? '',
      input.channel,
      ts,
      ts,
    ]
  );
  const created = queryOne<WhatsAppLog>(db, 'SELECT * FROM whatsapp_logs WHERE uuid = ?', [uuid])!;
  await enqueueSync('whatsapp_logs', uuid, 'CREATE', {
    recipient_label: input.recipient_label,
    recipient_phone: input.recipient_phone,
    status: input.status,
    failure_reason: input.failure_reason ?? '',
    channel: input.channel,
    updated_at: ts,
  });
  await logAudit(
    'whatsapp_logs',
    uuid,
    'CREATE',
    `تسجيل رسالة واتساب (${input.status}) إلى: ${input.recipient_label}`
  );
  return created;
}

export async function updateWhatsAppLogStatus(
  id: number,
  status: WhatsAppLogStatus,
  failureReason = ''
): Promise<void> {
  const db = await getDB();
  const existing = queryOne<WhatsAppLog>(db, 'SELECT * FROM whatsapp_logs WHERE id = ?', [id]);
  if (!existing) return;
  const ts = nowISO();
  execute(
    db,
    'UPDATE whatsapp_logs SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ?',
    [status, failureReason, ts, id]
  );
  await enqueueSync('whatsapp_logs', existing.uuid, 'UPDATE', {
    status,
    failure_reason: failureReason,
    updated_at: ts,
  });
}

// ---------------------------------------------------------------------------
// Daily Manager Summary (Real DB Aggregation)
// ---------------------------------------------------------------------------

export async function buildDailyManagerSummary(signature = ''): Promise<DailyManagerSummary> {
  const db = await getDB();
  const today = getTodayISO();
  const dayName = getDayName(getTodayTimetableDay());

  const instCollected =
    queryOne<{total: number}>(
      db,
      'SELECT COALESCE(SUM(amount), 0) AS total FROM installment_payments WHERE paid_at = ?',
      [today]
    )?.total ?? 0;

  const svcCollected =
    queryOne<{total: number}>(
      db,
      'SELECT COALESCE(SUM(amount), 0) AS total FROM service_payments WHERE paid_at = ?',
      [today]
    )?.total ?? 0;

  const expensesToday =
    queryOne<{total: number}>(
      db,
      'SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE expense_date = ?',
      [today]
    )?.total ?? 0;

  const payrollToday =
    queryOne<{total: number}>(
      db,
      'SELECT COALESCE(SUM(amount), 0) AS total FROM payroll_payments WHERE paid_at = ?',
      [today]
    )?.total ?? 0;

  const absencesToday =
    queryOne<{c: number}>(
      db,
      "SELECT COUNT(*) AS c FROM attendance WHERE date = ? AND status = 'غائب'",
      [today]
    )?.c ?? 0;

  const presentToday =
    queryOne<{c: number}>(
      db,
      "SELECT COUNT(*) AS c FROM attendance WHERE date = ? AND status = 'حاضر'",
      [today]
    )?.c ?? 0;

  const collectedToday = Number(instCollected) + Number(svcCollected);
  const netToday = collectedToday - Number(expensesToday) - Number(payrollToday);

  const lines = [
    `📊 ملخص اليوم الإداري — ${dayName} (${today})`,
    `━━━━━━━━━━━━━━━━`,
    `💰 إجمالي المحصل اليوم: ${formatCurrencyFixed(collectedToday)}`,
    `🧾 إجمالي المصاريف اليوم: ${formatCurrencyFixed(expensesToday)}`,
    `💼 الرواتب المصروفة اليوم: ${formatCurrencyFixed(payrollToday)}`,
    `⚖️ صافي الحركة اليومية: ${formatCurrencyFixed(netToday)}`,
    `👥 غياب الطلاب اليوم: ${absencesToday} طالب`,
    `✅ حضور الطلاب اليوم: ${presentToday} طالب`,
  ];

  const message = applySignature(lines.join('\n'), signature);

  return {
    date: today,
    collectedToday,
    expensesToday: Number(expensesToday),
    payrollToday: Number(payrollToday),
    absencesToday: Number(absencesToday),
    presentToday: Number(presentToday),
    message,
  };
}
