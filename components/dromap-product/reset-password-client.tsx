"use client";

import { useLanguage } from "./language-provider";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { DromapButton } from "@/components/dromap-ui/button";
import { adoptDromapRecoverySession, changeDromapPassword, signOutDromapAccount } from "@/lib/dromap/account";
import { DromapAuthShell } from "./auth-shell";
import { PasswordField } from "./password-field";

export function DromapResetPasswordClient() {
  const { language, messages: { auth, signup } } = useLanguage();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    if (!accessToken || !refreshToken) {
      setError(auth.expired);
      setLoading(false);
      return;
    }
    void adoptDromapRecoverySession(
      accessToken,
      refreshToken,
      Number(hash.get("expires_in") ?? "3600"),
      "recovery",
    ).then((result) => {
      window.history.replaceState({}, "", window.location.pathname);
      if (!result.ok) {
        setError(auth.invalidReset);
        setLoading(false);
        return;
      }
      setReady(true);
      setLoading(false);
    });
  }, [auth]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmPassword) {
      setError(signup.mismatch);
      return;
    }
    setLoading(true);
    setError(null);
    const result = await changeDromapPassword(password);
    if (!result.ok) {
      setError(language === "en" ? auth.changeFailed : result.error ?? auth.changeFailed);
      setLoading(false);
      return;
    }
    await signOutDromapAccount();
    router.replace(`/${language}/login?reset=1`);
  }

  return (
    <DromapAuthShell
      language={language}
      title={auth.newPassword}
      description={auth.resetIntro}
    >
      {error ? <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div> : null}
      {loading && !ready ? <p className="text-sm text-slate-600">{auth.validating}</p> : null}
      {ready ? (
        <form className="space-y-4" onSubmit={submit}>
          <PasswordField
            label={auth.newPassword}
            visibilityLabels={signup}
            minLength={8}
            autoComplete="new-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <PasswordField
            label={signup.repeat}
            visibilityLabels={{ show: signup.showRepeat, hide: signup.hideRepeat }}
            minLength={8}
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
          <DromapButton type="submit" variant="primary" fullWidth disabled={loading}>
            {loading ? auth.saving : auth.save}
          </DromapButton>
        </form>
      ) : null}
    </DromapAuthShell>
  );
}
