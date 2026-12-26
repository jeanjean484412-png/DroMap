"use client";

import { animate, easeInOut, useMotionValue, type MotionValue } from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

const resistanceByPass = [760, 460, 220];
const motionPreference = "(prefers-reduced-motion: reduce)";

function subscribeToMotionPreference(update: () => void) {
  const media = window.matchMedia(motionPreference);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

function wheelPixels(event: WheelEvent) {
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
  return event.deltaY * unit;
}

function resistScroll(threshold: number, onRelease: () => void) {
  let wheelDistance = 0;
  const startedAt = performance.now();
  let lastWheelTime = startedAt;
  let touchStart: number | undefined;
  let lastTouchY: number | undefined;

  function release() {
    window.removeEventListener("wheel", onWheel, true);
    window.removeEventListener("touchstart", onTouchStart);
    window.removeEventListener("touchmove", onTouchMove);
    onRelease();
  }

  function onWheel(event: WheelEvent) {
    if (event.ctrlKey || !event.deltaY) return;
    if (event.deltaY < 0) {
      release();
      return;
    }
    const now = performance.now();
    const distance = wheelPixels(event);
    if (now - lastWheelTime > 420) wheelDistance = 0;
    lastWheelTime = now;
    // Let the first burst of trackpad momentum settle before accepting a deliberate push.
    if (now - startedAt >= 240 * threshold / resistanceByPass[0]) wheelDistance += distance;
    if (wheelDistance >= threshold) {
      release();
      return;
    }
    event.preventDefault();
  }

  function onTouchStart(event: TouchEvent) {
    touchStart = event.touches[0]?.clientY;
    lastTouchY = touchStart;
  }

  function onTouchMove(event: TouchEvent) {
    if (event.touches.length !== 1) return;
    const y = event.touches[0].clientY;
    touchStart ??= y;
    const scrollingUp = lastTouchY !== undefined && y > lastTouchY;
    lastTouchY = y;
    if (scrollingUp || touchStart - y >= threshold * 0.4) {
      release();
      return;
    }
    event.preventDefault();
  }

  window.addEventListener("wheel", onWheel, { passive: false, capture: true });
  window.addEventListener("touchstart", onTouchStart, { passive: true });
  window.addEventListener("touchmove", onTouchMove, { passive: false });
  return { release, hasMomentum: () => performance.now() - lastWheelTime < 180 };
}

export function useHomeReducedMotion() {
  // Hydrate the same scene and controls as the server before switching to the static view.
  return useSyncExternalStore(subscribeToMotionPreference,
    () => window.matchMedia(motionPreference).matches, () => false);
}

export function useCenteredScene(host: RefObject<HTMLElement | null>, library?: MotionValue<number>) {
  const reduced = useHomeReducedMotion();
  const [active, setActive] = useState(false);
  const passes = useRef(0);
  const resistance = useRef<ReturnType<typeof resistScroll> | null>(null);
  const release = useCallback(() => {
    resistance.current?.release();
  }, []);

  useLayoutEffect(() => {
    if (!host.current || reduced) return;
    const element = host.current;
    let previous: number | undefined;
    let previousScrollY = window.scrollY;
    let started = false;
    let leavingLibrary = false;

    function reset() {
      release();
      started = false;
      leavingLibrary = false;
      setActive(false);
      library?.jump(0);
    }

    function measure() {
      const bounds = element.getBoundingClientRect();
      const height = window.innerHeight;
      // The library stays centered throughout its scroll track. Only its last row triggers playback.
      const sceneHeight = library ? element.firstElementChild?.getBoundingClientRect().height ?? height : bounds.height;
      const offset = bounds.bottom - (height + sceneHeight) / 2;
      return { bounds, height, sceneHeight, offset };
    }

    function center(offset: number) {
      window.scrollTo({ top: window.scrollY + offset, behavior: "instant" });
    }

    function start(offset: number, descending: boolean) {
      started = true;
      library?.set(1);
      const threshold = resistanceByPass[passes.current];
      if (descending && threshold) {
        passes.current++;
        previous = 0;
        center(offset);
        resistance.current = resistScroll(threshold, () => { resistance.current = null; });
      }
      setActive(true);
    }

    function onWheel(event: WheelEvent) {
      if (started || passes.current >= resistanceByPass.length || event.defaultPrevented ||
          !event.cancelable || event.ctrlKey || event.deltaY <= 0) return;
      const { offset, height } = measure();
      const distance = wheelPixels(event);
      if (offset <= 0 || offset > Math.min(distance, height)) return;
      event.preventDefault();
      start(offset, true);
    }

    function update() {
      const { bounds, height, sceneHeight, offset } = measure();
      const before = previous;
      previous = offset;
      const descending = window.scrollY > previousScrollY;
      const ascending = window.scrollY < previousScrollY;
      previousScrollY = window.scrollY;
      if (started && offset < -1 && resistance.current?.hasMomentum()) {
        center(offset);
        return;
      }
      if (bounds.bottom <= 0 || bounds.top >= height) {
        if (started || leavingLibrary || library?.get()) reset();
        return;
      }
      if (started && Math.abs(offset) > 1) release();
      // A direct jump to the beginning of the track must land on the first row.
      if (library && ascending && offset > 0 && bounds.top < -1) {
        // Skip the consumed part of the sticky track while keeping the same row on screen.
        const remaining = bounds.height - sceneHeight - offset;
        if (!leavingLibrary && remaining > 0) {
          leavingLibrary = true;
          const overshoot = Math.max(0, offset - Math.max(0, before ?? offset));
          center(-remaining - overshoot);
        }
        return;
      }
      if (leavingLibrary && !descending) return;
      if (leavingLibrary) reset();
      if (started) return;

      if (library) {
        const distance = Math.max(1, bounds.height - sceneHeight);
        library.set(Math.max(0, Math.min(1, 1 - offset / distance)));
      }

      const crossed = before !== undefined && before * offset < 0;
      if (Math.abs(offset) > 1 && (!crossed || Math.abs(offset) > height / 2)) return;
      if (library && offset > 1) return;
      start(offset, descending);
    }

    function releaseOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") release();
    }

    update();
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    window.addEventListener("keydown", releaseOnEscape);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("keydown", releaseOnEscape);
      reset();
    };
  }, [host, library, reduced, release]);

  return { active, release, reduced };
}

export function useScenePlayback(host: RefObject<HTMLElement | null>, duration: number, withLibrary = false) {
  const progress = useMotionValue(0);
  const fade = useMotionValue(1);
  const library = useMotionValue(0);
  const { active, release, reduced } = useCenteredScene(host, withLibrary ? library : undefined);
  const replayTimer = useRef<number | undefined>(undefined);

  const stop = useCallback(() => {
    window.clearTimeout(replayTimer.current);
    progress.stop();
    fade.jump(1);
  }, [fade, progress]);

  useLayoutEffect(() => {
    if (!active) return;
    let runs = 0;
    const releaseTimer = window.setTimeout(release, duration * 1000);

    function play() {
      runs++;
      animate(progress, 1, { duration, ease: "linear", onComplete: finish });
    }

    function finish() {
      release();
      if (runs >= 3) return;
      replayTimer.current = window.setTimeout(() => {
        animate(fade, 0, {
          duration: 0.55,
          onComplete: () => {
            progress.jump(0);
            fade.jump(1);
            if (withLibrary) {
              library.jump(0);
              animate(library, 1, { duration: 2, ease: easeInOut, onComplete: play });
            } else {
              play();
            }
          },
        });
      }, 2400);
    }

    function skip(event: KeyboardEvent) {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      stop();
      library.jump(1);
      progress.jump(1);
    }

    play();
    window.addEventListener("keydown", skip);
    return () => {
      window.removeEventListener("keydown", skip);
      window.clearTimeout(releaseTimer);
      stop();
      progress.jump(0);
      library.stop();
    };
  }, [active, duration, fade, library, progress, release, stop, withLibrary]);

  return { progress, reduced, fade, library };
}
