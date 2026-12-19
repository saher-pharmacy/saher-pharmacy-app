import crypto from "crypto";
import { select, insert, update, remove, removeWhere, uid, nowISO } from "./db";
import { pharmacyHours, validTime } from "./report";

export const TZ: Record<string, string> = { eg: "Africa/Cairo", sa: "Asia/Riyadh" };
export const dayIn = (tz: string, d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export function normalizeMobile(raw: string): { mobile: string; country: "eg" | "sa" } | null {
  let s = String(raw || "").replace(/[\s-]/g, "");
  if (s.startsWith("0020")) s = "+20" + s.slice(4);
  if (s.startsWith("00966")) s = "+966" + s.slice(5);
  if (/^\+201[0125]\d{8}$/.test(s)) return { mobile: "0" + s.slice(3), country: "eg" };
  if (/^01[0125]\d{8}$/.test(s)) return { mobile: s, country: "eg" };
  if (/^\+9665\d{8}$/.test(s)) return { mobile: "0" + s.slice(4), country: "sa" };
  if (/^05\d{8}$/.test(s)) return { mobile: s, country: "sa" };
  return null;
}

export function hashPassword(pw: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + crypto.scryptSync(pw, salt, 64).toString("hex");
}
export function verifyPassword(pw: string, stored: string) {
  const [salt, hash] = String(stored).split(":");
  if (!salt || !hash) return false;
  const calc = crypto.scryptSync(pw, salt, 64);
  return crypto.timingSafeEqual(calc, Buffer.from(hash, "hex"));
}
const tokenHash = (t: string) => crypto.createHash("sha256").update(t).digest("hex");

export async function createSession(userId: string) {
  const token = crypto.randomBytes(32).toString("hex");
  await insert("sessions", { id: tokenHash(token), token_hash: tokenHash(token), user_id: userId, expires_at: new Date(Date.now() + 30 * 864e5).toISOString() });
  return token;
}
export async function userFromToken(token: string | null) {
  if (!token) return null;
  const rows = await select("sessions", { token_hash: tokenHash(token) });
  const s = rows[0];
  if (!s || new Date(s.expires_at) < new Date()) return null;
  const users = await select("users", { id: s.user_id });
  const user = users[0];
  if (!user || user.disabled) return null;
  if (user.email && !user.email_verified) return null;
  const ph = (await select("pharmacies", { id: user.pharmacy_id }))[0];
  return { user, pharmacy: ph };
}
export async function destroySession(token: string) {
  await removeWhere("sessions", { token_hash: tokenHash(token) });
}

export async function recordCheckIn(user: any, pharmacy: any) {
  const day = dayIn(TZ[pharmacy.country]);
  const existing = (await select("attendance", { user_id: user.id, day }))[0];
  if (!existing) await insert("attendance", { pharmacy_id: pharmacy.id, user_id: user.id, day, check_in: nowISO(), check_out: null });
  else if (existing.check_out) await update("attendance", existing.id, { check_out: null });
  return !existing;
}
export async function recordCheckOut(user: any, pharmacy: any) {
  const day = dayIn(TZ[pharmacy.country]);
  const existing = (await select("attendance", { user_id: user.id, day }))[0];
  if (existing) await update("attendance", existing.id, { check_out: nowISO() });
}

export const trialInfo = (_pharmacy: any) => ({ daysLeft: 0, active: true, subscribed: true }); // التجربة/الاشتراك مؤجلان — التطبيق مفتوح بالكامل حاليًا

const pubUser = (u: any) => ({
  id: u.id, name: u.name, mobile: u.mobile, role: u.role, disabled: !!u.disabled,
  profit_percent: Number(u.profit_percent || 0), salary: Number(u.salary || 0), job_title: u.job_title || "",
  shift_hours: Number(u.shift_hours || 0), work_days: Number(u.work_days || 0),
});

export async function stateFor(user: any, pharmacy: any) {
  const manager = user.role === "manager";
  // الفلترة بـ pharmacy_id في قاعدة البيانات نفسها، لا جلب كل الصيدليات والفلترة في JS
  const [products, movements, sales, attendance, dailySales, team, reads, backups, debts] = await Promise.all([
    select("products", { pharmacy_id: pharmacy.id }),
    select("movements", { pharmacy_id: pharmacy.id }),
    select("sales", { pharmacy_id: pharmacy.id }),
    select("attendance", { pharmacy_id: pharmacy.id }),
    select("daily_sales", { pharmacy_id: pharmacy.id }),
    select("users", { pharmacy_id: pharmacy.id }),
    select("notification_reads", { user_id: user.id }),
    manager ? select("backups", { pharmacy_id: pharmacy.id }, "id,created_at") : Promise.resolve([]),
    select("debts", { pharmacy_id: pharmacy.id }),
  ]);
  const sortDesc = (a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at));
  return {
    me: pubUser(user),
    // مواعيد الصيدلية بقيم افتراضية (فتح 09:00 وقفل 00:00) لو الأعمدة لسه مش موجودة
    pharmacy: { id: pharmacy.id, name: pharmacy.name, country: pharmacy.country, invite_code: manager ? pharmacy.invite_code : null, ...pharmacyHours(pharmacy) },
    trial: trialInfo(pharmacy),
    serverNow: nowISO(),
    products: products.map((p: any) => ({ ...p, wholesale: manager ? p.wholesale : null })),
    movements: movements.sort(sortDesc).slice(0, 300),
    sales: (manager ? sales : sales.filter((s: any) => s.user_id === user.id))
      .map((s: any) => ({ ...s, wholesale: manager ? s.wholesale : null, profit: manager ? s.profit : null }))
      .sort(sortDesc),
    attendance: (manager ? attendance : attendance.filter((a: any) => a.user_id === user.id))
      .sort((a: any, b: any) => String(b.day).localeCompare(String(a.day))),
    dailySales: (manager ? dailySales : dailySales.filter((d: any) => d.user_id === user.id))
      .sort((a: any, b: any) => String(b.day).localeCompare(String(a.day))),
    team: manager ? team.map(pubUser) : [pubUser(user)],
    // ديون العملاء (بيع بالآجل) لكل الفريق، مع اسم اللي سجّل كل دين
    debts: debts.map((d: any) => ({
      ...d, amount: Number(d.amount || 0), paid: Number(d.paid || 0),
      created_by_name: team.find((u: any) => u.id === d.created_by)?.name || "",
    })).sort(sortDesc),
    readAlerts: reads.map((r: any) => r.alert_key),
    // آخر نسخة احتياطية محفوظة جوه البرنامج (للمدير بس) — الواجهة بتقارن بيها الـ12 ساعة
    lastBackupAt: manager ? (backups.sort(sortDesc)[0]?.created_at ?? null) : null,
  };
}

export class ApiError extends Error { status = 400; }
const err = (m: string) => { throw new ApiError(m); };

export async function handleAction(user: any, pharmacy: any, type: string, p: any = {}) {
  const manager = user.role === "manager";
  const needManager = () => { if (!manager) err("الصلاحية دي للمدير بس"); };
  const memberInPharmacy = async (userId: any) => {
    const t = (await select("users", { id: userId }))[0];
    if (!t || t.pharmacy_id !== pharmacy.id) err("العضو ده مش موجود في صيدليتك");
    return t;
  };

  switch (type) {
    case "saveProduct": {
      const data = {
        pharmacy_id: pharmacy.id, name: String(p.name || "").trim(), barcode: String(p.barcode || ""),
        category: String(p.category || ""), qty: Number(p.qty || 0), min_stock: Number(p.min_stock || 0),
        expiry: p.expiry || null, supplier: String(p.supplier || ""),
        retail: p.retail === "" || p.retail == null ? null : Number(p.retail),
        wholesale: manager ? (p.wholesale === "" || p.wholesale == null ? null : Number(p.wholesale)) : undefined,
      };
      if (!data.name) err("اكتب اسم الصنف");
      if (data.barcode) {
        const dup = (await select("products", { pharmacy_id: pharmacy.id })).find((x: any) => x.barcode === data.barcode && x.id !== p.id);
        if (dup) err("الباركود ده مستخدم لصنف تاني: " + dup.name);
      }
      if (p.id) {
        const existing = (await select("products", { id: p.id }))[0];
        if (!existing || existing.pharmacy_id !== pharmacy.id) err("الصنف مش موجود");
        if (!manager) {
          // الدكتور يعدّل الاسم/الفئة/الصلاحية/المورد/الباركود بس؛
          // الكمية والحد الأدنى والأسعار للمدير فقط (منع تضخيم العمولة بتعديل السعر قبل البيع)
          data.qty = existing.qty; data.min_stock = existing.min_stock;
          data.retail = existing.retail; delete (data as any).wholesale;
        }
        await update("products", p.id, data);
      }
      else {
        if (!manager) (data as any).wholesale = null;
        await insert("products", data);
      }
      return { ok: true };
    }
    case "deleteProduct": {
      needManager();
      const existing = (await select("products", { id: p.id }))[0];
      if (!existing || existing.pharmacy_id !== pharmacy.id) err("الصنف مش موجود");
      await remove("products", p.id); return { ok: true };
    }
    case "adjustQty": {
      const prod = (await select("products", { id: p.id }))[0];
      if (!prod || prod.pharmacy_id !== pharmacy.id) err("الصنف مش موجود");
      const kind = p.kind || (Number(p.delta || 0) < 0 ? "بيع" : "استلام");
      // المرتجع دايمًا علبة واحدة مهما اتبعت، عشان ما يبقاش باب لتضخيم المخزون
      const delta = kind === "مرتجع" ? 1 : Number(p.delta || 0);
      // الاستلام (أي زيادة في المخزون) للمدير بس، حتى لا يُعاد بيع نفس العلبة لعمولة متكررة
      // المرتجع استثناء مسموح للدكتور لأنه مربوط ببيع سابق (بيتفحص تحت في السيرفر)
      if (kind !== "مرتجع" && (kind === "استلام" || delta > 0)) needManager();
      if (kind === "مرتجع") {
        // صافي المباع من حركات الصنف نفسه: بيع بالسالب ومرتجع بالموجب
        const moves = await select("movements", { pharmacy_id: pharmacy.id, product_id: prod.id });
        const netSold = -moves.filter((m: any) => m.kind === "بيع" || m.kind === "مرتجع")
          .reduce((s: number, m: any) => s + Number(m.qty_change || 0), 0);
        if (netSold < 1) err(`مافيش بيع مسجل للصنف «${prod.name}» يترجع — المرتجع لازم يكون مقابل بيع سابق`);
      }
      if (delta < 0 && kind === "بيع" && prod.expiry && String(prod.expiry).slice(0, 10) < dayIn(TZ[pharmacy.country]))
        err(`الصنف «${prod.name}» منتهي الصلاحية (${String(prod.expiry).slice(0, 10)}) — ما ينفعش يتباع`);
      const newQty = Math.max(0, Number(prod.qty) + delta);
      const applied = newQty - Number(prod.qty);
      await update("products", prod.id, { qty: newQty });
      await insert("movements", { pharmacy_id: pharmacy.id, user_id: user.id, product_id: prod.id, product_name: prod.name, kind, qty_change: applied });
      let share: number | null = null;
      if ((delta < 0 && kind === "بيع") || kind === "مرتجع") {
        // المرتجع سجل بيع سالب بنفس منطق الربح/النصيب وبنسبة اللي عمل المرتجع،
        // فتقارير الربح والرواتب تتظبط لوحدها
        const qty = kind === "مرتجع" ? -Math.abs(applied) : Math.abs(applied);
        const profit = prod.retail != null && prod.wholesale != null ? (Number(prod.retail) - Number(prod.wholesale)) * qty : 0;
        const percent = Number(user.profit_percent || 0);
        share = Math.round(profit * percent) / 100;
        await insert("sales", { pharmacy_id: pharmacy.id, user_id: user.id, product_name: prod.name, qty, retail: prod.retail, wholesale: prod.wholesale, profit, percent, share });
      }
      return { ok: true, share };
    }
    case "importProducts": {
      needManager();
      for (const r of (p.rows || []).slice(0, 1000)) {
        if (!r.name) continue;
        await insert("products", { pharmacy_id: pharmacy.id, name: r.name, barcode: r.barcode || "", category: r.category || "", qty: Number(r.qty || 0), min_stock: Number(r.min_stock || 0), expiry: r.expiry || null, supplier: r.supplier || "", wholesale: r.wholesale === "" ? null : Number(r.wholesale), retail: r.retail === "" ? null : Number(r.retail) });
      }
      return { ok: true };
    }
    case "loadSamples": {
      const existing = await select("products", { pharmacy_id: pharmacy.id });
      if (existing.length) err("الصيدلية فيها أصناف أصلًا — الأصناف التجريبية بتتحمّل بس لو المخزون فاضي");
      const eg = pharmacy.country === "eg";
      const samples = eg ? SAMPLES_EG : SAMPLES_SA;
      for (const s of samples) await insert("products", { pharmacy_id: pharmacy.id, ...s });
      return { ok: true };
    }
    case "markAlertRead":
      await insert("notification_reads", { id: uid(), user_id: user.id, alert_key: String(p.key) }).catch(() => {});
      return { ok: true };
    case "saveMemberData": {
      needManager();
      const target = (await select("users", { id: p.userId }))[0];
      if (!target || target.pharmacy_id !== pharmacy.id) err("العضو ده مش موجود في صيدليتك");
      const num = (v: any, label: string, min: number, max: number) => {
        const n = Number(v);
        if (!Number.isFinite(n) || n < min || n > max) err(`${label} لازم تكون رقم من ${min} إلى ${max}`);
        return n;
      };
      // الحقول غير المرسلة (أو الفارغة) تحتفظ بقيمتها الحالية ولا تُصفَّر؛
      // الصفر الصريح المرسل فقط هو ما يصفّر الحقل.
      const patch: Record<string, number> = {};
      const take = (sent: any, key: string, label: string, min: number, max: number) => {
        if (sent === "" || sent == null) return;
        patch[key] = num(sent, label, min, max);
      };
      take(p.percent, "profit_percent", "نسبة ربح المبيعات ٪", 0, 100);
      take(p.salary, "salary", "الراتب الشهري", 0, 100000000);
      take(p.shift_hours, "shift_hours", "ساعات الشيفت", 0, 24);
      take(p.work_days, "work_days", "أيام العمل/شهر", 0, 31);
      const profit_percent = patch.profit_percent ?? Number(target.profit_percent || 0);
      const hasDaily = p.dailyAmount !== "" && p.dailyAmount != null;
      const dailyAmount = hasDaily ? num(p.dailyAmount, "مبيعات اليومية", 0, 100000000) : null;
      const day = p.day || dayIn(TZ[pharmacy.country]);
      if (hasDaily) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day));
        const dt = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
        if (!dt || dt.getUTCFullYear() !== +m![1] || dt.getUTCMonth() !== +m![2] - 1 || dt.getUTCDate() !== +m![3])
          err("تاريخ مبيعات اليومية مش صحيح");
      }
      if (Object.keys(patch).length) await update("users", target.id, patch);
      // نصيب ربح المبيعات اليدوية: المبلغ × نسبة العضو وقت الحفظ (snapshot)
      const dailyShare = hasDaily ? Math.round(Number(dailyAmount) * profit_percent) / 100 : null;
      if (hasDaily) {
        try {
          const existing = (await select("daily_sales", { user_id: target.id, day }))[0];
          if (existing) await update("daily_sales", existing.id, { amount: dailyAmount, percent: profit_percent, share: dailyShare, note: p.note || existing.note || "" });
          else await insert("daily_sales", { pharmacy_id: pharmacy.id, user_id: target.id, day, amount: dailyAmount, percent: profit_percent, share: dailyShare, note: p.note || "" });
        } catch (e: any) {
          err(`اتحفظت بيانات ${target.name}، لكن مبيعات اليومية ما اتحفظتش: ${e?.message || "حصل خطأ"} — جرّب حفظ البيانات تاني`);
        }
      }
      return { ok: true, percent: profit_percent, dailySaved: hasDaily, dailyShare };
    }
    case "setProfitPercent": {
      needManager(); await memberInPharmacy(p.userId);
      const v = Math.min(100, Math.max(0, Number(p.percent || 0)));
      await update("users", p.userId, { profit_percent: v });
      return { ok: true, percent: v };
    }
    case "setSalary": {
      needManager(); await memberInPharmacy(p.userId);
      await update("users", p.userId, { salary: Number(p.salary || 0), shift_hours: Number(p.shift_hours || 0), work_days: Number(p.work_days || 0) });
      return { ok: true };
    }
    case "setDailySales": {
      needManager();
      const target = await memberInPharmacy(p.userId);
      const day = p.day || dayIn(TZ[pharmacy.country]);
      const amount = Number(p.amount || 0);
      const percent = Number(target.profit_percent || 0);
      const share = Math.round(amount * percent) / 100;
      const existing = (await select("daily_sales", { user_id: p.userId, day }))[0];
      if (existing) await update("daily_sales", existing.id, { amount, percent, share, note: p.note || "" });
      else await insert("daily_sales", { pharmacy_id: pharmacy.id, user_id: p.userId, day, amount, percent, share, note: p.note || "" });
      return { ok: true, percent, share };
    }
    case "deleteDailySales": {
      needManager();
      const existing = (await select("daily_sales", { id: p.id }))[0];
      if (!existing || existing.pharmacy_id !== pharmacy.id) err("السجل مش موجود");
      await remove("daily_sales", p.id); return { ok: true };
    }
    case "setDisabled": {
      needManager(); await memberInPharmacy(p.userId);
      await update("users", p.userId, { disabled: !!p.disabled });
      if (p.disabled) await removeWhere("sessions", { user_id: p.userId });
      return { ok: true };
    }
    case "setJobTitle": {
      needManager(); await memberInPharmacy(p.userId);
      const titles = ["مدير", "دكتور", "محاسب", "مساعد صيدلي", "كاشير", "مندوب"];
      if (!titles.includes(String(p.title))) err("وظيفة مش معروفة");
      await update("users", p.userId, { job_title: String(p.title) });
      return { ok: true, title: String(p.title) };
    }
    case "deleteMember": {
      needManager(); await memberInPharmacy(p.userId);
      if (p.userId === user.id) err("ما تقدرش تحذف حسابك");
      await removeWhere("sessions", { user_id: p.userId });
      await remove("users", p.userId);
      return { ok: true };
    }
    case "setPharmacyHours": {
      needManager();
      const open_time = String(p.open_time || ""), close_time = String(p.close_time || "");
      if (!validTime(open_time) || !validTime(close_time))
        err("اكتب مواعيد صح بصيغة ساعة:دقيقة — مثلًا الفتح 09:00 والقفل 00:00");
      try {
        await update("pharmacies", pharmacy.id, { open_time, close_time });
      } catch (e: any) {
        // الأعمدة لسه مش مضافة في قاعدة الإنتاج: رسالة واضحة بدل خطأ قاعدة بيانات خام
        if (/open_time|close_time|schema cache|column/i.test(String(e?.message || "")))
          err("مواعيد الصيدلية لسه بتتجهز في قاعدة البيانات — جرّب تاني بعد شوية");
        throw e;
      }
      return { ok: true, open_time, close_time };
    }
    case "regenerateInvite": {
      needManager();
      const code = inviteCode();
      await update("pharmacies", pharmacy.id, { invite_code: code });
      return { ok: true, code };
    }
    case "changePassword": {
      if (!verifyPassword(String(p.current || ""), user.password_hash)) err("كلمة المرور الحالية غلط");
      if (String(p.next || "").length < 8) err("كلمة المرور الجديدة 8 حروف على الأقل");
      await update("users", user.id, { password_hash: hashPassword(String(p.next)) });
      return { ok: true };
    }
    case "addDebt": {
      // بيع بالآجل: أي حد في الفريق يسجّل دين عميل
      const customer_name = String(p.customer_name || "").trim();
      if (!customer_name) err("اكتب اسم العميل");
      // رقم الموبايل إلزامي ولازم صيغته صح (مصري 01 أو سعودي 05، أو بصيغة دولية)
      const phoneNorm = normalizeMobile(String(p.phone || ""));
      if (!phoneNorm) err("اكتب رقم موبايل صحيح للعميل — مصري بيبدأ بـ01 أو سعودي بيبدأ بـ05");
      const amount = Number(p.amount);
      if (!Number.isFinite(amount) || amount <= 0) err("مبلغ الدين لازم يكون رقم أكبر من صفر");
      const saved = await insert("debts", {
        pharmacy_id: pharmacy.id, customer_name,
        phone: phoneNorm!.mobile, amount, paid: 0,
        note: String(p.note || "").trim(), created_by: user.id,
      });
      return { ok: true, debt: saved };
    }
    case "payDebt": {
      const debt = (await select("debts", { id: p.id }))[0];
      if (!debt || debt.pharmacy_id !== pharmacy.id) err("الدين ده مش موجود في صيدليتك");
      const amount = Number(p.amount);
      if (!Number.isFinite(amount) || amount <= 0) err("مبلغ الدفعة لازم يكون رقم أكبر من صفر");
      const remaining = Number(debt.amount || 0) - Number(debt.paid || 0);
      if (remaining <= 0) err("الدين ده اتسدد بالكامل خلاص");
      if (amount > remaining + 0.001) err(`الدفعة أكبر من المتبقي (${remaining})`);
      const paid = Math.round((Number(debt.paid || 0) + amount) * 100) / 100;
      await update("debts", debt.id, { paid });
      return { ok: true, paid, remaining: Math.round((Number(debt.amount || 0) - paid) * 100) / 100 };
    }
    case "deleteDebt": {
      needManager();
      const debt = (await select("debts", { id: p.id }))[0];
      if (!debt || debt.pharmacy_id !== pharmacy.id) err("الدين ده مش موجود في صيدليتك");
      await remove("debts", debt.id);
      return { ok: true };
    }
    case "saveBackup": {
      needManager();
      // نسخة احتياطية تتخزن جوه البرنامج (جدول backups) مش تنزل على جهاز المدير
      const [products, movements, sales, attendance, dailySales, team, debts] = await Promise.all([
        select("products", { pharmacy_id: pharmacy.id }),
        select("movements", { pharmacy_id: pharmacy.id }),
        select("sales", { pharmacy_id: pharmacy.id }),
        select("attendance", { pharmacy_id: pharmacy.id }),
        select("daily_sales", { pharmacy_id: pharmacy.id }),
        select("users", { pharmacy_id: pharmacy.id }),
        select("debts", { pharmacy_id: pharmacy.id }),
      ]);
      const data = {
        exported_at: nowISO(),
        pharmacy: { id: pharmacy.id, name: pharmacy.name, country: pharmacy.country, ...pharmacyHours(pharmacy) },
        team: team.map(pubUser), // من غير أي كلمات مرور
        products, movements, sales, attendance, dailySales, debts,
      };
      const saved = await insert("backups", { pharmacy_id: pharmacy.id, data });
      // نحتفظ بآخر 14 نسخة بس للصيدلية دي
      const all = (await select("backups", { pharmacy_id: pharmacy.id }, "id,created_at"))
        .sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)));
      for (const old of all.slice(14)) await remove("backups", old.id);
      return { ok: true, backup: { id: saved.id, created_at: saved.created_at } };
    }
    case "listBackups": {
      needManager();
      const all = (await select("backups", { pharmacy_id: pharmacy.id }, "id,created_at"))
        .sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)));
      return { ok: true, backups: all.slice(0, 14).map((b: any) => ({ id: b.id, created_at: b.created_at })) };
    }
    case "getBackup": {
      // تنزيل اختياري لآخر نسخة محفوظة (أو نسخة معينة بـ id)
      needManager();
      const rows = p.id
        ? await select("backups", { id: p.id, pharmacy_id: pharmacy.id })
        : (await select("backups", { pharmacy_id: pharmacy.id }))
            .sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)));
      const b = rows[0];
      if (!b) err("مافيش نسخة احتياطية محفوظة لسه");
      return { ok: true, backup: { id: b.id, created_at: b.created_at }, data: b.data };
    }
    default: err("طلب غير معروف");
  }
}

export const inviteCode = () => Array.from({ length: 8 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[crypto.randomInt(32)]).join("");

const soon = (days: number) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
const SAMPLES_SA = [
  { name: "بنادول 500 مجم", barcode: "6281001001010", category: "مسكنات", qty: 42, min_stock: 10, expiry: soon(240), supplier: "نوفا", wholesale: 9.5, retail: 13.65 },
  { name: "فيتامين د3 1000", barcode: "6281001002024", category: "فيتامينات", qty: 4, min_stock: 8, expiry: soon(25), supplier: "نوفا", wholesale: 32, retail: 45 },
  { name: "أوجمنتين 1 جم", barcode: "6281001003038", category: "مضادات حيوية", qty: 0, min_stock: 6, expiry: soon(180), supplier: "الدواء", wholesale: 58, retail: 76 },
  { name: "كريم مرطب", barcode: "6281001004042", category: "عناية بالبشرة", qty: 15, min_stock: 5, expiry: soon(-5), supplier: "بيوديرما", wholesale: 70, retail: 99 },
];
const SAMPLES_EG = [
  { name: "بنادول 500 مجم", barcode: "6221001001017", category: "مسكنات", qty: 42, min_stock: 10, expiry: soon(240), supplier: "ابن سينا فارما", wholesale: 38, retail: 55 },
  { name: "فيتامين د3 1000", barcode: "6221001002021", category: "فيتامينات", qty: 4, min_stock: 8, expiry: soon(25), supplier: "المتحدة", wholesale: 120, retail: 170 },
  { name: "أوجمنتين 1 جم", barcode: "6221001003035", category: "مضادات حيوية", qty: 0, min_stock: 6, expiry: soon(180), supplier: "فارما أوفرسيز", wholesale: 210, retail: 285 },
  { name: "كريم مرطب", barcode: "6221001004049", category: "عناية بالبشرة", qty: 15, min_stock: 5, expiry: soon(-5), supplier: "المتحدة", wholesale: 260, retail: 360 },
];
