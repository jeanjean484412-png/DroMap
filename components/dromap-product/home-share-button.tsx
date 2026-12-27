"use client";

import { useLanguage } from "./language-provider";
import { useRef, useState } from "react";
import { useAnimate, useReducedMotion } from "framer-motion";
import styles from "./home-page.module.css";

// Paramètres du Share Sheet de Vengeance UI, adaptés au dialogue natif.
const sheetTransition = { type: "spring", stiffness: 410, damping: 34 } as const;

export function DromapHomeShareButton({ url }: { url: string }) {
  const { messages: { share: copy } } = useLanguage();
  const [dialog, animate] = useAnimate<HTMLDialogElement>();
  const reduceMotion = useReducedMotion();
  const linkInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const title = copy.title;
  const text = copy.text;
  const body = `${text}\n${url}`;
  const gmailBody = [
    copy.hello,
    "",
    copy.intro,
    "",
    copy.example,
    "",
    `${copy.link} ${url}`,
    "",
    copy.end,
  ].join("\n");

  function openDialog() {
    const sheet = dialog.current;
    if (!sheet || sheet.open) return;

    setMessage("");
    delete sheet.dataset.closing;
    sheet.showModal();
    void animate(
      sheet,
      { opacity: [0, 1], y: [reduceMotion ? 0 : 70, 0], scale: [reduceMotion ? 1 : 0.97, 1] },
      reduceMotion ? { duration: 0 } : sheetTransition,
    );
  }

  async function closeDialog() {
    const sheet = dialog.current;
    if (!sheet?.open || sheet.dataset.closing) return;

    if (reduceMotion) {
      sheet.close();
      return;
    }

    sheet.dataset.closing = "true";
    await animate(sheet, { opacity: 0, y: 50, scale: 0.98 }, sheetTransition);
    sheet.close();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage(copy.copied);
    } catch {
      linkInput.current?.focus();
      linkInput.current?.select();
      setMessage(copy.select);
    }
  }

  async function share() {
    const data = { title, text, url };
    try {
      if (typeof navigator.share !== "function" || (navigator.canShare && !navigator.canShare(data))) {
        await copyForOtherApp();
        return;
      }
      await navigator.share(data);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        await copyForOtherApp();
      }
    }
  }

  async function copyForOtherApp() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage(copy.copiedOther);
    } catch {
      linkInput.current?.focus();
      linkInput.current?.select();
      setMessage(copy.otherHint);
    }
  }

  return (
    <>
      <button type="button" className={styles.shareTrigger} aria-haspopup="dialog" onClick={openDialog}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" /></svg>
        {copy.button}
      </button>
      <dialog
        ref={dialog}
        className={styles.shareDialog}
        aria-labelledby="home-share-title"
        onCancel={(event) => {
          event.preventDefault();
          void closeDialog();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            const rect = event.currentTarget.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
              void closeDialog();
            }
          }
        }}
      >
        <div className={styles.shareHeading}>
          <h2 id="home-share-title">{copy.heading}</h2>
          <button type="button" aria-label={copy.close} onClick={() => void closeDialog()}>×</button>
        </div>
        <p>{copy.description}</p>
        <div className={styles.shareOptions}>
          <button type="button" className={styles.primaryShareOption} onClick={() => {
            window.open(`https://wa.me/?text=${encodeURIComponent(body)}`, "_blank", "noopener,noreferrer");
          }}>{copy.whatsapp} <span aria-hidden="true">↗</span></button>
          <a href={`https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(title)}&body=${encodeURIComponent(gmailBody)}`} target="_blank" rel="noopener noreferrer">Gmail <small>{copy.gmail}</small></a>
          <button type="button" onClick={() => void share()}>{copy.other}</button>
        </div>
        <label className={styles.shareLabel} htmlFor="home-share-link">{copy.url}</label>
        <div className={styles.shareCopy}>
          <input ref={linkInput} id="home-share-link" readOnly value={url} onFocus={(event) => event.target.select()} />
          <button type="button" onClick={() => void copyLink()}>{copy.copy}</button>
        </div>
        <p className={styles.shareStatus} role="status">{message}</p>
      </dialog>
    </>
  );
}
