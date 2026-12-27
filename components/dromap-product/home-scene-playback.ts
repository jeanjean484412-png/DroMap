"use client";

import { animate, useMotionValue, type MotionValue } from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

const motionPreference = "(prefers-reduced-motion: reduce)";

function subscribeToMotionPreference(update: () => void) {
  const media = window.matchMedia(motionPreference);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

export function useHomeReducedMotion() {
  // Hydrate the same scene and controls as the server before switching to the static view.
  return useSyncExternalStore(subscribeToMotionPreference,
    () => window.matchMedia(motionPreference).matches, () => false);
}

function useCenteredScene(host: RefObject<HTMLElement | null>, library?: MotionValue<number>) {
  const reduced = useHomeReducedMotion();
  const [active, setActive] = useState(false);
  const [libraryVisited, setLibraryVisited] = useState(false);
  const scrollLibrary = Boolean(library) && !reduced && !libraryVisited;

  useLayoutEffect(() => {
    const element = host.current;
    if (!element || reduced) return;
    let enteredLibrary = false;
    let started = false;

    const update = () => {
      const bounds = element.getBoundingClientRect();
      const height = window.innerHeight;
      if (scrollLibrary && library) {
        // Only shorten the track once its start is back in view, so content below never jumps.
        if (enteredLibrary && bounds.top >= 0) {
          library.jump(0);
          setLibraryVisited(true);
          return;
        }
        if (bounds.top < 0) enteredLibrary = true;
        const sceneHeight = element.firstElementChild?.getBoundingClientRect().height ?? height;
        const distance = Math.max(1, bounds.height - sceneHeight);
        const progress = Math.min(1, -bounds.top / distance);
        if (progress > library.get()) library.set(progress);
        if (progress < 1) return;
      }

      if (bounds.bottom <= 0 || bounds.top >= height) {
        started = false;
        setActive(false);
      } else if (!started && bounds.top <= height / 2 && bounds.bottom >= height / 2) {
        started = true;
        setActive(true);
      }
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      setActive(false);
    };
  }, [host, library, reduced, scrollLibrary]);

  return { active, reduced, scrollLibrary };
}

export function useScenePlayback(host: RefObject<HTMLElement | null>, duration: number, withLibrary = false) {
  const progress = useMotionValue(0);
  const fade = useMotionValue(1);
  const library = useMotionValue(0);
  const { active, reduced, scrollLibrary } = useCenteredScene(host, withLibrary ? library : undefined);
  const replayTimer = useRef<number | undefined>(undefined);

  const stop = useCallback(() => {
    window.clearTimeout(replayTimer.current);
    progress.stop();
    fade.jump(1);
  }, [fade, progress]);

  useLayoutEffect(() => {
    if (!active) return;
    let runs = 0;

    function play() {
      runs++;
      animate(progress, 1, { duration, ease: "linear", onComplete: finish });
    }

    function finish() {
      if (runs >= 3) return;
      replayTimer.current = window.setTimeout(() => {
        animate(fade, 0, {
          duration: 0.55,
          onComplete: () => {
            progress.jump(0);
            fade.jump(1);
            play();
          },
        });
      }, 2400);
    }

    function skip(event: KeyboardEvent) {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      stop();
      progress.jump(1);
    }

    play();
    window.addEventListener("keydown", skip);
    return () => {
      window.removeEventListener("keydown", skip);
      stop();
      progress.jump(0);
    };
  }, [active, duration, fade, progress, stop]);

  return { progress, reduced, fade, library, scrollLibrary };
}
