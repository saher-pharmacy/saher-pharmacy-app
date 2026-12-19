// منطق تقارير الشيفت والفريق — مشترك بين الواجهة (app/page.tsx)
// والسيرفر (تقرير الإيميل اليومي التلقائي في app/api/cron/daily-report).
// دوال نقية: بتاخد بيانات خام (pharmacy/team/attendance/dailySales/sales/products)
// ويوم اختياري (YYYY-MM-DD بتوقيت الصيدلية) وترجع نص التقرير.

type Any = Record<string, any>;

export const fmt = (n: any) => Number(n || 0).toLocaleString("ar-EG", { maximumFractionDigits: 2 });
export const CUR: Any = { eg: "جنيه", sa: "ريال" };
export const tzOf = (pharmacy: Any) => (pharmacy?.country === "eg" ? "Africa/Cairo" : "Asia/Riyadh");
export const dayInTz = (d: any, tz: string) => new Date(d).toLocaleDateString("en-CA", { timeZone: tz });

// إزاحة المنطقة الزمنية عن UTC بالملي ثانية عند لحظة معينة.
function tzOffsetMs(date: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
  const asUTC = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUTC - Math.floor(date.getTime() / 1000) * 1000;
}
// لحظة نهاية اليوم (نص الليل اللي بعده) بتوقيت الصيدلية.
function endOfDayMs(day: string, tz: string) {
  const [y, m, d] = day.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d + 1);
  return guess - tzOffsetMs(new Date(guess), tz);
}

// مواعيد الصيدلية: الفتح 09:00 والقفل 00:00 (نص الليل) افتراضيًا،
// ولو الأعمدة لسه مش موجودة في قاعدة الإنتاج بنرجع للافتراضي من غير ما نكسر.
export const validTime = (v: any) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ""));
export function pharmacyHours(pharmacy: Any) {
  return {
    open_time: validTime(pharmacy?.open_time) ? String(pharmacy.open_time) : "09:00",
    close_time: validTime(pharmacy?.close_time) ? String(pharmacy.close_time) : "00:00",
  };
}
const minsOf = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
// لحظة قفل الصيدلية ليوم حضور معين بتوقيت الصيدلية:
// قفل 00:00 يعني نص ليل نهاية اليوم، وقفل قبل وقت الفتح (مثلًا 02:00 وفتح 09:00)
// يعني بعد نص الليل من اليوم اللي بعده، وغير كده القفل في نفس اليوم.
export function closeMsForDay(day: string, pharmacy: Any) {
  const tz = tzOf(pharmacy);
  const { open_time, close_time } = pharmacyHours(pharmacy);
  const [y, m, d] = String(day).split("-").map(Number);
  if (!y || !m || !d) return endOfDayMs(dayInTz(new Date(), tz), tz);
  const closeMins = minsOf(close_time);
  const extraDay = closeMins === 0 || closeMins < minsOf(open_time) ? 1 : 0;
  const guess = Date.UTC(y, m - 1, d + extraDay, Math.floor(closeMins / 60), closeMins % 60);
  const ms = guess - tzOffsetMs(new Date(guess), tz);
  return guess - tzOffsetMs(new Date(ms), tz); // مرور تاني عشان تغيير التوقيت الصيفي
}

export function employeeDayStats(st: Any, u: Any, day?: string) {
  const tz = tzOf(st.pharmacy);
  const today = day || dayInTz(new Date(), tz);
  const att = st.attendance.find((a: Any) => a.user_id === u.id && a.day === today);
  // المؤقت يقف عند قفل الصيدلية (افتراضي 12 بالليل) حتى لو مافيش انصراف،
  // فالساعات ما تعدّش بعد القفل لا في التقرير ولا في العداد.
  const closeMs = closeMsForDay(today, st.pharmacy);
  const attEnd = att?.check_out
    ? new Date(att.check_out).getTime()
    : Math.min(Date.now(), closeMs);
  const closedByPharmacy = !!att && !att.check_out && Date.now() >= closeMs;
  const hours = att ? Math.max(0, (attEnd - new Date(att.check_in).getTime()) / 36e5) : 0;
  const daily = st.dailySales.filter((d: Any) => d.user_id === u.id && d.day === today);
  const itemSales = st.sales.filter((s: Any) => s.user_id === u.id && dayInTz(s.created_at, tz) === today);
  const dailyTotal = daily.reduce((s: number, d: Any) => s + Number(d.amount || 0), 0);
  const itemsQty = itemSales.reduce((s: number, x: Any) => s + Number(x.qty || 0), 0);
  const itemsValue = itemSales.reduce((s: number, x: Any) => s + Number(x.retail || 0) * Number(x.qty || 0), 0);
  const share = itemSales.reduce((s: number, x: Any) => s + Number(x.share || 0), 0)
    + daily.reduce((s: number, d: Any) => s + Number(d.share || 0), 0);
  // تفصيل مبيعات الأصناف: سطر لكل صنف، والمرتجعات (كمية سالبة) لوحدها
  const byItem = new Map<string, Any>();
  for (const x of itemSales) {
    const qty = Number(x.qty || 0);
    const key = (qty < 0 ? "return:" : "sale:") + (x.product_name || "صنف");
    const line = byItem.get(key) || { name: x.product_name || "صنف", qty: 0, value: 0, isReturn: qty < 0 };
    line.qty += Math.abs(qty);
    line.value += Number(x.retail || 0) * qty;
    byItem.set(key, line);
  }
  const itemLines = [...byItem.values()].filter((l) => l.qty > 0);
  return { tz, today, att, hours, dailyTotal, itemsQty, itemsValue, share, itemLines, closeMs, closedByPharmacy };
}

export function itemDetailLines(itemLines: Any[], cur: string) {
  if (!itemLines.length) return ["مفيش مبيعات أصناف النهاردة"];
  return itemLines.map((l) => l.isReturn
    ? `• مرتجع ${l.name} × ${fmt(l.qty)} = -${fmt(Math.abs(l.value))} ${cur}`
    : `• ${l.name} × ${fmt(l.qty)} = ${fmt(l.value)} ${cur}`);
}

export function shortagesOf(st: Any) {
  return st.products.filter((p: Any) => Number(p.qty) <= Number(p.min_stock));
}

const titleOf = (u: Any) => u.job_title || (u.role === "manager" ? "مدير" : "دكتور");

export function shiftReportText(st: Any, u: Any, cur: string, day?: string) {
  const { tz, today, att, hours, dailyTotal, itemsQty, itemsValue, share, itemLines } = employeeDayStats(st, u, day);
  const shortages = shortagesOf(st);
  return [
    "📋 تقرير نهاية الشيفت — ساهر صيدليتي",
    `الموظف: ${u.name} (${titleOf(u)})`,
    `الصيدلية: ${st.pharmacy.name}`,
    `التاريخ: ${today}`,
    att ? `الحضور: ${new Date(att.check_in).toLocaleTimeString("ar-EG", { timeZone: tz })} · ساعات الشيفت لحد دلوقتي: ${fmt(hours)} ساعة` : "الحضور: لسه ما اتسجلش حضور النهاردة",
    `مبيعاتي اليومية النهاردة: ${fmt(dailyTotal)} ${cur}`,
    `مبيعات الأصناف النهاردة: ${fmt(itemsQty)} علبة بقيمة ${fmt(itemsValue)} ${cur}`,
    ...itemDetailLines(itemLines, cur),
    `نصيب ربحي النهاردة: ${fmt(share)} ${cur}`,
    shortages.length ? `النواقص اللي محتاجة طلب (${shortages.length}):` : "النواقص: مافيش نواقص تحتاج طلب ✅",
    ...shortages.map((p: Any) => `• ${p.name} (المتوفر ${fmt(p.qty)})`),
  ].join("\n");
}

// التقرير الشامل بسيط بطلب المستخدم: من غير أصناف ولا نواقص ولا نصيب ربح —
// لكل موظف الحضور والانصراف والساعات وإجمالي مبيعاته، وفي الآخر إجمالي الصيدلية.
export function teamReportText(st: Any, cur: string, day?: string) {
  const rows = st.team.map((u: Any) => ({ u, ...employeeDayStats(st, u, day) }));
  const today = day || rows[0]?.today || new Date().toLocaleDateString("en-CA");
  const present = rows.filter((r: Any) => r.att).length;
  const totalSales = rows.reduce((s: number, r: Any) => s + r.dailyTotal + r.itemsValue, 0);
  const time = (d: any, tz: string) => new Date(d).toLocaleTimeString("ar-EG", { timeZone: tz });
  return [
    "📊 تقرير الفريق الكامل — ساهر صيدليتي",
    `الصيدلية: ${st.pharmacy.name}`,
    `التاريخ: ${today}`,
    "",
    ...rows.flatMap((r: Any) => [
      `👤 ${r.u.name} (${titleOf(r.u)})`,
      r.att
        ? `الحضور: ${time(r.att.check_in, r.tz)} · الانصراف: ${r.att.check_out ? time(r.att.check_out, r.tz) : r.closedByPharmacy ? "قفلت الصيدلية (من غير انصراف)" : "لسه موجود"} · ساعات الشغل: ${fmt(r.hours)} ساعة`
        : "الحضور: ما حضرش النهاردة",
      `مبيعاته: ${fmt(r.dailyTotal + r.itemsValue)} ${cur}`,
      "",
    ]),
    "— الإجماليات —",
    `إجمالي مبيعات الصيدلية: ${fmt(totalSales)} ${cur}`,
    `الحاضرين: ${present} من ${rows.length}`,
  ].join("\n");
}

// يوم التقرير وقت تنفيذ الـcron: الـcron بيضرب 00:01 بتوقيت الرياض.
// لو الوقت المحلي للصيدلية بعد نص الليل (قبل الضهر) يبقى اليوم اللي لسه خالص (امبارح)،
// ولو قبل نص الليل (صيدليات مصر 23:01 شتاءً) يبقى تقرير النهاردة اللي بيقفل.
export function reportDayFor(pharmacy: Any, now = new Date()) {
  const tz = tzOf(pharmacy);
  const localHour = Number(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour: "2-digit", hourCycle: "h23",
  }).format(now));
  const today = dayInTz(now, tz);
  if (localHour >= 12) return today;
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}
