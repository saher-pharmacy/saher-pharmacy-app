import crypto from "crypto";
import { select, insert, update, remove } from "./db";

// تأكيد الإيميل برمز 6 أرقام.
// الإرسال الأساسي عبر Gmail SMTP (nodemailer): GMAIL_USER, GMAIL_APP_PASSWORD
// (كلمة مرور تطبيق من حساب Google، ليست كلمة مرور الحساب نفسها).
// بديل إن غاب Gmail وتوفرت متغيرات Brevo: BREVO_API_KEY, BREVO_SENDER_EMAIL,
// BREVO_SENDER_NAME (اختياري). اسم المرسل الافتراضي «ساهر صيدليتي».
// للتطوير المحلي فقط: EMAIL_OTP_DEV_LOG=1 يطبع الرمز في سجل الخادم بدل الإرسال،
// ولا يعمل أبدًا عندما NODE_ENV=production.

export const devLogEnabled = () =>
  process.env.EMAIL_OTP_DEV_LOG === "1" && process.env.NODE_ENV !== "production";

const gmailConfigured = () =>
  Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
const brevoConfigured = () =>
  Boolean(process.env.BREVO_API_KEY && process.env.BREVO_SENDER_EMAIL);

export const emailConfigured = () =>
  devLogEnabled() || gmailConfigured() || brevoConfigured();

export const validEmail = (raw: any) => {
  const s = String(raw || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 254 ? s : null;
};

export const maskEmail = (email: string) => {
  const [name, domain] = String(email).split("@");
  if (!domain) return email;
  return (name.length <= 2 ? name[0] + "*" : name.slice(0, 2) + "***") + "@" + domain;
};

// غرض الرمز: تأكيد الإيميل عند التسجيل، أو إعادة تعيين كلمة المرور.
// الجدول email_codes ما فيهوش عمود غرض، فبنميّز في قيمة code_hash نفسها:
// رموز إعادة التعيين بتتخزن ببادئة "reset:" وبـhash مختلف، فمستحيل رمز
// تأكيد يشتغل لإعادة التعيين أو العكس، من غير أي تغيير في مخطط القاعدة.
export type CodePurpose = "verify" | "reset";
const codeHash = (userId: string, code: string, purpose: CodePurpose = "verify") =>
  purpose === "reset"
    ? "reset:" + crypto.createHash("sha256").update(userId + ":reset:" + code).digest("hex")
    : crypto.createHash("sha256").update(userId + ":" + code).digest("hex");
const isPurposeRow = (row: any, purpose: CodePurpose) =>
  purpose === "reset"
    ? String(row.code_hash).startsWith("reset:")
    : !String(row.code_hash).startsWith("reset:");
const purposeRows = async (userId: string, purpose: CodePurpose) =>
  (await select("email_codes", { user_id: userId }))
    .filter((r: any) => isPurposeRow(r, purpose))
    .sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)));

export class EmailError extends Error { status: number; constructor(m: string, status = 503) { super(m); this.status = status; } }

export const escapeHtml = (s: string) => String(s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const subjectFor = (purpose: CodePurpose) =>
  purpose === "reset"
    ? "رمز إعادة تعيين كلمة المرور في ساهر صيدليتي"
    : "رمز تأكيد حسابك في ساهر صيدليتي";
const htmlBody = (name: string, code: string, purpose: CodePurpose) =>
  `<div dir="rtl" style="font-family:sans-serif;text-align:right">
        <h2>ساهر صيدليتي</h2>
        <p>أهلًا ${escapeHtml(name)}، ${purpose === "reset" ? "رمز إعادة تعيين كلمة المرور هو" : "رمز تأكيد حسابك هو"}:</p>
        <p style="font-size:32px;font-weight:bold;letter-spacing:6px" dir="ltr">${code}</p>
        <p>الرمز صالح لمدة 10 دقائق. لو ما طلبتش الرمز ده تجاهل الرسالة.</p></div>`;
const textBody = (code: string, purpose: CodePurpose) =>
  `${purpose === "reset" ? "رمز إعادة تعيين كلمة المرور" : "رمز تأكيد حسابك"} في ساهر صيدليتي: ${code} — صالح لمدة 10 دقائق.`;
const sendFailed = () =>
  new EmailError("مش قادرين نبعت الرمز دلوقتي — جرّب إعادة الإرسال بعد شوية");

export type OutgoingEmail = { to: string; name?: string; subject: string; text: string; html?: string };

async function sendViaGmail(mail: OutgoingEmail) {
  const nodemailer = (await import("nodemailer")).default;
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
  });
  try {
    await transporter.sendMail({
      from: `"ساهر صيدليتي" <${process.env.GMAIL_USER}>`,
      to: mail.to, subject: mail.subject, text: mail.text,
      html: mail.html || `<div dir="rtl" style="font-family:sans-serif;text-align:right;white-space:pre-wrap">${escapeHtml(mail.text)}</div>`,
    });
  } catch { throw sendFailed(); }
}

async function sendViaBrevo(mail: OutgoingEmail) {
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-key": process.env.BREVO_API_KEY! },
    body: JSON.stringify({
      sender: { email: process.env.BREVO_SENDER_EMAIL, name: process.env.BREVO_SENDER_NAME || "ساهر صيدليتي" },
      to: [{ email: mail.to, name: mail.name || "" }],
      subject: mail.subject,
      htmlContent: mail.html || `<div dir="rtl" style="font-family:sans-serif;text-align:right;white-space:pre-wrap">${escapeHtml(mail.text)}</div>`,
      textContent: mail.text,
    }),
  });
  if (!r.ok) throw sendFailed();
}

// إرسال عام (رموز التأكيد، تقرير الفريق اليومي، …) بنفس قنوات Gmail/Brevo.
// في وضع التطوير المحلي بيطبع ملخص بس من غير إرسال حقيقي.
export async function sendEmail(mail: OutgoingEmail) {
  if (!emailConfigured())
    throw new EmailError("خدمة إرسال البريد غير مهيأة — كلّم إدارة التطبيق");
  if (devLogEnabled()) { console.log(`[EMAIL_DEV] to=${mail.to} subject=${mail.subject} chars=${mail.text.length}`); return; }
  if (gmailConfigured()) await sendViaGmail(mail);
  else await sendViaBrevo(mail);
}

// ينشئ رمزًا جديدًا لغرض معيّن (يلغي القديم لنفس الغرض بس) ويرسله.
// يحترم مهلة 60 ثانية بين الإرسالات لنفس الغرض إلا إذا force (أول إرسال بعد التسجيل).
export async function sendEmailCode(user: any, force = false, purpose: CodePurpose = "verify") {
  if (!emailConfigured())
    throw new EmailError("خدمة إرسال البريد غير مهيأة — كلّم إدارة التطبيق");
  const existing = await purposeRows(user.id, purpose);
  if (!force && existing[0] && Date.now() - new Date(existing[0].created_at).getTime() < 60_000)
    throw new EmailError("استنى دقيقة قبل ما تطلب رمز جديد");
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  for (const r of existing) await remove("email_codes", r.id);
  await insert("email_codes", {
    user_id: user.id, code_hash: codeHash(user.id, code, purpose),
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(), attempts: 0,
  });
  if (devLogEnabled()) { console.log(`[EMAIL_OTP_DEV] ${purpose} code for ${user.email}: ${code}`); return; }
  await sendEmail({
    to: user.email, name: user.name,
    subject: subjectFor(purpose), text: textBody(code, purpose), html: htmlBody(user.name, code, purpose),
  });
}

// يتحقق من رمز لغرض معيّن. يرجع true عند النجاح، ويرمي EmailError برسالة عربية عند الفشل.
export async function verifyEmailCode(user: any, rawCode: any, purpose: CodePurpose = "verify") {
  const code = String(rawCode || "").replace(/\D/g, "");
  if (code.length !== 6) throw new EmailError("اكتب الرمز المكوّن من 6 أرقام", 400);
  const rows = await purposeRows(user.id, purpose);
  const row = rows[0];
  if (!row) throw new EmailError("مفيش رمز نشط — اطلب رمز جديد", 400);
  if (new Date(row.expires_at) < new Date()) throw new EmailError("الرمز انتهت صلاحيته — اطلب رمز جديد", 400);
  if (Number(row.attempts || 0) >= 5) throw new EmailError("محاولات كتير غلط — اطلب رمز جديد", 400);
  const expected = Buffer.from(codeHash(user.id, code, purpose), "utf8");
  const stored = Buffer.from(String(row.code_hash), "utf8");
  const ok = expected.length === stored.length && crypto.timingSafeEqual(expected, stored);
  if (!ok) {
    await update("email_codes", row.id, { attempts: Number(row.attempts || 0) + 1 });
    throw new EmailError("الرمز غلط — اتأكد منه وحاول تاني", 400);
  }
  for (const r of rows) await remove("email_codes", r.id);
  return true;
}
