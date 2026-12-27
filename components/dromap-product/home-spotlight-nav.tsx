"use client";

import { useLanguage } from "./language-provider";
import { motion, useMotionTemplate, useReducedMotion, useSpring } from "framer-motion";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import styles from "./home-page.module.css";

export function DromapHomeSpotlightNav({ children }: { children: ReactNode }) {
  const { language, setPreference, messages: { home } } = useLanguage();
  const rail = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  // Le halo de Spotlight Navbar suit le pointeur ou le contrôle au clavier.
  const spotlightX = useSpring(54, { stiffness: 200, damping: 20 });
  const spotlight = useMotionTemplate`radial-gradient(120px circle at ${spotlightX}px 100%, rgb(0 0 0 / 8%), transparent 50%)`;

  function highlight(control: HTMLElement) {
    if (!rail.current) return;
    const rect = control.getBoundingClientRect();
    const center = rect.left + rect.width / 2 - rail.current.getBoundingClientRect().left;

    if (reduceMotion) spotlightX.jump(center);
    else spotlightX.set(center);
  }

  return (
    <nav
      ref={rail}
      className={styles.nav}
      aria-label={home.navigation}
      onPointerMove={(event) => {
        if (event.pointerType === "touch" || reduceMotion) return;
        if (event.target instanceof Element && event.target.closest("dialog")) return;
        const nav = event.currentTarget;
        spotlightX.jump(event.clientX - nav.getBoundingClientRect().left);
      }}
      onPointerOver={(event) => {
        if (event.pointerType === "touch" || !(event.target instanceof Element)) return;
        const control = event.target.closest<HTMLElement>("a, button");
        if (control?.closest("dialog")) return;
        if (control && !(event.relatedTarget instanceof Node && control.contains(event.relatedTarget))) {
          highlight(control);
        }
      }}
      onFocus={(event) => {
        if (!event.target.closest("dialog")) highlight(event.target);
      }}
    >
      <div className={styles.spotlightLinks}>
        <Link href={`/${language}/pricing`} className={styles.spotlightLink}>{home.plans}</Link>
        <Link href={`/${language}/help`} className={styles.spotlightLink}>{home.help}</Link>
        <Link href={language === "fr" ? "/en" : "/fr"} hrefLang={language === "fr" ? "en" : "fr"}
          className={styles.spotlightLink} title={home.language}
          onClick={() => setPreference(language === "fr" ? "en" : "fr")}>
          <span lang={language === "fr" ? "en" : "fr"}>{language === "fr" ? "English" : "Français"}</span>
        </Link>
      </div>
      <div className={styles.navActions}>{children}</div>
      <div aria-hidden="true" className={styles.spotlightEffects}>
        <motion.span className={styles.spotlightGlow} style={{ background: spotlight }} />
      </div>
    </nav>
  );
}
