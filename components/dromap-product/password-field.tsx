"use client";

import { useId, useState, type ComponentPropsWithoutRef } from "react";

type PasswordFieldProps = Omit<ComponentPropsWithoutRef<"input">, "type" | "id"> & {
  visibilityLabels?: { show: string; hide: string };
  label: string;
  danger?: boolean;
};

export function PasswordField({ visibilityLabels, label, danger, className, children, ...inputProps }: PasswordFieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const action = visible ? "Masquer" : "Afficher";
  const visibilityLabel = visibilityLabels && (visible ? visibilityLabels.hide : visibilityLabels.show);
  const border = danger
    ? "border-red-300 focus:border-red-500 focus:ring-red-100"
    : "border-slate-300 focus:border-teal-500 focus:ring-teal-100";

  return (
    <div className={className}>
      <label htmlFor={id} className="block text-sm font-semibold text-slate-800">
        {label}
      </label>
      <div className="relative mt-2">
        <input
          {...inputProps}
          id={id}
          type={visible ? "text" : "password"}
          spellCheck={false}
          autoCapitalize="none"
          className={`w-full rounded-xl border py-2.5 pr-12 pl-3 text-sm font-semibold text-slate-800 outline-none focus:ring-4 [&::-ms-reveal]:hidden ${border}`}
        />
        <button
          type="button"
          aria-label={visibilityLabel ?? `${action} le mot de passe du champ « ${label} »`}
          title={visibilityLabel ?? `${action} le mot de passe`}
          onClick={() => setVisible((previous) => !previous)}
          className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center rounded-xl text-slate-500 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600"
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 12c5-10 15-10 20 0-5 10-15 10-20 0Z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="M3 3l18 18" />}
          </svg>
        </button>
      </div>
      {children}
    </div>
  );
}
