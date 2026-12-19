import { NextRequest, NextResponse } from "next/server";
import { select, insert, update } from "@/lib/db";
import { normalizeMobile, hashPassword, verifyPassword, createSession, destroySession, recordCheckIn, recordCheckOut, userFromToken, inviteCode } from "@/lib/server";
import { validEmail, maskEmail, emailConfigured, sendEmailCode, verifyEmailCode, EmailError } from "@/lib/email";

export const dynamic = "force-dynamic";
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s });
const needsVerify = (user: any) =>
  NextResponse.json({ needsVerification: true, email: maskEmail(user.email || "") });

export async function POST(req: NextRequest) {
  try {
    const p = await req.json();
    if (p.mode === "logout") {
      const token = req.headers.get("authorization")?.replace("Bearer ", "") || "";
      const ctx = await userFromToken(token);
      if (ctx) await recordCheckOut(ctx.user, ctx.pharmacy);
      await destroySession(token);
      return NextResponse.json({ ok: true });
    }
    if (p.mode === "verify" || p.mode === "resend") {
      const norm = normalizeMobile(p.mobile);
      if (!norm) return bad("رقم الموبايل مش صحيح");
      const user = (await select("users", { mobile: norm.mobile }))[0];
      if (!user || !verifyPassword(String(p.password || ""), user.password_hash))
        return bad("مش قادرين نكمل التأكيد — اتأكد من بياناتك وسجّل دخول", 401);
      if (user.disabled) return bad("الحساب ده موقوف — كلّم المدير", 403);
      if (user.email_verified || !user.email) return bad("الحساب ده مؤكد بالفعل — سجّل دخول");
      if (p.mode === "resend") {
        await sendEmailCode(user);
        return needsVerify(user);
      }
      await verifyEmailCode(user, p.code);
      await update("users", user.id, { email_verified: true });
      const pharmacy = (await select("pharmacies", { id: user.pharmacy_id }))[0];
      const isNew = await recordCheckIn(user, pharmacy);
      return NextResponse.json({ token: await createSession(user.id), isNewCheckIn: isNew });
    }
    if (p.mode === "register") {
      const norm = normalizeMobile(p.mobile);
      if (!norm) return bad("رقم الموبايل مش صحيح — مصر 01xxxxxxxxx أو السعودية 05xxxxxxxx");
      const email = validEmail(p.email);
      if (!email) return bad("اكتب بريد إلكتروني صحيح — هنبعت عليه رمز التأكيد");
      if (String(p.password || "").length < 8) return bad("كلمة المرور 8 حروف على الأقل");
      if (!String(p.name || "").trim()) return bad("اكتب اسمك");
      if (!emailConfigured()) return bad("خدمة إرسال البريد غير مهيأة — كلّم إدارة التطبيق", 503);
      if ((await select("users", { mobile: norm.mobile })).length) return bad("رقم الموبايل ده مسجل قبل كده — سجّل دخول");
      let pharmacy: any;
      if (p.role === "doctor") {
        pharmacy = (await select("pharmacies", { invite_code: String(p.inviteCode || "").trim().toUpperCase() }))[0];
        if (!pharmacy) return bad("كود الدعوة غلط — اتأكد منه من المدير");
        if (pharmacy.country !== norm.country) return bad("رقم الموبايل لازم يكون من بلد الصيدلية");
      } else {
        if (!String(p.pharmacyName || "").trim()) return bad("اكتب اسم الصيدلية");
        if ((p.country === "sa" ? "sa" : "eg") !== norm.country) return bad("رقم الموبايل لازم يكون من بلد الصيدلية اللي اخترتها");
        pharmacy = await insert("pharmacies", { name: p.pharmacyName, country: p.country === "sa" ? "sa" : "eg", invite_code: inviteCode(), trial_started_at: new Date().toISOString(), subscription_active: false });
      }
      const user = await insert("users", { pharmacy_id: pharmacy.id, name: p.name, mobile: norm.mobile, email, email_verified: false, password_hash: hashPassword(p.password), role: p.role === "doctor" ? "doctor" : "manager", disabled: false, profit_percent: 0, salary: 0, shift_hours: 0, work_days: 0 });
      await sendEmailCode(user, true);
      return needsVerify(user);
    }
    const norm = normalizeMobile(p.mobile);
    if (!norm) return bad("رقم الموبايل مش صحيح");
    const user = (await select("users", { mobile: norm.mobile }))[0];
    if (!user || !verifyPassword(String(p.password || ""), user.password_hash)) return bad("رقم الموبايل أو كلمة المرور غلط", 401);
    if (user.disabled) return bad("الحساب ده موقوف — كلّم المدير", 403);
    if (user.email && !user.email_verified) {
      try { await sendEmailCode(user); } catch (e: any) {
        if (!(e instanceof EmailError) || !String(e.message).includes("استنى")) throw e;
      }
      return needsVerify(user);
    }
    const pharmacy = (await select("pharmacies", { id: user.pharmacy_id }))[0];
    const isNew = await recordCheckIn(user, pharmacy);
    return NextResponse.json({ token: await createSession(user.id), isNewCheckIn: isNew });
  } catch (e: any) { return bad(e.message || "حصل خطأ", e instanceof EmailError ? e.status : 500); }
}
