"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { adminAction, adminData, postJson } from "@/lib/client";
import { T } from "@/lib/i18n";
import { useLang } from "../useLang";
import Header from "../Header";
import OrdersTab from "./OrdersTab";
import SettingsTab from "./SettingsTab";
import type { AdminData } from "./types";

type Me = { email: string; name: string; is_owner: boolean };

export default function AdminApp() {
  const [lang, setLang] = useLang();
  const t = (k: string) => T[lang][k];
  // undefined = still checking, null = signed out
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [data, setData] = useState<AdminData | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [tab, setTab] = useState<"orders" | "settings">("orders");

  // sign-in form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);
  const [code, setCode] = useState("");

  const load = useCallback(async () => {
    setLoadErr("");
    const { data: d, error } = await adminData<AdminData & { me: Me }>();
    if (error?.message === "signed_out") { setMe(null); setData(null); return; }
    if (error || !d) { setLoadErr(error?.message || "error"); setMe((m) => m ?? null); return; }
    setMe(d.me);
    setData(d);
  }, []);

  useEffect(() => { load(); }, [load]);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setBusy(true); setMsg("");
    const { error } = await postJson("/api/admin/login", { email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (error) { setMsg(error.message === "locked" ? t("loginLocked") : t("loginPwBad")); return; }
    setPassword("");
    await load();
  };
  const firstPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) { setMsg(t("pwShort")); return; }
    setBusy(true); setMsg("");
    const { error } = await postJson("/api/admin/setup", { email: email.trim().toLowerCase(), code, password });
    setBusy(false);
    if (error) {
      const m = error.message;
      setMsg(m === "done" ? t("setupDone") : m === "no_code" ? t("setupNoCode") : m === "locked" ? t("loginLocked") : m === "short" ? t("pwShort") : t("setupBad"));
      return;
    }
    setPassword(""); setCode(""); setSetup(false);
    await load();
  };
  const signOut = async () => {
    await postJson("/api/admin/logout", {});
    setMe(null); setData(null);
  };

  const header = (
    <Header lang={lang} setLang={setLang} name={t("admin")}>
      {me ? (
        <div className="seg" role="group">
          <button aria-pressed={tab === "orders"} onClick={() => setTab("orders")}>{t("tabOrders")}</button>
          <button aria-pressed={tab === "settings"} onClick={() => setTab("settings")}>{t("tabSettings")}</button>
        </div>
      ) : null}
    </Header>
  );

  if (me === undefined) return <>{header}<main className="login"><p>{loadErr || t("loading")}</p></main></>;

  if (!me) {
    return (
      <>
        {header}
        <main className="login">
          <h1>{setup ? t("setupT") : t("loginT")}</h1>
          <p className="hint">{setup ? t("setupLead") : t("loginLead")}</p>
          {setup ? (
            <form className="f" onSubmit={firstPassword}>
              <label>{t("loginEmail")}<input id="setup-email" type="email" dir="ltr" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
              <label>{t("setupCode")}<input id="setup-code" dir="ltr" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></label>
              <label>{t("pwNew")}<input id="setup-pw" type="password" dir="ltr" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
              {msg ? <p className="err-inline">{msg}</p> : null}
              <button className="primary" type="submit" disabled={busy}>{t("setupGo")}</button>
              <button type="button" className="link" onClick={() => { setSetup(false); setMsg(""); }}>{t("loginT")} ←</button>
            </form>
          ) : <>
          <form className="f" onSubmit={signIn}>
            <label>{t("loginEmail")}<input id="login-email" type="email" dir="ltr" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label>{t("loginPw")}<input id="login-pw" type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
            {msg ? <p className="err-inline">{msg}</p> : null}
            <button className="primary" type="submit" disabled={busy}>{t("loginVerify")}</button>
          </form>
          <p className="hint">{t("loginForgot")}</p>
          <button type="button" className="link" onClick={() => { setSetup(true); setMsg(""); }}>{t("setupLink")}</button>
          </>}
        </main>
      </>
    );
  }

  return (
    <>
      {header}
      <main className="wide">
        <div className="row" style={{ justifyContent: "flex-end", gap: 12 }}>
          <Link href="/" target="_blank" className="link">{t("viewSite")}</Link>
          <button className="link" onClick={signOut}>{t("signOut")} ({me.email})</button>
        </div>
        {loadErr ? <p className="statusbox warn">{loadErr}</p> : null}
        {!data ? <p>{t("loading")}</p> : tab === "orders"
          ? <OrdersTab data={data} lang={lang} reload={load} />
          : <>
              <SettingsTab data={data} lang={lang} reload={load} ownerEmail={me.email} isOwner={me.is_owner} />
              <PasswordBox t={t} />
            </>}
      </main>
    </>
  );
}

/** Lets a signed-in admin change their own password. */
function PasswordBox({ t }: { t: (k: string) => string }) {
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) { setMsg({ ok: false, text: t("pwShort") }); return; }
    setBusy(true); setMsg(null);
    const { error } = await adminAction("setMyPassword", { password: pw });
    setBusy(false);
    if (error) setMsg({ ok: false, text: `${t("saveErr")} (${error.message})` });
    else { setPw(""); setMsg({ ok: true, text: t("pwSaved") }); }
  };
  return (
    <section className="sec">
      <h2>{t("pwT")}</h2>
      <p className="hint">{t("pwLead")}</p>
      <form className="f" onSubmit={save}>
        <label>{t("pwNew")}<input type="password" dir="ltr" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        {msg ? <p className={msg.ok ? "ok-inline" : "err-inline"}>{msg.text}</p> : null}
        <button className="primary" type="submit" disabled={busy}>{t("pwSave")}</button>
      </form>
    </section>
  );
}
