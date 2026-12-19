"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shiftReportText, teamReportText, closeMsForDay, pharmacyHours } from "@/lib/report";

type Any = Record<string, any>;
const CUR: Any = { eg: "جنيه", sa: "ريال" };
const fmt = (n: any) => Number(n || 0).toLocaleString("ar-EG", { maximumFractionDigits: 2 });
const todayLocal = () => new Date().toLocaleDateString("en-CA");

function Logo() {
  return (<div className="logo" aria-label="لوجو ساهر صيدليتي">
    <svg width="44" height="44" viewBox="0 0 48 48" fill="none"><path d="M4 24C10 13 17 8 24 8s14 5 20 16c-6 11-13 16-20 16S10 35 4 24Z" fill="#fff"/><circle cx="24" cy="24" r="9" fill="#0e7a5f"/><path d="M22 18h4v4h4v4h-4v4h-4v-4h-4v-4h4z" fill="#fff"/></svg>
  </div>);
}
const OWNER_PHONE = "+966575567087";
const WHATSAPP_URL = "https://wa.me/966575567087?text=" + encodeURIComponent("أهلًا، عاوز أستفسر عن تطبيق ساهر صيدليتي");
const WHATSAPP_URL_EG = "https://wa.me/201016356801?text=" + encodeURIComponent("أهلًا، عاوز أستفسر عن تطبيق ساهر صيدليتي");
function WhatsAppIcon({ size = 22 }: { size?: number }) {
  return (<svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
    <path fill="#25D366" d="M16 2.7C8.7 2.7 2.8 8.6 2.8 15.9c0 2.3.6 4.6 1.8 6.6L2.7 29.3l7-1.8c1.9 1 4 1.6 6.3 1.6 7.3 0 13.2-5.9 13.2-13.2S23.3 2.7 16 2.7Z" />
    <path fill="#fff" d="M16 5.1c6 0 10.8 4.8 10.8 10.8S22 26.7 16 26.7c-2 0-3.9-.5-5.5-1.5l-.4-.2-4.1 1.1 1.1-4-.3-.4c-1.1-1.7-1.6-3.7-1.6-5.8C5.2 9.9 10 5.1 16 5.1Zm-4.7 5.4c-.3 0-.6.1-.9.4-.3.3-1.1 1.1-1.1 2.7s1.2 3.1 1.3 3.3c.2.2 2.3 3.7 5.7 5 2.8 1.1 3.4.9 4 .7.6-.1 2-.8 2.2-1.6.3-.8.3-1.5.2-1.6-.1-.1-.3-.2-.6-.4l-2.1-1c-.3-.1-.5-.2-.7.1l-1 1.2c-.2.2-.3.2-.6.1-1.4-.7-2.6-1.8-3.4-3.1-.1-.3 0-.4.1-.6l.5-.6c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-1-2.3c-.2-.6-.5-.5-.7-.5h-.5Z" />
  </svg>);
}
function ContactFooter() {
  const [open, setOpen] = useState(false);
  return (<footer style={{ textAlign: "center", margin: "26px 0 10px", paddingTop: 16, borderTop: "1px solid rgba(14,122,95,.18)" }}>
    <div className="muted" style={{ marginBottom: 10 }}>عندك استفسار عن التطبيق؟ كلّمنا</div>
    <button className="btn" onClick={() => setOpen(!open)}
      style={{ display: "inline-flex", alignItems: "center", gap: 9, background: "#128C4B" }}
      aria-label="تواصل معانا">
      💬 تواصل معانا
    </button>
    {open && <div className="row" style={{ justifyContent: "center", marginTop: 10 }}>
      <a className="btn" href={WHATSAPP_URL} target="_blank" rel="noreferrer" style={{ textDecoration: "none", background: "#128C4B" }}>واتساب السعودية</a>
      <a className="btn" href={WHATSAPP_URL_EG} target="_blank" rel="noreferrer" style={{ textDecoration: "none", background: "#128C4B" }}>واتساب مصر</a>
      <a className="btn ghost" href={"tel:" + OWNER_PHONE} style={{ textDecoration: "none" }}>📞 اتصال</a>
    </div>}
  </footer>);
}
const hms = (secs: number) => [Math.floor(secs / 3600), Math.floor(secs % 3600 / 60), secs % 60]
  .map((n) => String(n).padStart(2, "0")).join(":");
function Counter({ from, to, shiftHours, closeAt }: { from: string; to?: string | null; shiftHours?: number; closeAt?: number }) {
  const [, setTick] = useState(0);
  const endMs = Math.min(to ? new Date(to).getTime() : Date.now(), closeAt || Infinity);
  const stopped = !!to || endMs < Date.now() || (closeAt ? Date.now() >= closeAt : false);
  useEffect(() => { if (stopped) return; const i = setInterval(() => setTick((t) => t + 1), 1000); return () => clearInterval(i); }, [stopped]);
  // المؤقت يقف تلقائيًا عند قفل الصيدلية (افتراضي 12 بالليل) حتى لو مافيش انصراف،
  // والأوفر تايم ما يعدّش بعد القفل.
  const secs = Math.max(0, Math.floor((endMs - new Date(from).getTime()) / 1000));
  const closed = !!closeAt && !to && Date.now() >= closeAt;
  // أول ما ساعات الشيفت تخلص، العداد الأساسي يقف عند نهاية الشيفت ويبدأ أوفر تايم من الصفر
  const shiftSecs = Number(shiftHours) > 0 ? Math.round(Number(shiftHours) * 3600) : 0;
  const overtime = shiftSecs && secs > shiftSecs ? secs - shiftSecs : 0;
  return (<>
    <span className={"counter" + (stopped ? " done" : "")}>⏱ {hms(overtime ? shiftSecs : secs)}</span>
    {overtime > 0 && <span className="counter overtime">أوفر تايم {hms(overtime)}</span>}
    {closed && <span className="badge warn">قفلت الصيدلية</span>}
  </>);
}
function downloadCSV(name: string, rows: any[][]) {
  // منع حقن صيغ Excel: أي خلية تبدأ بـ = + - @ يتحط قبلها '
  const cell = (c: any) => { const s = String(c ?? ""); return `"${(/^[=+\-@]/.test(s.trimStart()) ? "'" + s : s).replace(/"/g, '""')}"`; };
  const csv = "﻿" + rows.map((r) => r.map(cell).join(",")).join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = name; a.click();
}

// النسخة الاحتياطية بتتحفظ جوه البرنامج نفسه (جدول backups) مش بتنزل على الجهاز؛
// التنزيل ده اختياري بس لو المدير طلب ينزّل آخر نسخة محفوظة.
function downloadBackupData(data: Any, createdAt?: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
  a.download = "نسخة-احتياطية-ساهر-" + String(createdAt || new Date().toISOString()).slice(0, 10) + ".json"; a.click();
  URL.revokeObjectURL(a.href);
}
const backupDate = (iso: string) => new Date(iso).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });

export default function Page() {
  const [token, setToken] = useState<string | null>(null);
  const [st, setSt] = useState<Any | null>(null);
  const [tab, setTab] = useState("products");
  const [toast, setToast] = useState("");
  const [more, setMore] = useState(false);
  const [dark, setDark] = useState(false);
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 4200); };

  useEffect(() => { setToken(localStorage.getItem("saher_token")); const d = localStorage.getItem("saher_dark") === "1"; setDark(d); document.body.classList.toggle("dark", d); }, []);
  const load = useCallback(async (t = token) => {
    if (!t) return;
    try {
      const r = await fetch("/api/state?t=" + Date.now(), { headers: { Authorization: "Bearer " + t }, cache: "no-store" });
      if (r.ok) setSt(await r.json());
      // التوكن يتمسح بس لو الجلسة انتهت فعلًا (401)؛ خطأ شبكة/500 مؤقت ما يطردش المستخدم
      else if (r.status === 401) { localStorage.removeItem("saher_token"); setToken(null); }
    } catch { /* خطأ شبكة مؤقت — المحاولة الجاية بعد 5 ثواني */ }
  }, [token]);
  useEffect(() => { load(); }, [load]);
  const act = async (type: string, payload: Any = {}) => {
    const r = await fetch("/api/action", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ type, payload }) });
    const j = await r.json();
    if (!r.ok) { say(j.error || "حصل خطأ"); return null; }
    await load(); setTimeout(() => load(), 1200); return j;
  };
  const autoBackupDone = useRef(false);
  // نسخة احتياطية تلقائية كل 12 ساعة للمدير بس، مرة واحدة في الجلسة،
  // وبتتحفظ جوه البرنامج (مش بتنزل على الجهاز) حسب آخر نسخة محفوظة فعلًا
  useEffect(() => {
    if (!st || st.me.role !== "manager" || autoBackupDone.current) return;
    autoBackupDone.current = true;
    const last = st.lastBackupAt ? new Date(st.lastBackupAt).getTime() : 0;
    if (Date.now() - last >= 12 * 36e5)
      act("saveBackup").then((j) => { if (j) say("اتحفظت نسخة احتياطية جوه البرنامج ✅"); });
  }, [st]);
  useEffect(() => { if (!token) return; const iv = setInterval(() => load(), 5000); const onVis = () => { if (!document.hidden) load(); }; document.addEventListener("visibilitychange", onVis); return () => { clearInterval(iv); document.removeEventListener("visibilitychange", onVis); }; }, [token, load]);

  const logout = async () => {
    await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ mode: "logout" }) });
    localStorage.removeItem("saher_token"); setToken(null); setSt(null); say("اتسجلت بصمة انصرافك، مع السلامة 👋");
  };

  if (!token) return <Auth onDone={(t: string, msg?: string) => { localStorage.setItem("saher_token", t); setToken(t); if (msg) say(msg); }} toast={toast} />;
  if (!st) return <div className="wrap"><p>بيحمّل ساهر صيدليتي…</p>{toast && <div className="toast">{toast}</div>}</div>;

  const manager = st.me.role === "manager";
  const cur = CUR[st.pharmacy.country];
  const alerts = buildAlerts(st);
  const unread = alerts.filter((a) => !st.readAlerts.includes(a.key)).length;
  const goTab = (k: string) => { setTab(k); setMore(false); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const bottomTabs = [
    ["products", "📦", "الأصناف"],
    ["alerts", "🔔", "التنبيهات"],
    ["reorder", "📋", "إعادة الطلب"],
    ["attendance", "🕐", "الحضور"],
    manager ? ["team", "👥", "الفريق"] : ["profits", "💰", "الربح"],
  ];
  const moreTabs = [
    ["debts", "🧾", "الديون"],
    ["movements", "🔄", "الحركات"],
    ...(manager ? [["profits", "💰", "الربح"]] : []),
    ["payroll", "🧾", "الرواتب"],
    ["settings", "⚙️", "الإعدادات"],
  ];
  const moreActive = more || moreTabs.some(([k]) => k === tab);

  return (<div className="wrap app-wrap">
    <header className="row">
      <Logo />
      <div className="grow">
        <h1 style={{ margin: 0, fontSize: 26 }}>ساهر صيدليتي</h1>
        <div className="muted">ساهر على نواقصك وصلاحيتك</div>
        <div className="muted">{st.me.name} · <span className="badge">{st.me.job_title || (manager ? "مدير" : "دكتور")}</span> · {st.pharmacy.name} · {st.me.mobile}</div>
      </div>
    </header>

    {tab === "products" && <Products st={st} act={act} say={say} cur={cur} manager={manager} />}
    {tab === "alerts" && <Alerts st={st} alerts={alerts} act={act} say={say} />}
    {tab === "reorder" && <Reorder st={st} say={say} />}
    {tab === "debts" && <Debts st={st} act={act} say={say} cur={cur} manager={manager} />}
    {tab === "movements" && <Movements st={st} />}
    {tab === "attendance" && <Attendance st={st} manager={manager} cur={cur} say={say} />}
    {tab === "profits" && <Profits st={st} cur={cur} manager={manager} />}
    {tab === "payroll" && <Payroll st={st} cur={cur} manager={manager} />}
    {tab === "team" && manager && <Team st={st} act={act} say={say} cur={cur} />}
    {tab === "settings" && <Settings st={st} act={act} say={say} manager={manager} />}
    <ContactFooter />

    {more && <div className="more-overlay" onClick={() => setMore(false)}>
      <div className="more-sheet" role="menu" aria-label="المزيد" onClick={(e) => e.stopPropagation()}>
        <div className="more-title">المزيد</div>
        {moreTabs.map(([k, icon, label]) =>
          <button key={k} role="menuitem" className={"more-item" + (tab === k ? " on" : "")} onClick={() => goTab(k)}>
            <span className="more-icon">{icon}</span>{label}
          </button>)}
        <button role="menuitem" className="more-item" onClick={() => { const d = !dark; setDark(d); localStorage.setItem("saher_dark", d ? "1" : "0"); document.body.classList.toggle("dark", d); }}>
          <span className="more-icon">{dark ? "☀️" : "🌙"}</span>{dark ? "الوضع النهاري" : "الوضع الليلي"}
        </button>
        {manager && <TeamReportMenuItem st={st} cur={cur} say={say} />}
        {manager && <>
          <button role="menuitem" className="more-item" onClick={async () => {
            const j = await act("saveBackup");
            if (j) { say("اتحفظت نسخة احتياطية جوه البرنامج ✅"); setMore(false); }
          }}>
            <span className="more-icon">💾</span>حفظ نسخة احتياطية
          </button>
          <div className="muted" style={{ padding: "0 14px 6px", fontSize: 13 }}>
            {st.lastBackupAt ? "آخر نسخة محفوظة: " + backupDate(st.lastBackupAt) : "مافيش نسخة محفوظة لسه — بتتحفظ لوحدها كل 12 ساعة"}
          </div>
          {st.lastBackupAt && <button role="menuitem" className="more-item" style={{ fontSize: 14 }} onClick={async () => {
            const j = await act("getBackup");
            if (j) { downloadBackupData(j.data, j.backup?.created_at); setMore(false); }
          }}>
            <span className="more-icon">⬇️</span>تنزيل آخر نسخة
          </button>}
        </>}
        <button role="menuitem" className="more-item danger" onClick={logout}>
          <span className="more-icon">🚪</span>تسجيل خروج (بصمة انصراف)
        </button>
      </div>
    </div>}

    <nav className="bottom-nav" aria-label="التنقل الرئيسي">
      {bottomTabs.map(([k, icon, label]) =>
        <button key={k} className={"bottom-tab" + (tab === k && !more ? " on" : "")} aria-current={tab === k ? "page" : undefined} onClick={() => goTab(k)}>
          <span className="bottom-icon">{icon}{k === "alerts" && unread > 0 && <span className="nav-badge">{unread > 99 ? "99+" : unread}</span>}</span>
          <span className="bottom-label">{label}</span>
        </button>)}
      <button className={"bottom-tab" + (moreActive ? " on" : "")} aria-haspopup="menu" aria-expanded={more} onClick={() => setMore(!more)}>
        <span className="bottom-icon">☰</span>
        <span className="bottom-label">المزيد</span>
      </button>
    </nav>
    {toast && <div className="toast">{toast}</div>}
  </div>);
}

function buildAlerts(st: Any) {
  const out: Any[] = []; const now = Date.now();
  for (const p of st.products) {
    const days = p.expiry ? Math.ceil((new Date(p.expiry).getTime() - now) / 864e5) : null;
    if (days !== null && days < 0) out.push({ key: p.id + ":expired", sev: 0, text: `منتهي الصلاحية: ${p.name} (من ${-days} يوم)` });
    else if (days !== null && days <= 30) out.push({ key: p.id + ":exp30", sev: 1, text: `قرب ينتهي: ${p.name} — باقي ${days} يوم على الصلاحية` });
    else if (days !== null && days <= 90) out.push({ key: p.id + ":exp90", sev: 3, text: `صلاحية قربت: ${p.name} — باقي ${days} يوم` });
    if (Number(p.qty) <= 0) out.push({ key: p.id + ":out", sev: 1, text: `نفد من المخزون: ${p.name}` });
    else if (Number(p.qty) <= Number(p.min_stock)) out.push({ key: p.id + ":low", sev: 2, text: `قرب يخلص: ${p.name} — باقي ${fmt(p.qty)} بس` });
  }
  return out.sort((a, b) => a.sev - b.sev);
}

function Auth({ onDone, toast }: Any) {
  const [mode, setMode] = useState("login");
  const [role, setRole] = useState("manager");
  const [country, setCountry] = useState("eg");
  const [f, setF] = useState<Any>({});
  const [err, setErr] = useState("");
  const [verify, setVerify] = useState<Any | null>(null);
  const [code, setCode] = useState("");
  const [cool, setCool] = useState(0);
  const [forgot, setForgot] = useState<string | null>(null); // "request" | "reset"
  const [msg, setMsg] = useState("");
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  useEffect(() => { if (!cool) return; const i = setInterval(() => setCool((c) => Math.max(0, c - 1)), 1000); return () => clearInterval(i); }, [cool > 0]);
  const call = async (body: Any) => {
    const r = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: r.ok, j: await r.json() };
  };
  const requestReset = async () => {
    setErr(""); setMsg("");
    const { ok, j } = await call({ mode: "forgot", mobile: f.mobile });
    if (!ok) return setErr(j.error);
    setMsg(j.message || "لو الرقم مسجل هيوصلك كود على الإيميل");
    setCode(""); setCool(60); setForgot("reset");
  };
  const submitReset = async () => {
    setErr("");
    if (String(f.newPassword || "").length < 8) return setErr("كلمة المرور الجديدة 8 حروف على الأقل");
    if (f.newPassword !== f.confirmPassword) return setErr("كلمة المرور وتأكيدها مش زي بعض");
    const { ok, j } = await call({ mode: "reset", mobile: f.mobile, code, password: f.newPassword, confirm: f.confirmPassword });
    if (!ok) return setErr(j.error);
    setForgot(null); setMode("login"); setCode("");
    setF({ ...f, password: "", newPassword: "", confirmPassword: "" });
    setMsg(j.message || "اتغيرت كلمة المرور ✅ سجّل دخول بالجديدة");
  };
  const submit = async () => {
    setErr(""); setMsg("");
    const { ok, j } = await call({ mode, role, country, ...f });
    if (!ok) return setErr(j.error);
    if (j.needsVerification) { setVerify(j); setCode(""); setCool(60); return; }
    onDone(j.token, j.isNewCheckIn ? "أهلًا بيك — اتسجلت بصمة حضورك النهاردة ✅" : "أهلًا بعودتك 👋");
  };
  const confirm = async () => {
    setErr("");
    const { ok, j } = await call({ mode: "verify", mobile: f.mobile, password: f.password, code });
    if (!ok) return setErr(j.error);
    onDone(j.token, "اتأكد إيميلك ✅ أهلًا بيك — اتسجلت بصمة حضورك النهاردة");
  };
  const resend = async () => {
    if (cool) return;
    setErr("");
    const { ok, j } = await call({ mode: "resend", mobile: f.mobile, password: f.password });
    if (!ok) return setErr(j.error);
    setVerify(j); setCool(60);
  };
  return (<div className="wrap" style={{ maxWidth: 460 }}>
    <div style={{ textAlign: "center", margin: "26px 0" }}><div style={{ display: "grid", placeItems: "center" }}><Logo /></div>
      <h1 style={{ margin: "10px 0 2px" }}>ساهر صيدليتي</h1><div className="muted">ساهر على نواقصك وصلاحيتك</div>
</div>
    <div className="card">
      {forgot ? <>
        <h2 style={{ marginTop: 0 }}>🔑 نسيت كلمة المرور</h2>
        {forgot === "request" ? <>
          <p style={{ margin: "0 0 4px" }}>اكتب رقم موبايلك وهنبعتلك كود من 6 أرقام على إيميلك المسجل.</p>
          <label>رقم الموبايل</label>
          <input className="inp" inputMode="tel" placeholder="01xxxxxxxxx أو 05xxxxxxxx" value={f.mobile || ""} onChange={set("mobile")} />
          {err && <p style={{ color: "#a33b2e" }}>{err}</p>}
          <button className="btn" style={{ width: "100%", marginTop: 16 }} onClick={requestReset}>ابعت الكود على الإيميل</button>
        </> : <>
          {msg && <p style={{ color: "#0e7a5f", margin: "0 0 4px" }}>{msg}</p>}
          <label>الكود اللي وصلك على الإيميل</label>
          <input className="inp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="------"
            style={{ textAlign: "center", fontSize: 26, letterSpacing: 8 }} dir="ltr"
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          <label>كلمة المرور الجديدة (8 حروف على الأقل)</label>
          <input className="inp" type="password" value={f.newPassword || ""} onChange={set("newPassword")} />
          <label>تأكيد كلمة المرور الجديدة</label>
          <input className="inp" type="password" value={f.confirmPassword || ""} onChange={set("confirmPassword")} />
          {err && <p style={{ color: "#a33b2e" }}>{err}</p>}
          <button className="btn" style={{ width: "100%", marginTop: 16 }} onClick={submitReset}>غيّر كلمة المرور</button>
          <button className="btn ghost" style={{ width: "100%", marginTop: 10 }} disabled={cool > 0} onClick={requestReset}>
            {cool ? `إعادة إرسال الكود بعد ${cool} ثانية` : "إعادة إرسال الكود"}</button>
        </>}
        <button className="btn ghost" style={{ width: "100%", marginTop: 10 }} onClick={() => { setForgot(null); setErr(""); setMsg(""); }}>رجوع لتسجيل الدخول</button>
      </> : verify ? <>
        <h2 style={{ marginTop: 0 }}>📧 تأكيد الإيميل</h2>
        <p>بعتنا رمز تأكيد من 6 أرقام على إيميلك <b dir="ltr">{verify.email}</b>. اكتبه هنا عشان تفعّل حسابك، الرمز صالح 10 دقائق.</p>
        <label>رمز التأكيد</label>
        <input className="inp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="------"
          style={{ textAlign: "center", fontSize: 26, letterSpacing: 8 }} dir="ltr"
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
        {err && <p style={{ color: "#a33b2e" }}>{err}</p>}
        <button className="btn" style={{ width: "100%", marginTop: 16 }} onClick={confirm}>تأكيد ودخول</button>
        <button className="btn ghost" style={{ width: "100%", marginTop: 10 }} disabled={cool > 0} onClick={resend}>
          {cool ? `إعادة إرسال الرمز بعد ${cool} ثانية` : "إعادة إرسال الرمز"}</button>
        <button className="btn ghost" style={{ width: "100%", marginTop: 10 }} onClick={() => { setVerify(null); setErr(""); }}>رجوع لتسجيل الدخول</button>
      </> : <>
      <div className="row">
        <button className={"btn grow" + (mode === "login" ? "" : " ghost")} onClick={() => setMode("login")}>تسجيل دخول</button>
        <button className={"btn grow" + (mode === "register" ? "" : " ghost")} onClick={() => setMode("register")}>حساب جديد</button>
      </div>
      {mode === "register" && <>
        <label>بلد الصيدلية</label>
        <div className="row">
          <button className={"btn grow" + (country === "eg" ? "" : " ghost")} onClick={() => setCountry("eg")}>🇪🇬 مصر — جنيه</button>
          <button className={"btn grow" + (country === "sa" ? "" : " ghost")} onClick={() => setCountry("sa")}>🇸🇦 السعودية — ريال</button>
        </div>
        <label>أنا</label>
        <div className="row">
          <button className={"btn grow" + (role === "manager" ? "" : " ghost")} onClick={() => setRole("manager")}>مدير (أنشئ صيدليتي)</button>
          <button className={"btn grow" + (role === "doctor" ? "" : " ghost")} onClick={() => setRole("doctor")}>دكتور (معايا كود دعوة)</button>
        </div>
        <label>الاسم</label><input className="inp" value={f.name || ""} onChange={set("name")} />
        {role === "manager" && <><label>اسم الصيدلية</label><input className="inp" value={f.pharmacyName || ""} onChange={set("pharmacyName")} /></>}
        {role === "doctor" && <><label>كود دعوة المدير</label><input className="inp" value={f.inviteCode || ""} onChange={set("inviteCode")} /></>}
        <label>البريد الإلكتروني (هنبعت عليه رمز التأكيد)</label>
        <input className="inp" type="email" inputMode="email" dir="ltr" placeholder="name@example.com" value={f.email || ""} onChange={set("email")} />
      </>}
      <label>رقم الموبايل</label>
      <input className="inp" inputMode="tel" placeholder="01xxxxxxxxx أو 05xxxxxxxx" value={f.mobile || ""} onChange={set("mobile")} />
      <label>كلمة المرور</label>
      <input className="inp" type="password" value={f.password || ""} onChange={set("password")} />
      {msg && <p style={{ color: "#0e7a5f" }}>{msg}</p>}
      {err && <p style={{ color: "#a33b2e" }}>{err}</p>}
      <button className="btn" style={{ width: "100%", marginTop: 16 }} onClick={submit}>{mode === "login" ? "دخول (بصمة حضور)" : "إنشاء الحساب"}</button>
      {mode === "login" && <button className="btn ghost" style={{ width: "100%", marginTop: 10 }} onClick={() => { setForgot("request"); setErr(""); setMsg(""); }}>نسيت كلمة المرور؟</button>}
      <p className="muted" style={{ textAlign: "center" }}>أول دخول في اليوم = بصمة حضور · تسجيل الخروج = بصمة انصراف</p>
      </>}
    </div>
    <ContactFooter />
    {toast && <div className="toast">{toast}</div>}
  </div>);
}

function Products({ st, act, say, cur, manager }: Any) {
  const [q, setQ] = useState(""); const [filter, setFilter] = useState("all");
  const [form, setForm] = useState<Any | null>(null);
  const now = Date.now();
  const status = (p: Any) => {
    const days = p.expiry ? Math.ceil((new Date(p.expiry).getTime() - now) / 864e5) : null;
    if (days !== null && days < 0) return ["منتهي", "bad"];
    if (Number(p.qty) <= 0) return ["نافد", "bad"];
    if (days !== null && days <= 30) return ["قرب ينتهي", "warn"];
    if (Number(p.qty) <= Number(p.min_stock)) return ["قرب يخلص", "warn"];
    return ["متوفر", "ok"];
  };
  const list = st.products.filter((p: Any) => {
    const days = p.expiry ? Math.ceil((new Date(p.expiry).getTime() - now) / 864e5) : 9999;
    if (filter === "low" && Number(p.qty) > Number(p.min_stock)) return false;
    if (filter === "exp" && !(days >= 0 && days <= 30)) return false;
    if (filter === "expired" && days >= 0) return false;
    return (p.name + p.barcode + p.category).toLowerCase().includes(q.toLowerCase());
  });
  const scan = async () => {
    const BD = (window as any).BarcodeDetector;
    if (!BD) { say("المتصفح ده مش بيدعم مسح الكاميرا — اكتب الباركود يدوي في البحث"); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const wrap = document.createElement("div");
      wrap.style.cssText = "position:fixed;inset:0;background:rgba(6,25,19,.94);z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:20px";
      const video = document.createElement("video");
      video.style.cssText = "width:100%;max-width:480px;border-radius:20px;border:3px solid #1db584";
      video.setAttribute("playsinline", "true"); video.muted = true; video.srcObject = stream;
      const hint = document.createElement("div"); hint.textContent = "وجّه الكاميرا للباركود…";
      hint.style.cssText = "color:#fff;font-size:18px;font-weight:700";
      const close = document.createElement("button"); close.textContent = "إغلاق";
      close.style.cssText = "background:#fff;color:#0b4f3c;border:0;border-radius:999px;padding:12px 34px;font-size:16px;font-weight:700";
      const stop = () => { stream.getTracks().forEach((tr) => tr.stop()); wrap.remove(); };
      close.onclick = stop;
      wrap.append(hint, video, close); document.body.appendChild(wrap);
      await video.play();
      const det = new BD(); const t0 = Date.now();
      const loop = async () => {
        const codes = await det.detect(video).catch(() => []);
        if (codes[0]) { stop(); setQ(codes[0].rawValue); say("اتمسح الباركود: " + codes[0].rawValue); return; }
        if (Date.now() - t0 < 20000) requestAnimationFrame(loop); else { stop(); say("ما لقيناش باركود — جرّب تاني أو اكتبه يدوي"); }
      }; loop();
    } catch { say("محتاجين إذن الكاميرا للمسح"); }
  };
  const importCSV = (file: File) => file.text().then(async (txt) => {
    const [head, ...lines] = txt.trim().split(/\r?\n/);
    const cols = head.split(",").map((c) => c.replace(/"/g, "").trim());
    const rows = lines.map((l) => { const v = l.split(",").map((c) => c.replace(/"/g, "").trim()); const o: Any = {}; cols.forEach((c, i) => o[c] = v[i]); return { name: o["الاسم"] || o.name, barcode: o["الباركود"] || o.barcode, category: o["الفئة"] || "", qty: o["الكمية"] || 0, min_stock: o["الحد الأدنى"] || 0, expiry: o["الصلاحية"] || null, supplier: o["المورد"] || "", wholesale: o["سعر شراء الجملة"] || "", retail: o["سعر بيع الجمهور"] || "" }; });
    if (await act("importProducts", { rows })) say("اتستوردت الأصناف ✅");
  });
  return (<>
    <div className="grid">
      <div className="card"><div className="kpi">{st.products.length}</div><div className="muted">إجمالي الأصناف</div></div>
      <div className="card"><div className="kpi">{st.products.filter((p: Any) => Number(p.qty) <= Number(p.min_stock)).length}</div><div className="muted">نواقص تحتاج طلب</div></div>
      <div className="card"><div className="kpi">{st.products.filter((p: Any) => p.expiry && (new Date(p.expiry).getTime() - now) / 864e5 <= 30 && (new Date(p.expiry).getTime() - now) >= 0).length}</div><div className="muted">قرب الانتهاء (30 يوم)</div></div>
      {manager && <div className="card"><div className="kpi">{fmt(st.products.reduce((s: number, p: Any) => s + Number(p.qty) * Number(p.wholesale || 0), 0))} {cur}</div><div className="muted">قيمة المخزون بسعر الجملة</div></div>}
      {manager && <div className="card"><div className="kpi">{st.team.length}</div><div className="muted">عدد الفريق</div></div>}
      {manager && <div className="card"><div className="kpi">{fmt((st.dailySales || []).filter((d: Any) => d.day === new Date().toLocaleDateString("en-CA", { timeZone: st.pharmacy.country === "eg" ? "Africa/Cairo" : "Asia/Riyadh" })).reduce((s: number, d: Any) => s + Number(d.amount || 0), 0))} {cur}</div><div className="muted">مبيعات اليوم</div></div>}
    </div>
    <div className="card" style={{ padding: 10 }}>
      <div style={{ display: "flex", gap: 8 }}>
        <input className="inp" style={{ flex: 1, borderRadius: 14 }} placeholder="ابحث بالاسم أو رقم الباركود…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" style={{ borderRadius: 14 }} onClick={scan}>📷 مسح</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8, marginTop: 8 }}>
        {[["all", "الكل"], ["low", "النواقص"], ["exp", "قرب الانتهاء"], ["expired", "المنتهي"]].map(([k, l]) =>
          <button key={k} className={"tab" + (filter === k ? " on" : "")} style={{ borderRadius: 14, padding: "10px 4px" }} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: manager ? "2fr 1fr 1fr" : "1fr", gap: 8, marginTop: 8 }}>
        <button className="btn" style={{ borderRadius: 14 }} onClick={() => setForm({})}>➕ صنف جديد</button>
        {manager && <label className="btn ghost" style={{ margin: 0, borderRadius: 14, textAlign: "center" }}>استيراد<input type="file" accept=".csv" hidden onChange={(e) => e.target.files?.[0] && importCSV(e.target.files[0])} /></label>}
        {manager && <button className="btn ghost" style={{ borderRadius: 14 }} onClick={() => downloadCSV("الأصناف.csv", [["الاسم", "الباركود", "الفئة", "الكمية", "الحد الأدنى", "الصلاحية", "المورد", "سعر شراء الجملة", "سعر بيع الجمهور"], ...st.products.map((p: Any) => [p.name, p.barcode, p.category, p.qty, p.min_stock, p.expiry || "", p.supplier, p.wholesale ?? "", p.retail ?? ""])])}>تصدير</button>}
      </div>
      {!st.products.length && <button className="btn ghost" style={{ borderRadius: 14, width: "100%", marginTop: 8 }} onClick={async () => { await act("loadSamples"); say("اتحمّلت أصناف تجريبية"); }}>تحميل أصناف تجريبية</button>}
    </div>
    {list.map((p: Any) => { const [label, cls] = status(p); const profit = p.wholesale != null && p.retail != null ? Number(p.retail) - Number(p.wholesale) : null; return (
      <div className="card" key={p.id}>
        <div className="row"><b className="grow">{p.name}</b><span className={"badge " + cls}>{label}</span></div>
        <div className="muted">{p.category} · {p.supplier} · الصلاحية: {p.expiry || "—"}</div>
        {p.barcode && <div className="barcode-card"><div className="barcode" /><div className="barcode-num" dir="ltr">{p.barcode}</div></div>}
        <div className="row" style={{ marginTop: 8 }}>
          <span>الكمية: <b>{fmt(p.qty)}</b> (حد أدنى {fmt(p.min_stock)})</span>
          {manager && p.wholesale != null && <span className="muted">جملة {fmt(p.wholesale)} {cur}</span>}
          {p.retail != null && <span className="muted">جمهور {fmt(p.retail)} {cur}</span>}
          {manager && profit !== null && <span className="badge ok">الربح في العلبة {fmt(profit)} {cur} · هامش {p.retail ? fmt(profit / Number(p.retail) * 100) : 0}٪</span>}
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn ghost" onClick={async () => { const r = await act("adjustQty", { id: p.id, delta: -1, kind: "بيع" }); if (r) say(r.share ? `اتباعت علبة — نصيبك من الربح ${fmt(r.share)} ${cur} 🎉` : "اتباعت علبة ✅"); }}>− بيع</button>
          <button className="btn ghost" onClick={async () => { if (!confirm(`تسجيل مرتجع علبة من «${p.name}»؟`)) return; const r = await act("adjustQty", { id: p.id, delta: 1, kind: "مرتجع" }); if (r) say(r.share ? `اتسجل المرتجع — اتخصم من نصيبك ${fmt(Math.abs(r.share))} ${cur}` : "اتسجل المرتجع ✅"); }}>↩️ مرتجع</button>
          {manager && <button className="btn ghost" onClick={() => act("adjustQty", { id: p.id, delta: 1, kind: "استلام" })}>+ استلام</button>}
          <button className="btn ghost" onClick={() => setForm(p)}>✏️ تعديل</button>
          {manager && <button className="btn danger" onClick={() => confirm("حذف الصنف؟") && act("deleteProduct", { id: p.id })}>حذف</button>}
        </div>
      </div>); })}
    {!list.length && <div className="card muted">مافيش أصناف مطابقة.</div>}
    {form && <ProductForm form={form} setForm={setForm} act={act} say={say} manager={manager} cur={cur} country={st.pharmacy.country} />}
  </>);
}

function ProductForm({ form, setForm, act, say, manager, cur, country }: Any) {
  const [f, setF] = useState<Any>(form);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const genBarcode = () => {
    const prefix = country === "eg" ? "622" : "628";
    let code = prefix + String(Math.floor(100000000 + Math.random() * 900000000));
    let sum = 0; for (let i = 0; i < 12; i++) sum += Number(code[i]) * (i % 2 ? 3 : 1);
    code += String((10 - sum % 10) % 10); setF({ ...f, barcode: code });
  };
  return (<div className="modal"><div className="sheet">
    <h3>{f.id ? "تعديل صنف" : "صنف جديد"}</h3>
    <label>اسم الصنف</label><input className="inp" value={f.name || ""} onChange={set("name")} />
    <label>الباركود</label><div className="row"><input className="inp grow" value={f.barcode || ""} onChange={set("barcode")} /><button className="btn ghost" onClick={genBarcode}>توليد</button></div>
    <div className="row"><div className="grow"><label>الفئة</label><input className="inp" value={f.category || ""} onChange={set("category")} /></div>
      <div className="grow"><label>المورد</label><input className="inp" value={f.supplier || ""} onChange={set("supplier")} /></div></div>
    <div className="row"><div className="grow"><label>الكمية</label><input className="inp" type="number" disabled={!!f.id && !manager} value={f.qty ?? ""} onChange={set("qty")} /></div>
      <div className="grow"><label>الحد الأدنى</label><input className="inp" type="number" disabled={!!f.id && !manager} value={f.min_stock ?? ""} onChange={set("min_stock")} /></div>
      <div className="grow"><label>تاريخ الصلاحية</label><input className="inp" type="date" value={f.expiry || ""} onChange={set("expiry")} /></div></div>
    <div className="row">
      {manager && <div className="grow"><label>سعر شراء الجملة (من المورد) — {cur}</label><input className="inp" type="number" value={f.wholesale ?? ""} onChange={set("wholesale")} /></div>}
      <div className="grow"><label>سعر بيع الجمهور (للعميل) — {cur}</label><input className="inp" type="number" disabled={!!f.id && !manager} value={f.retail ?? ""} onChange={set("retail")} /></div>
    </div>
    {!!f.id && !manager && <div className="muted">الكمية والأسعار بيعدّلها المدير بس.</div>}
    <div className="row" style={{ marginTop: 16 }}>
      <button className="btn grow" onClick={async () => { if (await act("saveProduct", f)) { setForm(null); say("اتحفظ الصنف ✅"); } }}>حفظ</button>
      <button className="btn ghost" onClick={() => setForm(null)}>إلغاء</button>
    </div>
  </div></div>);
}

function Alerts({ st, alerts, act, say }: Any) {
  const enable = async () => {
    if (!("Notification" in window)) return say("المتصفح ده مش بيدعم إشعارات الجهاز");
    const perm = await Notification.requestPermission();
    if (perm === "granted") { new Notification("ساهر صيدليتي", { body: alerts.length ? `عندك ${alerts.length} تنبيه: ${alerts[0].text}` : "مافيش تنبيهات دلوقتي ✅" }); say("اتفعّلت إشعارات الموبايل 🔔"); }
    else say("الإشعارات مرفوضة — فعّلها من إعدادات المتصفح");
  };
  return (<div className="card"><div className="row"><h3 className="grow">تنبيهات النواقص والصلاحية</h3>
    <button className="btn ghost" onClick={enable}>🔔 تفعيل إشعارات الموبايل</button></div>
    {alerts.map((a: Any) => <div key={a.key} className="row" style={{ padding: "10px 0", borderBottom: "1px solid #e2eee6" }}>
      <span className={"badge " + (a.sev <= 1 ? "bad" : "warn")}>{a.sev <= 1 ? "عاجل" : "تنبيه"}</span>
      <span className="grow" style={{ opacity: st.readAlerts.includes(a.key) ? .55 : 1 }}>{a.text}</span>
      {!st.readAlerts.includes(a.key) && <button className="btn ghost" onClick={() => act("markAlertRead", { key: a.key })}>قرأته</button>}
    </div>)}
    {!alerts.length && <p className="muted">مافيش تنبيهات — المخزون تمام ✅</p>}
  </div>);
}

function Reorder({ st, say }: Any) {
  const items = st.products.filter((p: Any) => Number(p.qty) <= Number(p.min_stock))
    .map((p: Any) => ({ ...p, suggested: Math.max(1, Number(p.min_stock) * 2 - Number(p.qty)) }));
  const text = "قائمة إعادة طلب — " + st.pharmacy.name + "\n" + items.map((p: Any) => `• ${p.name} — اطلب ${fmt(p.suggested)} (المتوفر ${fmt(p.qty)}) ${p.barcode}`).join("\n") + "\n— ساهر صيدليتي";
  return (<div className="card"><h3>قائمة إعادة الطلب</h3>
    {items.map((p: Any) => <div key={p.id} className="row" style={{ padding: "8px 0" }}><span className="grow">{p.name}</span><span className="muted">متوفر {fmt(p.qty)}</span><span className="badge warn">اطلب {fmt(p.suggested)}</span></div>)}
    {!items.length && <p className="muted">مافيش نواقص تحتاج طلب ✅</p>}
    {!!items.length && <div className="row" style={{ marginTop: 12 }}>
      <button className="btn" onClick={() => { navigator.clipboard.writeText(text); say("اتنسخت القائمة 📋"); }}>نسخ</button>
      <a className="btn ghost" style={{ textDecoration: "none" }} target="_blank" href={"https://wa.me/?text=" + encodeURIComponent(text)}>إرسال واتساب</a>
      <button className="btn ghost" onClick={() => downloadCSV("قائمة-إعادة-الطلب.csv", [["الصنف", "الباركود", "المتوفر", "الكمية المقترحة"], ...items.map((p: Any) => [p.name, p.barcode, p.qty, p.suggested])])}>CSV</button>
    </div>}
  </div>);
}

// تحويل رقم العميل لصيغة واتساب الدولية: مصري 01 ← 20، سعودي 05 ← 966
function waNumber(phone: string) {
  let s = String(phone || "").replace(/[^\d+]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("0020")) s = "20" + s.slice(4);
  else if (s.startsWith("00966")) s = "966" + s.slice(5);
  else if (s.startsWith("01")) s = "20" + s.slice(1);
  else if (s.startsWith("05")) s = "966" + s.slice(1);
  return s;
}
const phoneOk = (phone: string) => /^(\+?20|0020)?01[0125]\d{8}$/.test(phone.replace(/[\s-]/g, "")) || /^(\+?966|00966)?05\d{8}$/.test(phone.replace(/[\s-]/g, ""));

function Debts({ st, act, say, cur, manager }: Any) {
  const [q, setQ] = useState("");
  const [f, setF] = useState<Any>({});
  const [pay, setPay] = useState<Any>({});
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const debts: Any[] = st.debts || [];
  const remainingOf = (d: Any) => Math.max(0, Number(d.amount || 0) - Number(d.paid || 0));
  const totalRemaining = debts.reduce((s, d) => s + remainingOf(d), 0);
  const needle = q.trim().toLowerCase();
  const shown = debts
    .filter((d) => !needle || String(d.customer_name).toLowerCase().includes(needle) || String(d.phone || "").includes(needle))
    .sort((a, b) => (remainingOf(a) > 0 ? 0 : 1) - (remainingOf(b) > 0 ? 0 : 1) || String(b.created_at).localeCompare(String(a.created_at)));

  const add = async () => {
    if (!String(f.customer_name || "").trim()) return say("اكتب اسم العميل");
    if (!phoneOk(String(f.phone || ""))) return say("اكتب رقم موبايل صحيح للعميل — مصري بيبدأ بـ01 أو سعودي بيبدأ بـ05");
    if (!(Number(f.amount) > 0)) return say("اكتب مبلغ الدين");
    if (await act("addDebt", f)) { setF({}); say("اتسجل الدين 🧾"); }
  };

  return (<>
    <div className="card">
      <input className="inp" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو رقم الموبايل…" />
      <div className="row" style={{ marginTop: 10 }}><h3 className="grow" style={{ margin: 0 }}>🧾 الديون — بيع بالآجل</h3>
        <span className="badge warn">إجمالي المتبقي: {fmt(totalRemaining)} {cur}</span></div>
      <div className="row" style={{ marginTop: 10 }}>
        <div className="grow"><label>اسم العميل *</label><input className="inp" value={f.customer_name || ""} onChange={set("customer_name")} placeholder="اسم العميل" /></div>
        <div className="grow"><label>رقم الموبايل *</label><input className="inp" inputMode="tel" dir="ltr" style={{ textAlign: "right" }} value={f.phone || ""} onChange={set("phone")} placeholder="01xxxxxxxxx أو 05xxxxxxxx" /></div>
      </div>
      <div className="row">
        <div className="grow"><label>المبلغ ({cur}) *</label><input className="inp" type="number" min="0" value={f.amount ?? ""} onChange={set("amount")} /></div>
        <div className="grow"><label>ملاحظة (اسم الصنف مثلًا)</label><input className="inp" value={f.note || ""} onChange={set("note")} /></div>
      </div>
      <button className="btn" style={{ width: "100%", marginTop: 12 }} onClick={add}>➕ تسجيل دين</button>
    </div>

    {shown.map((d: Any) => {
      const remaining = remainingOf(d);
      const settled = remaining <= 0;
      const waText = `أهلًا ${d.customer_name}، تذكير من صيدلية ${st.pharmacy.name} إن المبلغ المتبقي عليك ${fmt(remaining)} ${cur}. شكرًا ليك 🌿`;
      return (<div key={d.id} className="card" style={settled ? { opacity: .75 } : undefined}>
        <div className="row">
          <strong className="grow">{d.customer_name}</strong>
          {settled ? <span className="badge ok">اتسدد ✅</span> : <span className="badge warn">متبقي {fmt(remaining)} {cur}</span>}
        </div>
        <div className="muted" style={{ marginTop: 4 }}>
          الدين {fmt(d.amount)} {cur} · المدفوع {fmt(d.paid)} {cur}
          {d.phone ? <> · <span dir="ltr">{d.phone}</span></> : null}
          {d.note ? <> · {d.note}</> : null}
        </div>
        <div className="muted">
          اتسجل {new Date(d.created_at).toLocaleDateString("ar-EG", { dateStyle: "medium" })}
          {d.created_by_name ? <> بواسطة {d.created_by_name}</> : null}
        </div>
        {!settled && <div className="row" style={{ marginTop: 10 }}>
          <input className="inp grow" type="number" min="0" placeholder={`مبلغ الدفعة (المتبقي ${fmt(remaining)})`}
            value={pay[d.id] ?? ""} onChange={(e) => setPay({ ...pay, [d.id]: e.target.value })} />
          <button className="btn" onClick={async () => {
            const amount = Number(pay[d.id]);
            if (!(amount > 0)) return say("اكتب مبلغ الدفعة");
            if (amount > remaining) return say(`الدفعة أكبر من المتبقي (${fmt(remaining)} ${cur})`);
            const j = await act("payDebt", { id: d.id, amount });
            if (j) { setPay({ ...pay, [d.id]: "" }); say(j.remaining > 0 ? `اتسجلت الدفعة، المتبقي ${fmt(j.remaining)} ${cur} ✅` : "اتسدد الدين بالكامل ✅"); }
          }}>تسجيل دفعة</button>
        </div>}
        <div className="row" style={{ marginTop: 10 }}>
          {!!d.phone && !settled && <a className="btn ghost grow" style={{ textDecoration: "none", textAlign: "center", background: "#128C4B", color: "#fff" }}
            target="_blank" rel="noreferrer" href={`https://wa.me/${waNumber(d.phone)}?text=${encodeURIComponent(waText)}`}>💬 تذكير واتساب</a>}
          {manager && <button className="btn danger grow" onClick={async () => {
            if (!confirm(`حذف دين ${d.customer_name} نهائيًا؟`)) return;
            if (await act("deleteDebt", { id: d.id })) say("اتحذف الدين");
          }}>حذف الدين</button>}
        </div>
      </div>);
    })}
    {!shown.length && <div className="card"><p className="muted" style={{ margin: 0 }}>{debts.length ? "مافيش نتائج للبحث ده." : "لسه مافيش ديون مسجلة 🧾"}</p></div>}
  </>);
}

function Movements({ st }: Any) {
  const nameOf = (id: string) => st.team.find((u: Any) => u.id === id)?.name || "";
  return (<div className="card"><h3>سجل حركة المخزون</h3><table><thead><tr><th>الوقت</th><th>الصنف</th><th>النوع</th><th>التغيير</th><th>بواسطة</th></tr></thead>
    <tbody>{st.movements.map((m: Any) => <tr key={m.id}><td>{new Date(m.created_at).toLocaleString("ar-EG")}</td><td>{m.product_name}</td><td>{m.kind}</td><td dir="ltr">{Number(m.qty_change) > 0 ? "+" : ""}{fmt(m.qty_change)}</td><td>{nameOf(m.user_id)}</td></tr>)}</tbody></table>
    {!st.movements.length && <p className="muted">لسه مافيش حركات.</p>}</div>);
}

function TeamReportMenuItem({ st, cur, say }: Any) {
  const [fallback, setFallback] = useState("");
  const run = () => {
    const text = teamReportText(st, cur);
    const copied = navigator.clipboard?.writeText(text).then(() => true).catch(() => false) ?? Promise.resolve(false);
    window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank");
    copied.then((ok) => { if (ok) { setFallback(""); say("اتنسخ تقرير الفريق الكامل 📊"); } else setFallback(text); });
  };
  return (<>
    <button role="menuitem" className="more-item" onClick={run}>
      <span className="more-icon">📊</span>تقرير الفريق الكامل
    </button>
    {fallback && <textarea className="inp" readOnly rows={8} value={fallback} style={{ margin: "4px 0 8px", width: "100%" }}
      onFocus={(e) => e.target.select()} aria-label="تقرير الفريق الكامل للنسخ اليدوي" />}
  </>);
}
function ShiftReportButton({ st, u, cur, say }: Any) {
  const [fallback, setFallback] = useState("");
  const run = () => {
    const text = shiftReportText(st, u, cur);
    // النسخ يبدأ الأول وواتساب يتفتح في نفس الدوسة عشان المتصفح ما يحجبوش
    const copied = navigator.clipboard?.writeText(text).then(() => true).catch(() => false) ?? Promise.resolve(false);
    window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank");
    copied.then((ok) => { if (ok) { setFallback(""); say("اتنسخ تقرير نهاية الشيفت 📋"); } else setFallback(text); });
  };
  return (<>
    <button className="btn ghost" style={{ borderRadius: 14, marginTop: 8, width: "100%" }} onClick={run}>📋 تقرير نهاية الشيفت</button>
    {fallback && <textarea className="inp" readOnly rows={6} value={fallback} style={{ marginTop: 8, width: "100%" }}
      onFocus={(e) => e.target.select()} aria-label="تقرير نهاية الشيفت للنسخ اليدوي" />}
  </>);
}

function Attendance({ st, manager, cur, say }: Any) {
  const nameOf = (id: string) => st.team.find((u: Any) => u.id === id)?.name || (id === st.me.id ? st.me.name : "");
  const shiftOf = (id: string) => st.team.find((u: Any) => u.id === id)?.shift_hours ?? (id === st.me.id ? st.me.shift_hours : 0);
  const today = st.attendance.find((a: Any) => a.user_id === st.me.id && a.day === todayLocal());
  return (<>
    <div className="card"><h3>حضوري النهاردة</h3>
      {today ? <div className="row"><span>{st.me.name}</span><span className="muted">حضور {new Date(today.check_in).toLocaleTimeString("ar-EG")}</span>
        <Counter from={today.check_in} to={today.check_out} shiftHours={st.me.shift_hours} closeAt={closeMsForDay(today.day, st.pharmacy)} />
        <span className="muted">{today.check_out ? "انصراف " + new Date(today.check_out).toLocaleTimeString("ar-EG") : Date.now() >= closeMsForDay(today.day, st.pharmacy) ? "وقف عند القفل" : "لسه حاضر"}</span></div>
        : <p className="muted">لسه ما اتسجلش حضور النهاردة.</p>}
      <ShiftReportButton st={st} u={st.me} cur={cur} say={say} />
    </div>
    <div className="card"><div className="row"><h3 className="grow">{manager ? "حضور الفريق — السجل الكامل" : "سجل حضوري"}</h3>
      <button className="btn ghost" onClick={() => downloadCSV("الحضور.csv", [["الاسم", "اليوم", "حضور", "انصراف"], ...st.attendance.map((a: Any) => [nameOf(a.user_id), a.day, new Date(a.check_in).toLocaleString("ar-EG"), a.check_out ? new Date(a.check_out).toLocaleString("ar-EG") : ""])])}>تصدير CSV</button></div>
      {st.attendance.map((a: Any) => <div key={a.id} className="row" style={{ padding: "8px 0", borderBottom: "1px solid #e2eee6" }}>
        <b>{nameOf(a.user_id)}</b><span className="muted">{a.day}</span>
        <span className="muted">حضور {new Date(a.check_in).toLocaleTimeString("ar-EG")}</span>
        <Counter from={a.check_in} to={a.check_out} shiftHours={shiftOf(a.user_id)} closeAt={closeMsForDay(a.day, st.pharmacy)} />
        <span className="muted">{a.check_out ? "انصراف " + new Date(a.check_out).toLocaleTimeString("ar-EG") : Date.now() >= closeMsForDay(a.day, st.pharmacy) ? "وقف عند القفل" : "لسه حاضر"}</span>
      </div>)}
    </div></>);
}

function monthFilter(rows: Any[], month: string, field = "created_at") {
  return rows.filter((r) => String(r[field]).slice(0, 7) === month);
}
function Profits({ st, cur, manager }: Any) {
  const [month, setMonth] = useState(todayLocal().slice(0, 7));
  const sales = monthFilter(st.sales, month);
  const today = st.sales.filter((s: Any) => String(s.created_at).slice(0, 10) === todayLocal());
  const manualMonth = st.dailySales.filter((d: Any) => String(d.day).slice(0, 7) === month);
  const byUser = st.team.map((u: Any) => {
    const mine = sales.filter((s: Any) => s.user_id === u.id);
    const mineToday = today.filter((s: Any) => s.user_id === u.id);
    const manual = manualMonth.filter((d: Any) => d.user_id === u.id);
    const manualToday = manual.filter((d: Any) => d.day === todayLocal());
    const share = mine.reduce((s: number, x: Any) => s + Number(x.share || 0), 0);
    const manualShare = manual.reduce((s: number, x: Any) => s + Number(x.share || 0), 0);
    return { u, salesValue: mine.reduce((s: number, x: Any) => s + Number(x.retail || 0) * Number(x.qty), 0),
      profit: mine.reduce((s: number, x: Any) => s + Number(x.profit || 0), 0),
      share, manualShare, totalShare: share + manualShare,
      manualTotal: manual.reduce((s: number, x: Any) => s + Number(x.amount || 0), 0),
      shareToday: mineToday.reduce((s: number, x: Any) => s + Number(x.share || 0), 0)
        + manualToday.reduce((s: number, x: Any) => s + Number(x.share || 0), 0) };
  });
  return (<div className="card"><div className="row"><h3 className="grow">نسب ربح المبيعات</h3>
    <input className="inp" style={{ width: 170 }} type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
    <button className="btn ghost" onClick={() => downloadCSV("نسب-الربح.csv", [["الاسم", "النسبة٪", "مبيعات أصناف الشهر", "ربح الأصناف", "نصيب الأصناف", "مبيعات يدوية الشهر", "نصيب اليدوية", "إجمالي النصيب", "نصيب النهاردة"], ...byUser.map((r: Any) => [r.u.name, r.u.profit_percent, r.salesValue, r.profit, r.share, r.manualTotal, r.manualShare, r.totalShare, r.shareToday])])}>CSV</button></div>
    {byUser.map((r: Any) => <div key={r.u.id} className="row" style={{ padding: "10px 0", borderBottom: "1px solid #e2eee6" }}>
      <b className="grow">{r.u.name}</b><span className="badge">نسبته {fmt(r.u.profit_percent)}٪</span>
      <span className="muted">مبيعات الشهر {fmt(r.salesValue)} {cur}</span>
      {manager && <span className="muted">الربح {fmt(r.profit)} {cur}</span>}
      <span className="muted">مبيعات يدوية {fmt(r.manualTotal)} {cur} · نصيبها {fmt(r.manualShare)} {cur}</span>
      <span>إجمالي نصيبه: <b>{fmt(r.totalShare)} {cur}</b> (أصناف {fmt(r.share)} + يدوية {fmt(r.manualShare)} · النهاردة {fmt(r.shareToday)})</span></div>)}
    <h4>تفاصيل البيعات</h4>
    {sales.slice(0, 50).map((s: Any) => <div key={s.id} className="row muted" style={{ padding: "5px 0" }}>
      <span>{new Date(s.created_at).toLocaleString("ar-EG")}</span><span className="grow">{s.product_name} × {fmt(s.qty)}</span>
      <span>نسبة {fmt(s.percent)}٪</span><span>النصيب {fmt(s.share)} {cur}</span></div>)}
    {!sales.length && <p className="muted">مافيش بيعات أصناف في الشهر ده.</p>}
    <h4>تفاصيل المبيعات اليدوية اليومية</h4>
    {manualMonth.slice(0, 50).map((d: Any) => <div key={d.id} className="row muted" style={{ padding: "5px 0" }}>
      <span>{d.day}</span><span className="grow">{st.team.find((u: Any) => u.id === d.user_id)?.name || ""} — مبيعات {fmt(d.amount)} {cur}</span>
      <span>نسبة {fmt(d.percent)}٪</span><span>النصيب {fmt(d.share)} {cur}</span></div>)}
    {!manualMonth.length && <p className="muted">مافيش مبيعات يدوية في الشهر ده.</p>}
  </div>);
}

function payrollRows(st: Any, month: string) {
  return st.team.map((u: Any) => {
    const att = st.attendance.filter((a: Any) => a.user_id === u.id && String(a.day).slice(0, 7) === month);
    // سقف ساعات اليوم المفتوح (من غير انصراف) في حساب الفلوس: الأبكر من
    // ساعات الشيفت (أو 12 لو مش متسجلة) ووقت قفل الصيدلية في يوم الحضور،
    // فاللي نسي الانصراف ما يتحسبلوش بعد القفل. اليوم المقفول بانصراف فعلي
    // يفضل زي ما هو (أوفر تايم حقيقي يتحسب، بسقف 24 ساعة).
    const cap = Number(u.shift_hours) > 0 ? Number(u.shift_hours) : 12;
    const openEnd = (a: Any) => Math.min(Date.now(), closeMsForDay(a.day, st.pharmacy));
    const dayHours = (a: Any) => a.check_out
      ? Math.min(24, Math.max(0, (new Date(a.check_out).getTime() - new Date(a.check_in).getTime()) / 36e5))
      : Math.min(cap, Math.max(0, (openEnd(a) - new Date(a.check_in).getTime()) / 36e5));
    const cappedDays = att.filter((a: Any) => !a.check_out &&
      ((Date.now() - new Date(a.check_in).getTime()) / 36e5 > cap || Date.now() > closeMsForDay(a.day, st.pharmacy))).length;
    const hours = att.reduce((s: number, a: Any) => s + dayHours(a), 0);
    const overtime = att.reduce((s: number, a: Any) => s + Math.max(0, dayHours(a) - Number(u.shift_hours || 0)), 0);
    const hourly = u.salary && u.shift_hours && u.work_days ? Number(u.salary) / (Number(u.shift_hours) * Number(u.work_days)) : 0;
    const earned = hours * hourly;
    const share = monthFilter(st.sales, month).filter((s: Any) => s.user_id === u.id).reduce((s: number, x: Any) => s + Number(x.share || 0), 0);
    const manual = st.dailySales.filter((d: Any) => d.user_id === u.id && String(d.day).slice(0, 7) === month);
    const manualTotal = manual.reduce((s: number, d: Any) => s + Number(d.amount || 0), 0);
    const manualShare = manual.reduce((s: number, d: Any) => s + Number(d.share || 0), 0);
    return { u, days: att.length, hours, overtime, cappedDays, cap, hourly, earned, share, manual, manualTotal, manualShare, total: earned + share + manualShare };
  });
}
function Payroll({ st, cur, manager }: Any) {
  const [month, setMonth] = useState(todayLocal().slice(0, 7));
  const rows = payrollRows(st, month);
  return (<div className="card"><div className="row"><h3 className="grow">كشف الرواتب</h3>
    <input className="inp" style={{ width: 170 }} type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
    <button className="btn ghost" onClick={() => downloadCSV("الرواتب.csv", [["الاسم", "الراتب", "الشيفت", "سعر الساعة", "أيام الحضور", "ساعات", "إضافي", "مستحق الراتب", "نصيب ربح الأصناف", "مبيعات يدوية", "نصيب ربح اليدوية", "الإجمالي"], ...rows.map((r: Any) => [r.u.name, r.u.salary, r.u.shift_hours, r.hourly.toFixed(2), r.days, r.hours.toFixed(2), r.overtime.toFixed(2), r.earned.toFixed(2), r.share, r.manualTotal, r.manualShare, r.total.toFixed(2)])])}>تصدير CSV</button></div>
    {rows.map((r: Any) => <div key={r.u.id} style={{ padding: "12px 0", borderBottom: "1px solid #e2eee6" }}>
      <div className="row"><b className="grow">{r.u.name}</b><span className="badge ok">الإجمالي المستحق {fmt(r.total)} {cur}</span></div>
      <div className="muted">الراتب {fmt(r.u.salary)} {cur} · شيفت {fmt(r.u.shift_hours)} ساعة · {fmt(r.u.work_days)} يوم عمل · سعر الساعة {fmt(r.hourly)} {cur}</div>
      <div className="muted">حضر {r.days} يوم · {fmt(r.hours)} ساعة (إضافي {fmt(r.overtime)}) · مستحق راتب {fmt(r.earned)} {cur} · نصيب ربح أصناف {fmt(r.share)} {cur} · نصيب ربح مبيعات يدوية {fmt(r.manualShare)} {cur}</div>
      <div className="muted">مبيعات يدوية الشهر: {fmt(r.manualTotal)} {cur}{r.manual.length ? ` · متوسط اليوم ${fmt(r.manualTotal / r.manual.length)} ${cur}` : ""}</div>
      {r.cappedDays > 0 && <div className="muted">⚠️ {r.cappedDays} يوم من غير انصراف اتحسب لحد الأبكر من سقف {fmt(r.cap)} ساعة وقفل الصيدلية ({pharmacyHours(st.pharmacy).close_time}).</div>}
      {r.manual.map((d: Any) => <div key={d.id} className="muted">• {d.day}: مبيعات {fmt(d.amount)} {cur} · نسبة {fmt(d.percent)}٪ · نصيب ربح {fmt(d.share)} {cur} {d.note}</div>)}
    </div>)}
  </div>);
}

function Team({ st, act, say, cur }: Any) {
  const [edits, setEdits] = useState<Any>({});
  const [daily, setDaily] = useState<Any>({});
  const [saving, setSaving] = useState<Any>({});
  const [jobOpen, setJobOpen] = useState<Any>({});
  const val = (u: Any, k: string) => (edits[u.id + k] !== undefined && edits[u.id + k] !== "" ? edits[u.id + k] : (Number(u[k]) ? u[k] : "")); // الصفر يظهر فارغًا مع placeholder
  const setE = (u: Any, k: string, v: string) => setEdits({ ...edits, [u.id + k]: v });
  const saveMember = async (u: Any) => {
    const d = daily[u.id] || {};
    const edited = (k: string) => edits[u.id + k] !== undefined && edits[u.id + k] !== "";
    const checks: [any, string, number, number][] = ([
      ["profit_percent", "نسبة ربح المبيعات ٪", 0, 100],
      ["salary", "الراتب الشهري", 0, 100000000],
      ["shift_hours", "ساعات الشيفت", 0, 24],
      ["work_days", "أيام العمل/شهر", 0, 31],
    ] as [string, string, number, number][]).filter(([k]) => edited(k)).map(([k, label, min, max]) => [edits[u.id + k], label, min, max]);
    if (d.amount !== "" && d.amount != null) checks.push([d.amount, "مبيعات اليومية", 0, 100000000]);
    for (const [v, label, min, max] of checks) {
      if (v === "" || v == null) continue;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) { say(`${label} لازم تكون رقم من ${min} إلى ${max}`); return; }
    }
    if (d.amount !== "" && d.amount != null && !(d.day || todayLocal())) { say("اختار يوم مبيعات اليومية"); return; }
    setSaving({ ...saving, [u.id]: true });
    try {
      // نرسل فقط الحقول المعدّلة فعليًا حتى لا تُكتب أصفار فوق قيم محفوظة
      const payload: Any = { userId: u.id, dailyAmount: d.amount ?? "", day: d.day || todayLocal() };
      if (edited("profit_percent")) payload.percent = edits[u.id + "profit_percent"];
      if (edited("salary")) payload.salary = edits[u.id + "salary"];
      if (edited("shift_hours")) payload.shift_hours = edits[u.id + "shift_hours"];
      if (edited("work_days")) payload.work_days = edits[u.id + "work_days"];
      const r = await act("saveMemberData", payload);
      if (r) {
        setEdits((e: Any) => { const n = { ...e }; for (const k of ["salary", "profit_percent", "shift_hours", "work_days"]) delete n[u.id + k]; return n; });
        setDaily({ ...daily, [u.id]: { ...d, amount: "" } });
        say(r.dailyShare != null ? `اتحفظت بيانات ${u.name} ✅ ونصيب ربح المبيعات ${r.dailyShare}` : `اتحفظت بيانات ${u.name} ✅`);
      }
    } finally { setSaving((s: Any) => ({ ...s, [u.id]: false })); }
  };
  const todayAtt = (id: string) => st.attendance.find((a: Any) => a.user_id === id && a.day === todayLocal());
  return (<>
    <div className="card" style={{ background: "#0e7a5f", color: "#fff" }}>
      <div>🔑 كود دعوة {st.pharmacy.name}</div>
      <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: 4 }} dir="ltr">{st.pharmacy.invite_code}</div>
      <div className="row">
        <button className="btn ghost" onClick={() => { navigator.clipboard.writeText(st.pharmacy.invite_code); say("اتنسخ كود الدعوة 📋"); }}>نسخ الكود</button>
        <button className="btn ghost" onClick={() => confirm("توليد كود جديد؟ الكود القديم هيبطل يشتغل") && act("regenerateInvite")}>توليد كود جديد</button>
      </div>
      <p style={{ opacity: .85 }}>ادي الكود للدكتور يعمل حساب «دكتور» برقم موبايله ويدخل على نفس بيانات الصيدلية.</p>
    </div>
    <h3>أعضاء الفريق ({st.team.length})</h3>
    {st.team.map((u: Any) => { const att = todayAtt(u.id); const d = daily[u.id] || {}; return (
      <div className="card" key={u.id}>
        <div className="row"><b>{u.name}</b><span className="badge">{u.job_title || (u.role === "manager" ? "مدير" : "دكتور")}</span>
          <span className="muted">{u.mobile}</span>
          {att ? <><span className="muted">حضر {new Date(att.check_in).toLocaleTimeString("ar-EG")}</span><Counter from={att.check_in} to={att.check_out} shiftHours={u.shift_hours} closeAt={closeMsForDay(att.day, st.pharmacy)} /></> : <span className="muted">لسه ما حضرش النهاردة</span>}
          <span className="grow" />
          {u.id !== st.me.id && <button className="btn danger" onClick={() => confirm(`حذف حساب ${u.name} نهائيًا؟`) && act("deleteMember", { userId: u.id })}>حذف الحساب</button>}
        </div>
        <button className="btn ghost" style={{ borderRadius: 14, marginTop: 10, width: "100%" }} onClick={() => setJobOpen({ ...jobOpen, [u.id]: !jobOpen[u.id] })}>💼 الوظيفة {jobOpen[u.id] ? "▲" : "▼"}</button>
        {jobOpen[u.id] && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginTop: 8 }}>
          {["مدير", "دكتور", "محاسب", "مساعد صيدلي", "كاشير", "مندوب"].map((title) =>
            <button key={title} className={"tab" + ((u.job_title || (u.role === "manager" ? "مدير" : "دكتور")) === title ? " on" : "")}
              style={{ borderRadius: 14, padding: "10px 4px" }}
              onClick={async () => { if (await act("setJobTitle", { userId: u.id, title })) { say(`بقت وظيفة ${u.name}: ${title} ✅`); setJobOpen({ ...jobOpen, [u.id]: false }); } }}>{title}</button>)}
        </div>}
        <ShiftReportButton st={st} u={u} cur={cur} say={say} />
        <div className="muted" style={{ marginTop: 6 }}>المحفوظ: راتب {u.salary || 0} {cur} · نسبة ربح {u.profit_percent || 0}٪ · شيفت {u.shift_hours || 0} ساعة · {u.work_days || 0} يوم/شهر</div>
        <div className="row" style={{ alignItems: "end" }}>
          <div><label>الراتب الشهري ({cur})</label><input className="inp" style={{ width: 130 }} type="number" min="0" placeholder="مثال: 5000" value={val(u, "salary")} onChange={(e) => setE(u, "salary", e.target.value)} /></div>
          <div><label>نسبة ربح المبيعات ٪</label><input className="inp" style={{ width: 110 }} type="number" min="0" max="100" placeholder="مثال: 5" value={val(u, "profit_percent")} onChange={(e) => setE(u, "profit_percent", e.target.value)} /></div>
        </div>
        <div className="row" style={{ alignItems: "end" }}>
          <div><label>عدد ساعات الشيفت</label><input className="inp" style={{ width: 100 }} type="number" min="0" max="24" placeholder="مثال: 12" value={val(u, "shift_hours")} onChange={(e) => setE(u, "shift_hours", e.target.value)} />
            <div className="row" style={{ marginTop: 4 }}>{[8, 10, 12].map((h) => <button key={h} className="tab" onClick={() => setE(u, "shift_hours", String(h))}>{h}</button>)}</div></div>
          <div><label>أيام العمل/شهر</label><input className="inp" style={{ width: 100 }} type="number" min="0" max="31" placeholder="مثال: 26" value={val(u, "work_days")} onChange={(e) => setE(u, "work_days", e.target.value)} /></div>
        </div>
        <div className="row" style={{ alignItems: "end" }}>
          <div><label>مبيعات اليومية ({cur})</label><input className="inp" style={{ width: 140 }} type="number" min="0" placeholder="مثال: 1000" value={d.amount || ""} onChange={(e) => setDaily({ ...daily, [u.id]: { ...d, amount: e.target.value } })} /></div>
          <div><label>اليوم</label><input className="inp" type="date" value={d.day || todayLocal()} onChange={(e) => setDaily({ ...daily, [u.id]: { ...d, day: e.target.value } })} /></div>
        </div>
        <button className="btn" style={{ width: "100%", marginTop: 14 }} disabled={!!saving[u.id]} onClick={() => saveMember(u)}>{saving[u.id] ? "بيحفظ…" : "حفظ البيانات"}</button>
      </div>); })}
  </>);
}

function Settings({ st, act, say, manager }: Any) {
  const [pw, setPw] = useState<Any>({});
  const hours = pharmacyHours(st.pharmacy);
  const [openTime, setOpenTime] = useState(hours.open_time);
  const [closeTime, setCloseTime] = useState(hours.close_time);
  useEffect(() => { setOpenTime(hours.open_time); setCloseTime(hours.close_time); }, [hours.open_time, hours.close_time]);
  return (<div className="card"><h3>الإعدادات</h3>
    <p className="muted">{st.pharmacy.name} · {st.pharmacy.country === "eg" ? "مصر — جنيه — توقيت القاهرة" : "السعودية — ريال — توقيت الرياض"}</p>
    <h4>🕐 مواعيد الصيدلية</h4>
    {manager ? <>
      <div className="row" style={{ alignItems: "end" }}>
        <div className="grow"><label>وقت الفتح</label><input className="inp" type="time" value={openTime} onChange={(e) => setOpenTime(e.target.value)} /></div>
        <div className="grow"><label>وقت القفل</label><input className="inp" type="time" value={closeTime} onChange={(e) => setCloseTime(e.target.value)} /></div>
      </div>
      <button className="btn" style={{ marginTop: 10, width: "100%" }} onClick={async () => {
        if (await act("setPharmacyHours", { open_time: openTime, close_time: closeTime }))
          say(`اتحفظت المواعيد ✅ الفتح ${openTime} والقفل ${closeTime} — المؤقت هيقف عند القفل`);
      }}>حفظ المواعيد</button>
    </> : <p className="muted">الفتح {hours.open_time} · القفل {hours.close_time}</p>}
    <p className="muted">المؤقت بيقف تلقائيًا عند وقت القفل حتى لو الموظف ما عملش انصراف. القفل 00:00 يعني 12 بالليل.</p>
    <h4>تغيير كلمة المرور</h4>
    <label>الحالية</label><input className="inp" type="password" value={pw.current || ""} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
    <label>الجديدة (8 حروف على الأقل)</label><input className="inp" type="password" value={pw.next || ""} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
    <button className="btn" style={{ marginTop: 12 }} onClick={async () => { if (await act("changePassword", pw)) say("اتغيرت كلمة المرور ✅"); }}>حفظ</button>
    <h4>الدخول السريع بالبصمة</h4>
    <p className="muted">البصمة (WebAuthn) مرحلة تانية بعد النشر على دومين حقيقي، عشان تشتغل بأمان على موبايل كل مستخدم. لحد وقتها الدخول برقم الموبايل وكلمة المرور.</p>
  </div>);
}
