"use client";

import Image from "next/image";
import {
  animate, motion, useAnimationFrame, useInView, useMotionValue, useMotionValueEvent,
  useReducedMotion, useTransform, type MotionStyle, type MotionValue,
} from "framer-motion";
import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useCenteredScene, useHomeReducedMotion } from "./home-scene-playback";
import styles from "./home-page.module.css";

export const HOME_ASSETS = "/examples/accueil";

type Credit = "osm" | "ign";

export function MapCredit({ kind }: { kind: Credit }) {
  return (
    <small className={styles.credit}>
      {kind === "osm" ? (
        <><a href="https://openfreemap.org/">© OpenFreeMap</a> · <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a></>
      ) : <a href="https://cartes.gouv.fr/">© IGN / Géoplateforme</a>}
    </small>
  );
}

type Artwork = { title: string; source: string; credit?: Credit; aspect?: number; alt?: string };

// Keep the same responsive image candidate in the gallery and in the enlarged view.
const detailSizes = "(max-width: 760px) 100vw, 1920px";

const examples: Artwork[] = [
  {
    title: "L’Union européenne et ses centres",
    alt: "Carte de l’Union européenne montrant ses pays, ses capitales et son élargissement",
    source: "/examples/exemple-1.webp",
    aspect: 7428 / 5488,
  },
  { title: "Trail d’hiver", source: `${HOME_ASSETS}/trail-hiver.webp`, aspect: 6712 / 5200 },
  {
    title: "Un plan de quartier",
    alt: "Plan de l’île de la Cité à Paris avec ses monuments, ses ponts et ses jardins",
    source: `${HOME_ASSETS}/quartier-paris.webp`,
    aspect: 8452 / 5772,
  },
  {
    title: "Une carte thématique régionale",
    alt: "Densité de population des 13 régions de France métropolitaine en 2023 et leurs préfectures",
    source: `${HOME_ASSETS}/densite-regions.webp`,
    aspect: 7352 / 5760,
  },
];

const basemapFiles: Artwork[] = [
  { title: "Classique", source: "fond-classique.webp", credit: "osm" },
  { title: "Clair", source: "fond-clair.webp", credit: "osm" },
  { title: "Plan IGN", source: "fond-ign.webp", credit: "ign" },
  { title: "Satellite", source: "fond-satellite.webp", credit: "ign", aspect: 2293 / 2340 },
  { title: "Blanc", source: "fond-blanc.webp" },
  { title: "Blanc · limite France", source: "fond-blanc-sans-voisins.webp" },
  { title: "Classique · sans écritures", source: "fond-classique-sans-ecritures.webp", credit: "osm" },
  { title: "Clair · sans écritures", source: "fond-clair-sans-ecritures.webp", credit: "osm" },
  { title: "IGN · sans écritures", source: "fond-ign-sans-ecritures.webp", credit: "ign" },
  { title: "Blanc · monde", source: "fond-blanc-monde.webp", aspect: 6396 / 5200 },
  { title: "Blanc · monde détaillé", source: "fond-blanc-monde-detail.webp", aspect: 6396 / 5200 },
];
const basemaps = basemapFiles.map((item) => ({ ...item, source: `${HOME_ASSETS}/${item.source}` }));

function ArtworkImage({ artwork, sizes = detailSizes, eager = false }: { artwork: Artwork; sizes?: string; eager?: boolean }) {
  return <Image src={artwork.source} alt={artwork.alt ?? artwork.title} fill
    quality={92} sizes={sizes} loading={eager ? "eager" : "lazy"} />;
}

type ArtworkDetail = { artwork: Artwork; anchor: HTMLElement; preview?: string };

function getImageBounds(anchor: HTMLElement) {
  const image = anchor.querySelector("img");
  const rect = (image ?? anchor).getBoundingClientRect();
  if (!image?.naturalWidth || !rect.width || !rect.height || getComputedStyle(image).objectFit !== "contain") return rect;

  const ratio = image.naturalWidth / image.naturalHeight;
  const width = Math.min(rect.width, rect.height * ratio);
  const height = Math.min(rect.height, rect.width / ratio);
  return new DOMRect(rect.left + (rect.width - width) / 2, rect.top + (rect.height - height) / 2, width, height);
}

function getArtworkDetail(artwork: Artwork, anchor: HTMLElement): ArtworkDetail {
  const preview = anchor.querySelector("img")?.currentSrc;
  return { artwork, anchor, preview };
}

function thumbnailTransform(from: DOMRect, to: DOMRect) {
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  return `translate3d(${x}px, ${y}px, 0) scale(${from.width / to.width}, ${from.height / to.height})`;
}

function ArtworkDialog({ detail, onClose }: { detail: ArtworkDetail | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLButtonElement>(null);
  const openingBounds = useRef<DOMRect | null>(null);
  const animation = useRef<Animation | null>(null);
  const closing = useRef(false);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const element = dialog.current;
    const target = image.current;
    if (!detail || !element || !target || element.open) return;
    const from = getImageBounds(detail.anchor);
    element.showModal();
    const to = target.getBoundingClientRect();
    openingBounds.current = to;
    if (reduced || !from.width || !from.height) return;
    animation.current = target.animate(
      [{ transform: thumbnailTransform(from, to) }, { transform: "none" }],
      { duration: 420, easing: "cubic-bezier(.2,.75,.25,1)" },
    );
  }, [detail, reduced]);

  function close() {
    if (closing.current) return;
    const target = image.current;
    const from = openingBounds.current;
    const to = detail && getImageBounds(detail.anchor);
    if (!target || !from || !to?.width || !to.height || reduced) {
      dialog.current?.close();
      return;
    }
    closing.current = true;
    const current = getComputedStyle(target).transform;
    animation.current?.cancel();
    animation.current = target.animate(
      [{ transform: current }, { transform: thumbnailTransform(to, from) }],
      { duration: 280, easing: "ease-in-out", fill: "forwards" },
    );
    animation.current.onfinish = () => dialog.current?.close();
  }

  return (
    <dialog ref={dialog} className={styles.artworkDialog} aria-label={detail?.artwork.title}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClose={() => {
        animation.current?.cancel();
        animation.current = null;
        closing.current = false;
        onClose();
      }}>
      {detail && (
        <button ref={image} type="button" className={styles.artworkImage} onClick={close}
          aria-label="Fermer l’aperçu" style={{
            "--artwork-ratio": detail.artwork.aspect ?? 5096 / 5200,
            backgroundImage: detail.preview ? `url("${detail.preview}")` : undefined,
          } as CSSProperties}>
          <ArtworkImage artwork={detail.artwork} eager />
        </button>
      )}
    </dialog>
  );
}

function FilmCard({ artwork, index, position, onOpen, register }: {
  artwork: Artwork;
  index: number;
  position: MotionValue<number>;
  onOpen: (anchor: HTMLButtonElement) => void;
  register: (anchor: HTMLButtonElement | null) => void;
}) {
  const x = useTransform(position, (value) => `${(index - value) * 67}%`);
  const rotateY = useTransform(position, (value) => Math.max(-1, Math.min(1, index - value)) * -29);
  const scale = useTransform(position, (value) => 1 - Math.min(1, Math.abs(index - value)) * 0.19);
  const opacity = useTransform(position, (value) => Math.max(0, 1 - Math.abs(index - value) * 0.36));
  const order = useTransform(position, (value) => 10 - Math.round(Math.abs(index - value) * 4));

  return (
    <motion.button ref={register} type="button" className={styles.filmCard} data-card-index={index}
      style={{ x, rotateY, scale, opacity, zIndex: order, "--film-aspect": artwork.aspect ?? 1.5 } as MotionStyle}
      tabIndex={-1} aria-hidden="true" onClick={(event) => onOpen(event.currentTarget)}>
      <ArtworkImage artwork={artwork} eager />
    </motion.button>
  );
}

export function HomeMapGallery() {
  const host = useRef<HTMLElement>(null);
  const { active, reduced, release } = useCenteredScene(host);
  const visible = useInView(host);
  const position = useMotionValue(0);
  const direction = useRef(1);
  const idleSeconds = useRef(0);
  const target = useRef<{ index: number; speed: number } | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const [selected, setSelected] = useState(0);
  const [detail, setDetail] = useState<ArtworkDetail | null>(null);

  useMotionValueEvent(position, "change", (value) => setSelected(Math.round(value)));

  useLayoutEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(release, 4000);
    return () => window.clearTimeout(timer);
  }, [active, release]);

  useLayoutEffect(() => {
    if (visible) return;
    target.current = null;
    pointer.current = null;
    direction.current = 1;
    idleSeconds.current = 0;
    position.jump(0);
  }, [visible, position]);

  function pointAtCard(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || reduced || detail) return;
    const { clientX, clientY } = event;
    if (pointer.current?.x === clientX && pointer.current.y === clientY) return;
    pointer.current = { x: clientX, y: clientY };

    const bounds = event.currentTarget.getBoundingClientRect();
    const offset = (clientX - bounds.left) / bounds.width * 2 - 1;
    const card = (event.target as Element).closest<HTMLElement>("[data-card-index]");
    const current = position.get();
    const next = card ? Number(card.dataset.cardIndex) : Math.round(current) + Math.sign(offset);
    const index = Math.max(0, Math.min(examples.length - 1, next));

    // Keep the intended card even when its movement brings another one under a stationary mouse.
    position.stop();
    target.current = { index, speed: 0.8 + 4.2 * Math.abs(offset) };
  }

  useAnimationFrame((_time, elapsed) => {
    if (reduced || detail || !visible || document.hidden || position.isAnimating()) return;
    const current = position.get();
    const seconds = Math.min(elapsed, 40) / 1000;
    if (!target.current) {
      if (idleSeconds.current > 0) {
        idleSeconds.current -= seconds;
        return;
      }
      const last = examples.length - 1;
      if (current <= 0) direction.current = 1;
      if (current >= last) direction.current = -1;
      position.set(Math.max(0, Math.min(last, current + direction.current * seconds * 0.38)));
      return;
    }
    const { index, speed } = target.current;
    const distance = index - current;
    const step = speed * seconds;
    // Slow down near the center, then settle exactly on the chosen card.
    const travel = Math.min(step, Math.abs(distance) * step * 3);
    if (Math.abs(distance) < 0.002) {
      position.jump(index);
      target.current = null;
      idleSeconds.current = 2;
    } else {
      direction.current = Math.sign(distance);
      position.set(current + direction.current * travel);
    }
  });

  function select(index: number) {
    position.stop();
    release();
    target.current = null;
    idleSeconds.current = 2;
    if (reduced) position.jump(index);
    else animate(position, index, { duration: 0.48, ease: "easeOut" });
  }

  function openCard(index: number, anchor: HTMLElement) {
    const artwork = examples[index];
    select(index);
    setDetail(getArtworkDetail(artwork, anchor));
  }

  return (
    <section ref={host} className={styles.galleryBand} aria-labelledby="home-gallery-title">
      <div className={styles.filmSticky}>
        <div className={`${styles.wrap} ${styles.galleryHeading}`}>
          <h2 id="home-gallery-title">Des cartes réalisées avec DroMap</h2>
        </div>
        <div className={styles.filmStage} onPointerMove={pointAtCard}
          onPointerLeave={() => { pointer.current = null; }}>
          {examples.map((artwork, index) => (
            <FilmCard key={artwork.title} artwork={artwork} index={index} position={position} register={(anchor) => { cards.current[index] = anchor; }}
              onOpen={(anchor) => openCard(index, anchor)} />
          ))}
        </div>
        <div className={`${styles.wrap} ${styles.cueSheet}`} aria-label="Ouvrir une carte">
          {examples.map((artwork, index) => (
            <button type="button" key={artwork.title} aria-current={index === selected ? "true" : undefined}
              onClick={(event) => openCard(index, cards.current[index] ?? event.currentTarget)}>{artwork.title}</button>
          ))}
        </div>
      </div>
      <ArtworkDialog detail={detail} onClose={() => {
        idleSeconds.current = 2;
        setDetail(null);
      }} />
    </section>
  );
}

const barrelStep = 360 / basemaps.length;

export function HomeBasemapGallery() {
  const host = useRef<HTMLElement>(null);
  const angle = useMotionValue(0);
  const pointerOffset = useRef<number | null>(null);
  const inViewport = useInView(host);
  const reduced = useHomeReducedMotion();
  const nearby = useInView(host, { margin: "320px 0px" });
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState(0);
  const [detail, setDetail] = useState<ArtworkDetail | null>(null);

  useLayoutEffect(() => {
    if (inViewport) return;
    angle.jump(0);
    pointerOffset.current = null;
    setSelected(0);
    setPaused(false);
  }, [angle, inViewport]);

  function steer(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || reduced || paused) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    pointerOffset.current = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
  }

  useAnimationFrame((_time, elapsed) => {
    if (!inViewport || paused || detail || reduced || document.hidden) return;
    const offset = pointerOffset.current;
    const speed = offset === null ? 5.6 : offset * 74;
    angle.set(angle.get() - speed * Math.min(elapsed, 40) / 1000);
  });

  useMotionValueEvent(angle, "change", (degrees) => {
    const index = Math.round(-degrees / barrelStep);
    setSelected(((index % basemaps.length) + basemaps.length) % basemaps.length);
  });

  function move(direction: number) {
    setPaused(true);
    pointerOffset.current = null;
    const target = (Math.round(angle.get() / barrelStep) - direction) * barrelStep;
    if (reduced) angle.jump(target);
    else animate(angle, target, { duration: 0.55, ease: "easeOut" });
  }

  return (
    <section ref={host} className={styles.basemapScene} aria-labelledby="home-basemap-title">
      <div className={styles.sceneCopy}>
        <h3 id="home-basemap-title">Choisissez un fond de carte</h3>
        <p>Comparez les styles disponibles, du fond classique au plan IGN en passant par les vues sans écritures.</p>
      </div>
      <div className={styles.barrelViewport} onPointerEnter={steer} onPointerMove={steer}
        onPointerLeave={() => { pointerOffset.current = null; }}>
        <motion.div className={styles.barrel} style={{ rotateY: angle }}>
          {basemaps.map((artwork, index) => (
              <button type="button" tabIndex={index === selected ? 0 : -1} aria-hidden={index !== selected} className={styles.barrelCard} key={artwork.title}
                style={{ transform: `rotateY(${index * barrelStep}deg) translateZ(var(--barrel-radius))` }}
                onFocus={(event) => {
                  if (event.currentTarget.matches(":focus-visible")) setPaused(true);
                }}
                onClick={(event) => setDetail(getArtworkDetail(artwork, event.currentTarget))}>
                <div>
                  <ArtworkImage artwork={artwork} sizes="(min-width: 900px) 240px, 160px" />
                </div>
                <span>{artwork.title}</span>
              </button>
          ))}
        </motion.div>
      </div>
      {nearby && (
        <div hidden>
          {[-1, 0, 1].map((offset) => {
            const artwork = basemaps[(selected + offset + basemaps.length) % basemaps.length];
            return <ArtworkImage key={artwork.title} artwork={artwork} eager />;
          })}
        </div>
      )}
      <div className={styles.barrelControls}>
        <div className={styles.galleryControls}>
          <button type="button" aria-label="Fond précédent" onClick={() => move(-1)}>←</button>
          {!reduced && <button type="button" className={styles.barrelPause} onClick={() => {
            pointerOffset.current = null;
            setPaused(!paused);
          }}>{paused ? "Reprendre" : "Pause"}</button>}
          <button type="button" aria-label="Fond suivant" onClick={() => move(1)}>→</button>
        </div>
        <div className={styles.barrelCredits}>{basemaps[selected].credit && <MapCredit kind={basemaps[selected].credit} />}</div>
      </div>
      <ArtworkDialog detail={detail} onClose={() => setDetail(null)} />
    </section>
  );
}
