import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { select } from "@/lib/db";
import { sendEmail, escapeHtml, validEmail } from "@/lib/email";
import { teamReportText, reportDayFor, CUR } from "@/lib/report";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// تقرير الفريق اليومي التلقائي بالإيميل للمدير بعد قفل الصيدلية (12 بالليل).
// Vercel Cron بيضرب 00:01 بتوقيت الرياض (21:01 UTC) — شوف vercel.json.
// الحماية: لو CRON_SECRET متظبط في البيئة لازم Authorization: Bearer <CRON_SECRET>
// (Vercel بيبعتها لوحده لما المتغير موجود). لو مش متظبط الـendpoint مفتوح —
// حط CRON_SECRET في Vercel زي ما هو موثق في README.
function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const got = Buffer.from(req.headers.get("authorization") || "", "utf8");
  const want = Buffer.from(`Bearer ${secret}`, "utf8");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

export async function GET(req: NextRequest) {
  if (!authorized(req))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const [pharmacies, users, products, attendance, sales, dailySales] = await Promise.all([
      select("pharmacies", {}),
      select("users", {}),
      select("products", {}),
      select("attendance", {}),
      select("sales", {}),
      select("daily_sales", {}),
    ]);
    let emailsSent = 0, emailsFailed = 0, skipped = 0;
    for (const pharmacy of pharmacies) {
      const team = users.filter((u: any) => u.pharmacy_id === pharmacy.id);
      const managers = team.filter((u: any) =>
        u.role === "manager" && !u.disabled && u.email_verified && validEmail(u.email));
      if (!managers.length) { skipped++; continue; }
      // اليوم اللي لسه خالص بتوقيت الصيدلية نفسها وقت التنفيذ
      const day = reportDayFor(pharmacy);
      const st = {
        pharmacy, team,
        products: products.filter((r: any) => r.pharmacy_id === pharmacy.id),
        attendance: attendance.filter((r: any) => r.pharmacy_id === pharmacy.id),
        sales: sales.filter((r: any) => r.pharmacy_id === pharmacy.id),
        dailySales: dailySales.filter((r: any) => r.pharmacy_id === pharmacy.id),
      };
      const text = teamReportText(st, CUR[pharmacy.country] || "ريال", day);
      const subject = `📊 تقرير الفريق اليومي — ${pharmacy.name} — ${day}`;
      const html = `<div dir="rtl" style="font-family:sans-serif;text-align:right;white-space:pre-wrap;line-height:1.7">${escapeHtml(text)}</div>`;
      for (const manager of managers) {
        try {
          await sendEmail({ to: manager.email, name: manager.name, subject, text, html });
          emailsSent++;
        } catch { emailsFailed++; }
      }
    }
    return NextResponse.json({
      ok: true, pharmacies: pharmacies.length, emailsSent, emailsFailed, skipped,
    });
  } catch {
    return NextResponse.json({ error: "daily report failed" }, { status: 500 });
  }
}
