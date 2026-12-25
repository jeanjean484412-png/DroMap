"use client";

import { motion, useMotionTemplate, useReducedMotion, useSpring } from "framer-motion";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import styles from "./home-page.module.css";

const links = [
  { href: "/library", label: "Les cartes" },
  { href: "/pricing", label: "Les formules" },
  { href: "/help", label: "Aide" },
];

export function DromapHomeSpotlightNav({ children }: { children: ReactNode }) {
  const rail = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  // Le halo suit directement le pointeur, tandis que le reflet inférieur
  // rejoint le lien avec le ressort de Spotlight Navbar (Vengeance UI).
  const spotlightX = useSpring(54, { stiffness: 200, damping: 20 });
  const beamX = useSpring(54, { stiffness: 200, damping: 20 });
  const spotlight = useMotionTemplate`radial-gradient(120px circle at ${spotlightX}px 100%, rgb(0 0 0 / 8%), transparent 50%)`;
  const beam = useMotionTemplate`radial-gradient(60px circle at ${beamX}px 0%, rgb(0 0 0 / 80%), transparent 100%)`;

  useEffect(() => {
    const nav = rail.current;
    const firstLink = nav?.querySelector(`.${styles.spotlightLink}`);
    if (!nav || !firstLink) return;

    const observer = new ResizeObserver(() => {
      if (nav.matches(":hover, :focus-within")) return;
      const rect = firstLink.getBoundingClientRect();
      const center = rect.left + rect.width / 2 - nav.getBoundingClientRect().left;
      spotlightX.jump(center);
      beamX.jump(center);
    });
    observer.observe(nav);
    observer.observe(firstLink);
    return () => observer.disconnect();
  }, [beamX, spotlightX]);

  function highlight(control: HTMLElement) {
    if (!rail.current) return;
    const rect = control.getBoundingClientRect();
    const center = rect.left + rect.width / 2 - rail.current.getBoundingClientRect().left;

    if (reduceMotion) {
      spotlightX.jump(center);
      beamX.jump(center);
    } else {
      spotlightX.set(center);
      beamX.set(center);
    }
  }

  function resetSpotlight() {
    const nav = rail.current;
    const focused = nav?.querySelector<HTMLElement>(":focus-visible");
    const target = focused && !focused.closest("dialog")
      ? focused
      : nav?.querySelector<HTMLElement>(`.${styles.spotlightLink}`);
    if (target) highlight(target);
  }

  return (
    <nav
      ref={rail}
      className={styles.nav}
      aria-label="Navigation publique"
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
      onPointerLeave={resetSpotlight}
      onFocus={(event) => {
        if (!event.target.closest("dialog")) highlight(event.target);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) resetSpotlight();
      }}
    >
      <div className={styles.spotlightLinks}>
        {links.map(({ href, label }) => (
          <Link key={href} href={href} className={styles.spotlightLink}>
            {label}
          </Link>
        ))}
      </div>
      <div className={styles.navActions}>{children}</div>
      <div aria-hidden="true" className={styles.spotlightEffects}>
        <motion.span className={styles.spotlightGlow} style={{ background: spotlight }} />
        <motion.span className={styles.spotlightBeam} style={{ background: beam }} />
      </div>
    </nav>
  );
}
