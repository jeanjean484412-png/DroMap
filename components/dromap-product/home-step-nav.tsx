"use client";

import { useLanguage } from "./language-provider";
import { useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from "framer-motion";
import { useHomeReducedMotion } from "./home-scene-playback";
import styles from "./home-page.module.css";

const steps = [
  ["presentation", "presentation", 10],
  ["exemples", "examples", 17],
  ["etape-cadrage", "workspace", 10],
  ["etape-fonds", "basemaps", 17],
  ["etape-marqueurs", "markers", 17],
  ["etape-traces", "lines", 17],
  ["etape-symbole", "custom", 10],
  ["etape-zones", "areas", 10],
  ["etape-geojson", "geojson", 10],
  ["etape-encart", "insets", 17],
  ["etape-batiments", "buildings", 17],
  ["etape-legende", "legend", 17],
  ["etape-export", "export", 10],
  ["creer-ma-carte", "start", 10],
] as const;

const rowHeight = 40;
const route = steps.map(([, , x], index) => {
  const y = (index + 0.5) * rowHeight;
  if (!index) return `M${x} ${y}`;
  const previousX = steps[index - 1][2];
  const middle = y - rowHeight / 2;
  return `C${previousX} ${middle} ${x} ${middle} ${x} ${y}`;
}).join(" ");

function StepRoute({ progress }: { progress: MotionValue<number> }) {
  const reduced = useHomeReducedMotion();
  const smooth = useSpring(progress, { stiffness: 260, damping: 32 });
  const distance = reduced ? progress : smooth;
  const offset = useTransform(distance, [0, 1], ["0%", "undefined"]);

  return (
    <span className={styles.stepRoute} aria-hidden="true">
      <svg width="30" height={steps.length * rowHeight} fill="none" strokeLinecap="round">
        <path d={route} stroke="#b6c4be" strokeWidth="1.5" />
        <motion.path
          d={route}
          stroke="#348279"
          strokeWidth="2"
          style={{ pathLength: distance }}
        />
      </svg>
      <motion.span
        className={styles.stepMarker}
        style={{ offsetPath: `path("${route}")`, offsetRotate: "0deg", offsetAnchor: "50% 100%", offsetDistance: offset }}
      >
        <svg width="18" height="22" viewBox="0 0 18 22">
          <path d="M9 22C7 19 1 13 1 9a8 8 0 1 1 16 0c0 4-6 10-8 13Z" fill="#a63c29" />
          <circle cx="9" cy="9" r="3" fill="#fffefa" />
        </svg>
      </motion.span>
    </span>
  );
}

export function HomeStepNav() {
  const { messages: { home } } = useLanguage();
  const [active, setActive] = useState<string>(steps[0][0]);
  const progress = useMotionValue(0);
  const [open, setOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let frame = 0;
    function update() {
      frame = 0;
      const center = window.innerHeight / 2;
      const bottom = document.documentElement.scrollHeight - window.innerHeight;
      const last = steps.length - 1;
      let start = 0;
      let position = 0;
      // Interpolate between the scroll positions of each scene, including the sticky marker library.
      for (let index = 1; index <= last; index++) {
        const target = document.getElementById(steps[index][0]);
        if (!target) continue;
        const bounds = target.getBoundingClientRect();
        const sceneCenter = bounds.top + bounds.height / 2;
        const end = index === last ? bottom : window.scrollY + sceneCenter - center;
        if (window.scrollY >= end) {
          position = index;
        } else if (window.scrollY >= start && end > start) {
          position = index - 1 + (window.scrollY - start) / (end - start);
        }
        start = end;
      }
      if (window.scrollY >= bottom - 1) position = last;
      progress.set(position / last);
      setActive(steps[Math.round(position)][0]);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [progress]);

  useEffect(() => {
    const list = nav.current?.querySelector("ol");
    const current = list?.querySelector("[aria-current]");
    if (!list || !current || !list.clientHeight) return;
    const bounds = list.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
    if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  }, [active, open]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!nav.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    <nav
      ref={nav}
      className={styles.stepNav}
      aria-label={home.steps}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={toggle}
        type="button"
        className={styles.stepToggle}
        aria-expanded={open}
        aria-controls="home-steps"
        onClick={() => setOpen(!open)}
      >
        {home.toggle} <span aria-hidden="true">{open ? "×" : "☰"}</span>
      </button>
      <ol id="home-steps" className={styles.stepList}>
        {steps.map(([id, label, x], index) => (
          <li key={id}>
            {index === 0 && <StepRoute progress={progress} />}
            <a
              href={`#${id}`}
              aria-current={active === id ? "location" : undefined}
              onClick={() => setOpen(false)}
              style={{ paddingLeft: x + 15, height: rowHeight }}
            >
              <span className={styles.stepLabel}>{home[label]}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
