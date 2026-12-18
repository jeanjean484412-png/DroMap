"use client";

import { useLayoutEffect, type RefObject } from "react";

export function useViewportPopover(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLElement | null>,
  placement: "below" | "below-end" | "beside" = "below",
  anchorPosition?: string,
) {
  useLayoutEffect(() => {
    if (!open || !panelRef.current || !anchorRef.current) return;

    const panel = panelRef.current;
    const anchor = anchorRef.current;
    const viewport = window.visualViewport;
    const root = document.documentElement;
    const gap = 8;

    function updatePosition() {
      const viewportWidth = viewport?.width ?? root.clientWidth;
      const viewportHeight = viewport?.height ?? root.clientHeight;
      const margin = Math.min(8, viewportWidth / 4, viewportHeight / 4);
      const leftEdge = (viewport?.offsetLeft ?? 0) + margin;
      const topEdge = (viewport?.offsetTop ?? 0) + margin;
      const rightEdge = leftEdge + viewportWidth - margin * 2;
      const bottomEdge = topEdge + viewportHeight - margin * 2;

      panel.style.maxWidth = `${rightEdge - leftEdge}px`;
      panel.style.maxHeight = `${bottomEdge - topEdge}px`;

      const { width, height } = panel.getBoundingClientRect();
      const trigger = anchor.getBoundingClientRect();
      let left = placement === "below-end" ? trigger.right - width : trigger.left;
      let top = trigger.bottom + gap;

      if (placement === "beside") {
        left = trigger.right + gap;
        if (left + width > rightEdge && trigger.left - gap - width >= leftEdge) {
          left = trigger.left - gap - width;
        }
        top = trigger.top;
      } else if (top + height > bottomEdge && trigger.top - gap - height >= topEdge) {
        top = trigger.top - gap - height;
      }

      panel.style.left = `${Math.max(leftEdge, Math.min(left, rightEdge - width))}px`;
      panel.style.top = `${Math.max(topEdge, Math.min(top, bottomEdge - height))}px`;
    }

    updatePosition();
    const observer = new ResizeObserver(updatePosition);
    observer.observe(anchor);
    observer.observe(panel);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    viewport?.addEventListener("resize", updatePosition);
    viewport?.addEventListener("scroll", updatePosition);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      viewport?.removeEventListener("resize", updatePosition);
      viewport?.removeEventListener("scroll", updatePosition);
    };
  }, [open, anchorRef, panelRef, placement, anchorPosition]);
}
