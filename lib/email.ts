import crypto from "crypto";
import { select, insert, update, removeWhere } from "./db";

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

const codeHash = (userId: string, code: string) =>
  crypto.createHash("sha256").update(userId + ":" + code).digest("hex");

export class EmailError extends Error { status: number; constructor(m: string, status = 503) { super(m); this.status = status; } }

const escapeHtml = (s: string) => String(s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const subject = "رمز تأكيد حسابك في ساهر صيدليتي";
const htmlBody = (name: string, code: string) =>
  `<div dir="rtl" style="font-family:sans-serif;text-align:right">
        <h2>ساهر صيدليتي</h2>
        <p>أهلًا ${escapeHtml(name)}، رمز تأكيد حسابك هو:</p>
        <p style="font-size:32px;font-weight:bold;letter-spacing:6px" dir="ltr">${code}</p>
        <p>الرمز صالح لمدة 10 دقائق. لو ما طلبتش الرمز ده تجاهل الرسالة.</p></div>`;
const textBody = (code: string) =>
  `رمز تأكيد حسابك في ساهر صيدليتي: ${code} — صالح لمدة 10 دقائق.`;
const sendFailed = () =>
  new EmailError("مش قادرين نبعت رمز التأكيد دلوقتي — جرّب إعادة الإرسال بعد شوية");

async function sendViaGmail(to: string, name: string, code: string) {
  const nodemailer = (await import("nodemailer")).default;
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
  });
  try {
    await transporter.sendMail({
      from: `"ساهر صيدليتي" <${process.env.GMAIL_USER}>`,
      to, subject, html: htmlBody(name, code), text: textBody(code),
    });
  } catch { throw sendFailed(); }
}

async function sendViaBrevo(to: string, name: string, code: string) {
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-key": process.env.BREVO_API_KEY! },
    body: JSON.stringify({
      sender: { email: process.env.BREVO_SENDER_EMAIL, name: process.env.BREVO_SENDER_NAME || "ساهر صيدليتي" },
      to: [{ email: to, name }],
      subject,
      htmlContent: htmlBody(name, code),
      textContent: textBody(code),
    }),
  });
  if (!r.ok) throw sendFailed();
}

// ينشئ رمزًا جديدًا (يلغي القديم) ويرسله. يحترم مهلة 60 ثانية بين الإرسالات
// إلا إذا force (أول إرسال بعد التسجيل).
export async function sendEmailCode(user: any, force = false) {
  if (!emailConfigured())
    throw new EmailError("خدمة إرسال البريد غير مهيأة — كلّم إدارة التطبيق");
  const existing = (await select("email_codes", { user_id: user.id }))
    .sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)));
  if (!force && existing[0] && Date.now() - new Date(existing[0].created_at).getTime() < 60_000)
    throw new EmailError("استنى دقيقة قبل ما تطلب رمز جديد");
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  await removeWhere("email_codes", { user_id: user.id });
  await insert("email_codes", {
    user_id: user.id, code_hash: codeHash(user.id, code),
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(), attempts: 0,
  });
  if (devLogEnabled()) { console.log(`[EMAIL_OTP_DEV] code for ${user.email}: ${code}`); return; }
  if (gmailConfigured()) await sendViaGmail(user.email, user.name, code);
  else await sendViaBrevo(user.email, user.name, code);
}

// يتحقق من الرمز. يرجع true عند النجاح، ويرمي EmailError برسالة عربية عند الفشل.
export async function verifyEmailCode(user: any, rawCode: any) {
  const code = String(rawCode || "").replace(/\D/g, "");
  if (code.length !== 6) throw new EmailError("اكتب الرمز المكوّن من 6 أرقام", 400);
  const rows = (await select("email_codes", { user_id: user.id }))
    .sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)));
  const row = rows[0];
  if (!row) throw new EmailError("مفيش رمز نشط — اطلب رمز جديد", 400);
  if (new Date(row.expires_at) < new Date()) throw new EmailError("الرمز انتهت صلاحيته — اطلب رمز جديد", 400);
  if (Number(row.attempts || 0) >= 5) throw new EmailError("محاولات كتير غلط — اطلب رمز جديد", 400);
  const ok = crypto.timingSafeEqual(
    Buffer.from(codeHash(user.id, code), "hex"), Buffer.from(String(row.code_hash), "hex"));
  if (!ok) {
    await update("email_codes", row.id, { attempts: Number(row.attempts || 0) + 1 });
    throw new EmailError("الرمز غلط — اتأكد منه وحاول تاني", 400);
  }
  await removeWhere("email_codes", { user_id: user.id });
  return true;
}
