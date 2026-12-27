"use client";

import { useLanguage } from "./language-provider";
import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { DromapButton } from "@/components/dromap-ui/button";
import { signUpDromapAccount } from "@/lib/dromap/account";
import { DROMAP_TERMS_VERSION } from "@/lib/dromap/legal-public";
import { useDromapProductStore } from "@/stores/dromap-product";
import { DromapProductBootstrap } from "./product-bootstrap";
import { DromapAuthShell } from "./auth-shell";
import { PasswordField } from "./password-field";

import { safeReturnTo } from "@/lib/dromap/safe-return-to";

function SignupForm() {
  const { language, messages: { signup } } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const activateAccount = useDromapProductStore((state) => state.activateAuthenticatedAccount);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const returnTo = safeReturnTo(searchParams.get("returnTo"));
  const loginUrl = `/${language}/login?returnTo=${encodeURIComponent(returnTo)}`;
  const otherLanguage = language === "en" ? "fr" : "en";
  const switchUrl = searchParams.has("returnTo")
    ? `/${otherLanguage}/signup?returnTo=${encodeURIComponent(returnTo)}`
    : `/${otherLanguage}/signup`;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setEmailError(null);
    if (!firstName.trim()) {
      setError(signup.firstRequired);
      return;
    }
    if (email.trim().length > 254) {
      setEmailError(signup.invalid);
      return;
    }
    if (password !== confirmPassword) {
      setError(signup.mismatch);
      return;
    }
    setLoading(true);
    const result = await signUpDromapAccount(
      email,
      password,
      firstName,
      lastName,
      returnTo,
      DROMAP_TERMS_VERSION,
      language,
    ).catch(() => null);
    if (!result) {
      setError(signup.unavailable);
      setLoading(false);
      return;
    }
    if (!result.ok || !result.data) {
      if (result.status === 409 && result.data?.code === "email_already_used") {
        setEmailError(signup.already);
      } else {
        const message = result.status === 429 ? signup.limit
          : result.status === 503 ? signup.unavailable
          : result.status === 422 || result.status === 400 ? signup.rejected
          : signup.failure;
        setError(language === "fr" ? result.error ?? message : message);
      }
      setLoading(false);
      return;
    }
    if (result.data.authenticated && result.data.account) {
      await activateAccount(result.data.account);
      router.replace(returnTo);
      return;
    }
    if (result.data.requiresEmailConfirmation) {
      setConfirmationSent(true);
      setLoading(false);
      return;
    }
    setError(signup.loginFailed);
    setLoading(false);
  }

  if (confirmationSent) {
    return (
      <DromapAuthShell
        language={language}
        title={signup.confirm}
        description={signup.confirmIntro}
      >
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
          {signup.guest}
        </div>
        <Link href={`/${language}/resend-confirmation`} className="mt-4 block text-center text-sm font-semibold text-teal-700 hover:text-teal-600">
          {signup.resend}
        </Link>
        <Link href={loginUrl} className="mt-5 inline-flex w-full justify-center rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-500">
          {signup.goLogin}
        </Link>
      </DromapAuthShell>
    );
  }

  return (
    <DromapAuthShell
      language={language}
      title={signup.title}
      description={signup.intro}
    >
      <Link href={switchUrl} hrefLang={otherLanguage} lang={otherLanguage}
        className="mb-4 block w-fit text-sm font-semibold text-teal-700 hover:underline">
        {otherLanguage === "en" ? "English" : "Français"}
      </Link>
      {error ? (
        <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>
      ) : null}
      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-slate-800">
            {signup.first}
            <input
              type="text"
              autoComplete="given-name"
              required
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-100"
            />
          </label>
          <label className="block text-sm font-semibold text-slate-800">
            {signup.last}
            <input
              type="text"
              autoComplete="family-name"
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5 outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-100"
            />
          </label>
        </div>
        <label className="block text-sm font-semibold text-slate-800">
          {signup.email}
          <input
            type="email"
            autoComplete="email"
          maxLength={254}
            required
            value={email}
            onChange={(event) => { setEmail(event.target.value); setEmailError(null); }}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? "signup-email-error" : undefined}
            className={`mt-2 w-full rounded-xl border px-3 py-2.5 outline-none focus:ring-4 ${emailError ? "border-red-500 bg-red-50 focus:border-red-500 focus:ring-red-100" : "border-slate-300 focus:border-teal-500 focus:ring-teal-100"}`}
          />
          {emailError ? <span id="signup-email-error" role="alert" className="mt-1 block text-xs font-normal text-red-700">{emailError}</span> : null}
        </label>
        <PasswordField
          visibilityLabels={signup}
          label={signup.password}
          minLength={8}
          autoComplete="new-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        >
          <span className="mt-1 block text-xs text-slate-500">{signup.minimum}</span>
        </PasswordField>
        <PasswordField
          visibilityLabels={{ show: signup.showRepeat, hide: signup.hideRepeat }}
          label={signup.repeat}
          minLength={8}
          autoComplete="new-password"
          required
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
        />
        <p className="text-xs leading-5 text-slate-500">
          {signup.accept}{" "}
          <Link href={`/${language}/conditions-generales`} target="_blank" className="font-bold text-teal-700 hover:underline">
            {signup.terms}
          </Link>{" "}
          {signup.acknowledge}{" "}
          <Link href={`/${language}/confidentialite`} target="_blank" className="font-bold text-teal-700 hover:underline">
            {signup.privacy}
          </Link>. {signup.sales}
        </p>
        <DromapButton type="submit" variant="primary" fullWidth disabled={loading}>
          {loading ? signup.creating : signup.submit}
        </DromapButton>
      </form>
      <p className="mt-5 text-center text-sm text-slate-600">
        {signup.existing}{" "}
        <Link href={loginUrl} className="font-bold text-teal-700 hover:text-teal-600">
          {signup.login}
        </Link>
      </p>
    </DromapAuthShell>
  );
}

export function DromapSignupClient() {
  return (
    <DromapProductBootstrap>
      <SignupForm />
    </DromapProductBootstrap>
  );
}
