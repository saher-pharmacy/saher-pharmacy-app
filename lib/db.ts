import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";

// طبقة بيانات بسيطة: Supabase عند توفر المتغيرات، وذاكرة مؤقتة للتطوير المحلي فقط.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
export const usingSupabase = Boolean(url && key);
const sb = usingSupabase ? createClient(url!, key!, {
  auth: { persistSession: false },
  // منع كاش Next.js لطلبات fetch: بدونه كانت بيانات الفريق تظهر قديمة لدقائق
  global: { fetch: (input: any, init: any = {}) => fetch(input, { ...init, cache: "no-store" }) },
}) : null;

type Row = Record<string, any>;
const mem: Record<string, Row[]> = ((globalThis as any).__saherMem ??= {
  pharmacies: [], users: [], sessions: [], products: [], movements: [],
  sales: [], attendance: [], daily_sales: [], notification_reads: [], email_codes: [], backups: [], debts: [],
});

export const uid = () => crypto.randomUUID();
export const nowISO = () => new Date().toISOString();

export async function select(table: string, filters: Record<string, any> = {}, columns?: string): Promise<Row[]> {
  if (!sb) return (mem[table] ??= []).filter((r) => Object.entries(filters).every(([k, v]) => r[k] === v));
  let q: any = sb.from(table).select(columns || (table === "users" ? "id,pharmacy_id,name,mobile,email,email_verified,password_hash,role,disabled,profit_percent,salary,shift_hours,work_days,job_title,created_at" : "*"));
  for (const [k, v] of Object.entries(filters)) q = q.eq(k, v);
  // Supabase/PostgREST يقطع الرد عند 1000 صف افتراضيًا؛ نرفع الحد حتى لا تختفي بيانات
  const { data, error } = await q.range(0, 9999);
  if (error) throw new Error(error.message);
  return data ?? [];
}
// attendance وdaily_sales لهما عمود id في المخطط؛ تجريدهما كان يجعل update()
// في وضع الذاكرة يطابق أول صف بلا id (انصراف الدكتور حدّث صف المدير).
const NO_ID = new Set(["sessions", "notification_reads"]);
const NO_CREATED = new Set(["sessions", "attendance", "daily_sales", "notification_reads"]);
// backups له id وcreated_at في المخطط، فبيتضافوا تلقائيًا زي باقي الجداول.
export async function insert(table: string, row: Row): Promise<Row> {
  const full: Row = { ...row };
  if (!NO_ID.has(table) && !full.id) full.id = uid();
  if (NO_ID.has(table)) delete full.id;
  if (!NO_CREATED.has(table) && !full.created_at) full.created_at = nowISO();
  if (NO_CREATED.has(table)) delete full.created_at;
  if (!sb) {
    // مواعيد الصيدلية الافتراضية في وضع الذاكرة زي قيم الأعمدة في المخطط
    if (table === "pharmacies") { full.open_time ??= "09:00"; full.close_time ??= "00:00"; }
    (mem[table] ??= []).push(full); return full;
  }
  const { data, error } = await sb.from(table).insert(full).select().single();
  if (error) throw new Error(error.message);
  return data;
}
export async function update(table: string, id: string, patch: Row): Promise<void> {
  if (!sb) { if (!id) return; const r = mem[table].find((x) => x.id === id); if (r) Object.assign(r, patch); return; }
  const { error } = await sb.from(table).update(patch).eq("id", id);
  if (error) throw new Error(error.message);
}
export async function updateWhere(table: string, filters: Record<string, any>, patch: Row): Promise<void> {
  if (!sb) { mem[table].forEach((r) => { if (Object.entries(filters).every(([k, v]) => r[k] === v)) Object.assign(r, patch); }); return; }
  let q: any = sb.from(table).update(patch);
  for (const [k, v] of Object.entries(filters)) q = q.eq(k, v);
  const { error } = await q;
  if (error) throw new Error(error.message);
}
export async function remove(table: string, id: string): Promise<void> {
  if (!sb) { mem[table] = mem[table].filter((x) => x.id !== id); return; }
  const { error } = await sb.from(table).delete().eq("id", id);
  if (error) throw new Error(error.message);
}
export async function removeWhere(table: string, filters: Record<string, any>): Promise<void> {
  if (!sb) { mem[table] = mem[table].filter((r) => !Object.entries(filters).every(([k, v]) => r[k] === v)); return; }
  let q: any = sb.from(table).delete();
  for (const [k, v] of Object.entries(filters)) q = q.eq(k, v);
  const { error } = await q;
  if (error) throw new Error(error.message);
}
