"use client";

import { motion, useMotionTemplate, useReducedMotion, useSpring } from "framer-motion";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import styles from "./home-page.module.css";

const links = [
  { href: "/pricing", label: "Les formules" },
  { href: "/help", label: "Aide" },
];

export function DromapHomeSpotlightNav({ children }: { children: ReactNode }) {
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
      onFocus={(event) => {
        if (!event.target.closest("dialog")) highlight(event.target);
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
      </div>
    </nav>
  );
}
