"use client";

import { useLanguage } from "./language-provider";
import Image from "next/image";
import { easeInOut, motion, useMotionValue, useTransform, type MotionValue } from "framer-motion";
import { useEffect, useId, useRef, useState } from "react";
import { HOME_ASSETS, MapCredit } from "./home-map-galleries";
import { useScenePlayback } from "./home-scene-playback";
import styles from "./home-page.module.css";

type Playback = { playback: MotionValue<number>; fade: MotionValue<number> };

export function MapPointer({ x, y, opacity, scale }: {
  x: MotionValue<number>; y: MotionValue<number>; opacity: MotionValue<number>; scale: MotionValue<number>;
}) {
  return (
    <motion.g style={{ x, y, opacity }}>
      <motion.path d="M0 0L6 35L14 25L22 41L29 37L21 22L34 21Z"
        fill="#121c28" stroke="white" strokeWidth="3" strokeLinejoin="round"
        style={{ scale, transformBox: "view-box", originX: 0, originY: 0 }} />
    </motion.g>
  );
}

type Point = [number, number];

function mix([x, y]: Point, [u, v]: Point, amount: number): Point {
  return [x + (u - x) * amount, y + (v - y) * amount];
}

function phase(time: number, start: number, end: number) {
  return easeInOut(Math.max(0, Math.min(1, (time - start) / (end - start))));
}

// Arrow bases along the Channel in marqueur-perso-france.webp, in the 673 × 650 map viewBox.
const channel: Point[] = [
  [12, 186], [26, 178], [40, 171], [55, 166], [71, 163], [87, 162], [103, 161],
  [118, 157], [130, 148], [141, 137], [153, 126], [168, 120], [184, 118],
  [200, 117], [215, 116], [231, 114], [246, 109], [259, 101], [271, 90],
  [281, 78], [290, 64], [298, 52], [307, 38], [317, 25], [328, 14], [342, 7],
];
const markerDuration = 10.4;

function markerFrame(progress: number) {
  const t = progress * markerDuration;
  const step = (a: number, b: number) => phase(t, a, b);
  const dock = step(3.1, 4);
  const drag = step(4.35, 5.35);
  const center = mix([336 - 179 * dock, 325], [153, 150], drag);
  const size = 1 - 0.5 * dock + 0.12 * drag;
  const west = step(5.85, 6.55);
  const east = step(7.05, 7.95);
  const left = mix([center[0] - 120 * size, center[1]], channel[0], west);
  const right = mix([center[0] + 120 * size, center[1]], channel[25], east);
  const bendWest = step(8.35, 8.95);
  const bendEast = step(9.3, 9.95);
  const points = channel.map((target, i) => {
    const bend = bendWest + (bendEast - bendWest) * phase(i, 7, 15);
    return mix(mix(left, right, i / 25), target, bend);
  });

  // Use the very same coordinates for each grip, the curve and the tip of the cursor.
  const pen = mix(left, right, step(0.35, 1.3));
  const height = 46 * size;
  const repeat = step(2.15, 3);
  const arrowTip: Point = [left[0] + 240 * repeat, left[1] - height * step(1.7, 2.15)];
  let cursor: Point;
  if (t < 1.3) cursor = mix([169, 383], pen, step(0, 0.35));
  else if (t < 1.7) cursor = mix(right, left, step(1.3, 1.7));
  else if (t < 3) cursor = arrowTip;
  else if (t < 5.35) cursor = mix([right[0], right[1] - height], center, step(3, 4.25));
  else if (t < 6.55) cursor = mix(center, left, step(5.35, 5.8));
  else if (t < 7.95) cursor = mix(left, right, step(6.55, 7));
  else if (t < 8.95) cursor = mix(right, points[5], step(7.95, 8.32));
  else cursor = mix(mix(points[5], points[16], step(8.95, 9.27)), [312, 145], step(9.95, 10.4));

  // Extend the stroke beyond the visible handles where it crosses the map edges.
  const start = mix(left, [-16, 201], step(6.55, 6.78));
  const end = mix(pen, [382, -4], step(7.95, 8.18));
  let line = `M${start}L${pen}`;
  if (t >= 1.3) {
    line = `M${start}`;
    points.forEach((point, i) => {
      line += `Q${point} ${mix(point, points[i + 1] ?? end, 0.5)}`;
    });
    line += `L${end}`;
  }

  // As the line stretches, insert more arrows and rotate each along its local normal.
  const count = 6 + 6 * west + 13 * east;
  let arrows = "";
  const visible = count * repeat;
  for (let i = 0; i <= Math.ceil(visible); i++) {
    const growth = i === 0 ? step(1.7, 2.15) : Math.min(1, (visible - i + 1) * 3);
    if (growth <= 0) continue;
    const position = Math.min(i, visible) / count * 25;
    const index = Math.floor(position);
    const anchor = mix(points[index], points[index + 1] ?? right, position - index);
    const [x0, y0] = points[index - 1] ?? left;
    const [x1, y1] = points[index + 1] ?? right;
    const unit = size * growth / Math.hypot(x1 - x0, y1 - y0);
    const dx = (x1 - x0) * unit;
    const dy = (y1 - y0) * unit;
    const at = (u: number, v: number) => `${anchor[0] + dx * u + dy * v} ${anchor[1] + dy * u - dx * v}`;
    arrows += `M${at(-1.6, 0)}L${at(1.6, 0)}L${at(1.6, 26)}L${at(12, 26)}L${at(0, 46)}L${at(-12, 26)}L${at(-1.6, 26)}Z`;
  }
  return { cursor, line, arrows, size, grips: [left, right, points[5], points[16]] };
}

function CustomMarker({ playback, fade }: Playback) {
  const { messages: { home } } = useLanguage();
  const grid = useId();
  const time = useTransform(playback, p => p * markerDuration);
  const frame = useTransform(playback, markerFrame);
  const panelX = useTransform(time, [3.1, 4, 4.55, 5.45], [0, -179, -179, -590], { ease: easeInOut });
  const panelScale = useTransform(time, [3.1, 4], [1, 0.5], { ease: easeInOut });
  const panelOpacity = useTransform(time, [4.6, 5.4], [1, 0]);
  const line = useTransform(frame, f => f.line);
  const arrows = useTransform(frame, f => f.arrows || "M0 0");
  const width = useTransform(frame, f => f.size * 6.6);
  const pointerX = useTransform(frame, f => f.cursor[0]);
  const pointerY = useTransform(frame, f => f.cursor[1]);
  const presses = [[0.35, 1.3], [1.7, 3], [4.35, 5.35], [5.85, 6.55], [7.05, 7.95], [8.35, 8.95], [9.3, 9.95]];
  const pointerScale = useTransform(time, presses.flatMap(([a, b]) => [a - 0.08, a, b, b + 0.08]),
    presses.flatMap(() => [1, 0.78, 0.78, 1]));
  const pointerOpacity = useTransform(time, [0, 0.2, 10, 10.35], [0, 1, 1, 0]);
  const handles = useTransform(time, [5.25, 5.5, 9.95, 10.25], [0, 1, 1, 0]);
  const grips = useTransform(frame, f => f.grips.map(([x, y]) =>
    `M${x - 6} ${y}a6 6 0 1 0 12 0a6 6 0 1 0 -12 0`).join(""));

  return (
    <>
      <Image src={`${HOME_ASSETS}/trait-fleche-style.webp`} alt={home.markerAlt}
        fill sizes="(max-width: 760px) 94vw, 680px" quality={92} />
      <motion.svg className={styles.franceOverlay} viewBox="0 0 673 650" aria-hidden="true" style={{ opacity: fade }}>
        <pattern id={grid} width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M0 24V0H24" fill="none" stroke="#d8e2df" strokeWidth="1.5" />
        </pattern>
        <motion.g style={{ x: panelX, scale: panelScale, opacity: panelOpacity, transformBox: "view-box", originX: "336px", originY: "325px" }}>
          <rect x="36" y="91" width="600" height="478" rx="18" fill="#162e29" opacity=".14" />
          <rect x="36" y="78" width="600" height="478" rx="18" fill="#fff" stroke="#becbc5" />
          <rect x="57" y="152" width="558" height="347" rx="6" fill="#f7faf8" />
          <rect x="57" y="152" width="558" height="347" rx="6" fill={`url(#${grid})`} />
          <path d="M336 152V499M57 325H615" stroke="#9bb6af" strokeDasharray="5 6" />
          <text x="64" y="124" fontSize="23" fontWeight="700" fill="#1b3733">{home.markerEditor}</text>
          <path d="M576 111H608M592 95V127" stroke="#31665e" strokeWidth="3" strokeLinecap="round" />
          <circle cx="78" cy="527" r="11" fill="#102536" />
          <path d="M111 527H157" stroke="#102536" strokeWidth="5" strokeLinecap="round" />
          <path d="M539 527H601" stroke="#a3bab3" strokeWidth="3" strokeLinecap="round" />
          <circle cx="575" cy="527" r="7" fill="#31665e" />
        </motion.g>
        <motion.path d={line} stroke="black" strokeWidth={width} strokeLinecap="round" fill="none" />
        <motion.path d={arrows} fill="black" />
        <motion.path d={grips} stroke="#197b70" fill="white" strokeWidth="2.5" style={{ opacity: handles }} />
        <MapPointer x={pointerX} y={pointerY} scale={pointerScale} opacity={pointerOpacity} />
      </motion.svg>
      <MapCredit kind="osm" />
    </>
  );
}

function Region({ path, index, playback }: { path: string; index: number; playback: MotionValue<number> }) {
  const start = 0.3 + index * 0.019;
  const length = useTransform(playback, [start, start + 0.24], [0, 1], { ease: easeInOut });
  const colorAt = 0.64 + index * 0.018;
  const fill = useTransform(playback, [colorAt, colorAt + 0.12], ["#ffffff", ["#a6d9cd", "#436f77", "#f2cb82", "#c5cfed", "#65a99e"][index % 5]]);
  const opacity = useTransform(playback, [start, start + 0.08], [0, 1]);

  return (
    <motion.path d={path} fillRule="evenodd" stroke="#264646" strokeWidth="0.45" strokeLinejoin="round"
      style={{ pathLength: length, opacity, fill }} />
  );
}

function GeoJsonImport({ playback, fade }: Playback) {
  const { messages: { home } } = useLanguage();
  const [regions, setRegions] = useState<string[]>([]);
  const grid = useId();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/basemap-france-regions-preview.svg", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Contours des régions indisponibles");
        return response.text();
      })
      .then((source) => {
        const svg = new DOMParser().parseFromString(source, "image/svg+xml");
        setRegions(Array.from(svg.querySelectorAll("path"), (path) => path.getAttribute("d") ?? ""));
      })
      .catch(() => {
        if (!controller.signal.aborted) setRegions([]);
      });
    return () => controller.abort();
  }, []);

  const x = useTransform(playback, [0.06, 0.22], [28, 196], { ease: easeInOut });
  const y = useTransform(playback, [0.06, 0.22], [65, 284], { ease: easeInOut });
  const scale = useTransform(playback, [0.06, 0.09, 0.22, 0.32], [1, 1.06, 1, 0.65]);
  const opacity = useTransform(playback, [0.22, 0.32], [1, 0]);
  const pointerX = useTransform(x, (left) => left + 188);
  const pointerY = useTransform(y, (top) => top + 44);
  const pointerScale = useTransform(playback, [0, 0.07, 0.22, 0.26], [1, 0.8, 0.8, 1]);
  const ring = useTransform(playback, [0.22, 0.36], [0, 110]);
  const ringOpacity = useTransform(playback, [0.22, 0.36], [1, 0]);
  return (
    <>
      <svg className={styles.franceOverlay} viewBox="0 0 673 650" aria-hidden="true">
        <pattern id={grid} width="36" height="36" patternUnits="userSpaceOnUse">
          <path d="M0 36V0H36" stroke="#d7e3de" fill="none" strokeWidth="1.5" />
        </pattern>
        <rect width="673" height="650" fill="#f3f7f4" />
        <rect width="673" height="650" fill={`url(#${grid})`} />
        <motion.g style={{ opacity: fade }}>
          <g transform="translate(-152 17) scale(5.9)">
            {regions.map((path, index) => <Region key={index} index={index} path={path} playback={playback} />)}
          </g>
          <motion.circle cx="336" cy="325" fill="none" stroke="#2d8e78" strokeWidth="3" r={ring} style={{ opacity: ringOpacity }} />
          <motion.g style={{ x, y, scale, opacity, transformOrigin: "140px 40px" }}>
            <rect width="280" height="82" rx="14" fill="#fff" stroke="#acc9c2" strokeWidth="2" />
            <path d="M23 18H48L63 33V64H23ZM48 18V33H63" fill="#e1f3ea" stroke="#206757" strokeWidth="3" />
            <path d="M32 44H54M32 53H47" stroke="#206757" strokeWidth="3" strokeLinecap="round" />
            <text x="79" y="49" fontSize="21" fontWeight="650" fill="#16342e">{home.regions}</text>
          </motion.g>
          <MapPointer x={pointerX} y={pointerY} scale={pointerScale} opacity={opacity} />
        </motion.g>
      </svg>
      <small className={styles.credit}>
        <a href="https://github.com/gregoiredavid/france-geojson">IGN Admin Express COG · france-geojson</a>
      </small>
    </>
  );
}

// Pixel coordinates in encart-limoges.webp. The connector ends at the source
// on the main map, not at the centre of the inset in the top right.
const mapWidth = 6032;
const mapHeight = 5824;
const source: Point = [2780, 3480];
const crop = { x: 3775, width: 2257, height: 1570 };
const insetDuration = 6.2;

function MapInset({ playback, fade }: Playback) {
  const { messages: { home } } = useLanguage();
  const mask = useId();
  const time = useTransform(playback, p => p * insetDuration);
  const camera = useTransform(time, [0.12, 1.35, 2.55, 3.75], [0, 1, 1, 0], { ease: easeInOut });
  const scale = useTransform(camera, p => 12 ** p);
  const originX = source[0] / mapWidth * 100;
  const originY = source[1] / mapHeight * 100;
  const x = useTransform(camera, p => `${(50 - originX) * p}%`);
  const y = useTransform(camera, p => `${(50 - originY) * p}%`);
  const shade = useTransform(camera, [0.35, 1], [0, 0.62]);
  const focus = useTransform(time, [0, 0.14, 0.72, 0.94], [0, 1, 1, 0]);
  const focusRadius = useTransform(camera, [0, 1], [88, 800]);

  // Once captured, the detail stays in screen space while the country zooms back out.
  const destination: Point = [crop.x + crop.width / 2, crop.height / 2];
  const center: Point = [mapWidth / 2, mapHeight / 2];
  const position = useTransform(time, t => mix(mix(source, center, phase(t, 0.12, 1.35)), destination, phase(t, 3.7, 4.92)));
  const detailX = useTransform(position, point => point[0]);
  const detailY = useTransform(position, point => point[1]);
  const detailScale = useTransform(time, [0.7, 1.35, 2.35, 2.52, 2.75, 3.7, 4.92],
    [0.25, 2.38, 2.38, 2.3, 2.38, 2.38, 1], { ease: easeInOut });
  const detailOpacity = useTransform(time, [0.74, 1.14], [0, 1]);
  const frame = useTransform(time, [1.35, 2.18], [0, 1], { ease: easeInOut });
  const flash = useTransform(time, [2.26, 2.35, 2.62], [0, 0.82, 0]);
  const corners = useTransform(time, [1.22, 1.45, 2.41, 2.72], [0, 1, 1, 0]);
  const link = useTransform(time, [4.96, 5.94], [0, 1], { ease: easeInOut });
  const connector = `M4290 ${crop.height}L${source}`;

  return (
    <>
      <motion.div className={styles.insetCamera} style={{ x, y, scale, transformOrigin: `${originX}% ${originY}%` }}>
        <div className={styles.insetBase}>
          <Image src={`${HOME_ASSETS}/zones-styles.webp`} alt={home.france} fill quality={92}
            sizes="(max-width: 760px) 140vw, 1440px" />
        </div>
      </motion.div>
      <motion.svg className={styles.franceOverlay} viewBox={`0 0 ${mapWidth} ${mapHeight}`}
        role="img" aria-label={home.insetAlt} style={{ opacity: fade }}>
        <motion.rect width={mapWidth} height={mapHeight} fill="#102536" style={{ opacity: shade }} />
        <motion.circle cx={detailX} cy={detailY} r={focusRadius} fill="none" stroke="#fff"
          strokeWidth="28" style={{ opacity: focus }} />
        <mask id={mask}>
          <motion.path d={connector} fill="none" stroke="white" strokeWidth="56" style={{ pathLength: link }} />
        </mask>
        <path d={connector} fill="none" stroke="#334155" strokeWidth="28" strokeDasharray="84 56" mask={`url(#${mask})`} />
        <motion.g style={{ x: detailX, y: detailY, scale: detailScale, opacity: detailOpacity,
          transformBox: "view-box", originX: 0, originY: 0 }}>
          <g transform={`translate(${-crop.width / 2} ${-crop.height / 2})`}>
            <svg width={crop.width} height={crop.height} viewBox={`${crop.x} 0 ${crop.width} ${crop.height}`} overflow="hidden">
              <image href={`${HOME_ASSETS}/encart-limoges.webp`} width={mapWidth} height={mapHeight} />
              <rect x={crop.x + 22} y="22" width={crop.width - 44} height="142" fill="white" />
              <text x={crop.x + crop.width / 2} y="130" textAnchor="middle"
                fontSize="118" fontWeight="800" fill="#0f172a">{home.insetLocation}</text>
            </svg>
            <motion.rect x="10" y="10" width={crop.width - 20} height={crop.height - 20} fill="none"
              stroke="#fff" strokeWidth="14" style={{ pathLength: frame, opacity: corners }} />
            <motion.path d="M-34 138V-34H138M2119 -34H2291V138M2291 1432V1604H2119M138 1604H-34V1432"
              stroke="white" strokeWidth="25" fill="none" style={{ opacity: corners }} />
            <motion.rect width={crop.width} height={crop.height} fill="white" style={{ opacity: flash }} />
          </g>
        </motion.g>
      </motion.svg>
      <MapCredit kind="osm" />
    </>
  );
}

const demonstrations = {
  symbole: {
    layout: "framed", duration: markerDuration, Content: CustomMarker,
  },
  geojson: {
    layout: "reverse", duration: 6, Content: GeoJsonImport,
  },
  encart: {
    layout: "wide", duration: insetDuration, Content: MapInset,
  },
};

export function MapDemonstration({ id }: { id: keyof typeof demonstrations }) {
  const { messages: { home } } = useLanguage();
  const host = useRef<HTMLElement>(null);
  const { layout, duration, Content } = demonstrations[id];
  const copy = {
    symbole: [home.customTitle, home.customIntro],
    geojson: [home.geojsonTitle, home.geojsonIntro],
    encart: [home.insetsTitle, home.insetsIntro],
  };
  const [title, description] = copy[id];
  const { progress, reduced, fade } = useScenePlayback(host, duration);
  const completed = useMotionValue(1);

  return (
    <article ref={host} id={`etape-${id}`}>
      <div className={styles.scene} data-layout={layout} data-scene={id}>
        <div className={styles.sceneCopy}>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        <div className={styles.sceneDemo}>
          <div className={styles.stage}>
            <Content playback={reduced ? completed : progress} fade={fade} />
          </div>
        </div>
      </div>
    </article>
  );
}
