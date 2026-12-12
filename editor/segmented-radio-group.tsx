"use client";

import { useId } from "react";

export function SegmentedRadioGroup<Value extends string>({
  label,
  status,
  options,
  value,
  onChange,
  className = "",
}: {
  label: string;
  status?: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
  className?: string;
}) {
  const groupId = useId();
  const activeIndex = options.findIndex((option) => option.value === value);

  return (
    <div className={`rounded-md border border-emerald-200 bg-emerald-50 px-2 py-2 ${className}`}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span id={groupId} className="font-semibold text-emerald-900">
          {label}
        </span>
        {status ? <span className="text-[10px] font-medium text-emerald-700">{status}</span> : null}
      </div>
      <div
        role="radiogroup"
        aria-labelledby={groupId}
        className="relative grid rounded-full border border-emerald-200 bg-emerald-100/70 p-0.5"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {activeIndex >= 0 ? (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0.5">
            <div
              className="h-full rounded-full border border-emerald-500 bg-white shadow-sm motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
              style={{ width: `${100 / options.length}%`, transform: `translateX(${activeIndex * 100}%)` }}
            />
          </div>
        ) : null}
        {options.map((option) => (
          <label key={option.value} className="relative min-w-0 cursor-pointer">
            <input
              type="radio"
              name={groupId}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span className="grid min-h-9 place-items-center rounded-full px-1.5 py-1 text-center text-[11px] leading-tight text-emerald-900 peer-checked:font-semibold peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-teal-700">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
