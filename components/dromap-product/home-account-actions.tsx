"use client";

import { useLanguage } from "./language-provider";
import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { getDromapSession, type DromapAccountSession } from "@/lib/dromap/account";
import styles from "./home-page.module.css";

type SessionState =
  | { status: "loading"; account: null }
  | { status: "guest"; account: null }
  | { status: "authenticated"; account: DromapAccountSession };

const HomeSession = createContext<SessionState>({ status: "loading", account: null });

export function DromapHomeSession({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: "loading", account: null });
  const request = useRef<ReturnType<typeof getDromapSession> | null>(null);

  useEffect(() => {
    let cancelled = false;

    request.current ??= getDromapSession();
    void request.current.then((result) => {
      if (cancelled) return;
      if (result.authenticated && result.account) {
        setSession({ status: "authenticated", account: result.account });
      } else {
        setSession({ status: "guest", account: null });
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return <HomeSession.Provider value={session}>{children}</HomeSession.Provider>;
}

export function DromapHomeClosingActions() {
  const { language, messages: { home } } = useLanguage();
  const session = useContext(HomeSession);
  if (session.status !== "guest") return null;
  return (
    <>
      <Link href={`/${language}/signup`} className={styles.textLink}>{home.signup}</Link>
      <p>{home.guest}</p>
    </>
  );
}

export function DromapHomeAccountActions() {
  const { language, messages: { home, nav } } = useLanguage();
  const session = useContext(HomeSession);
  if (session.status === "loading") {
    return (
      <span
        className="inline-flex min-w-[13rem] items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold text-slate-400"
        aria-label={home.loading}
      >
        {home.accountLoading}
      </span>
    );
  }

  if (session.status === "authenticated") {
    const accountLabel = session.account.firstName?.trim()
      ? `${home.account} — ${session.account.firstName.trim()}`
      : home.account;

    return (
      <>
        <Link href="/dashboard" data-home-projects-link="true" className={styles.accountButton}>
          {nav.projects}
        </Link>
        <Link
          href="/account"
          aria-label={accountLabel}
          className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
        >
          {home.account}
        </Link>
      </>
    );
  }

  return (
    <>
      <Link href={`/${language}/signup`} className={`${styles.accountButton} ${styles.signupButton}`}>{home.signup}</Link>
      <Link
        href={`/${language}/login`}
        className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
      >
        {home.login}
      </Link>
    </>
  );
}
