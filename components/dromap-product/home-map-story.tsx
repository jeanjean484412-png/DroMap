"use client";

import Image, { getImageProps } from "next/image";
import {
  easeInOut, motion, useInView, useMotionValue, useMotionValueEvent, type MotionValue, useTransform,
} from "framer-motion";
import { useId, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import { DROMAP_CSS_FONT_FAMILY } from "@/lib/dromap/font-family";
import { BuildingImport } from "./home-buildings";
import { ExportPreview, LegendPreview } from "./home-map-output";
import { useHomeReducedMotion, useScenePlayback } from "./home-scene-playback";
import { MapDemonstration, MapPointer } from "./home-map-demonstrations";
import { groupMarkerSymbols, MarkerSymbolLibraryGrid } from "@/editor/marker-symbol-library";
import { useMarkerSymbolCatalog } from "@/editor/use-marker-symbol-catalog";
import { HOME_ASSETS, HomeBasemapGallery, MapCredit } from "./home-map-galleries";
import styles from "./home-page.module.css";

const scenes = [
  {
    id: "batiments",
    title: "Faites ressortir des bâtiments",
    description: "Importez les contours des bâtiments et sélectionnez ceux que vous souhaitez afficher sur la carte. Donnez-leur ensuite l’apparence de votre choix.",
    layout: "reverse", duration: 10.4, Content: BuildingImport,
  },
  {
    id: "legende",
    title: "La légende est déjà presque prête",
    description: "La légende est déjà là. Il suffit de l’adapter à vos envies en la personnalisant à votre guise.",
    layout: "framed", duration: 12.9, Content: LegendPreview,
  },
  {
    id: "export",
    title: "Exportez votre carte",
    description: "Retrouvez votre carte prête à partager et choisissez le format d’export adapté à votre usage.",
    layout: "standard", duration: 6.2, Content: ExportPreview,
  },
];

const markerCategories = ["basic", "settlement", "transport", "economy", "energy", "environment", "society", "risk"] as const;

function scrollMarkerGrid(viewport: HTMLDivElement | null, progress: number) {
  if (!viewport) return;
  viewport.scrollTop = progress * Math.max(0, viewport.scrollHeight - viewport.clientHeight);
}

function MarkerLibrary({ playback, progress }: { playback: MotionValue<number>; progress: MotionValue<number> }) {
  const x = useTransform(playback, [0, 0.12], ["0%", "-110%"], { ease: easeInOut });
  const viewport = useRef<HTMLDivElement>(null);
  const catalog = useMarkerSymbolCatalog(true);
  const groups = useMemo(() => {
    const options = catalog?.MAIN_MARKER_LIBRARY_SYMBOLS ?? [];
    const sample = markerCategories.flatMap((id) => options.filter((option) => option.categoryId === id).slice(0, 12));
    return groupMarkerSymbols(sample, false);
  }, [catalog]);

  useLayoutEffect(() => scrollMarkerGrid(viewport.current, progress.get()), [groups, progress]);
  useMotionValueEvent(progress, "change", (value) => scrollMarkerGrid(viewport.current, value));

  return (
    <motion.div inert className={styles.markerLibrary} style={{ x }}>
      <strong>Bibliothèque de marqueurs</strong>
      <div ref={viewport} className={styles.markerLibraryScroll}>
        <MarkerSymbolLibraryGrid groups={groups} onSelect={() => {}} defaultStrokeWidth={7} />
      </div>
    </motion.div>
  );
}


function WorkspaceScene() {
  const host = useRef<HTMLElement>(null);
  const { progress, reduced, fade } = useScenePlayback(host, 2.8);
  const outline = useTransform(progress, [0, 0.46], [0, 1], { ease: easeInOut });
  // The initial overscan keeps the map edge outside the viewport during the pan.
  const zoom = useTransform(progress, [0.46, 1], [1.18, 1.52], { ease: easeInOut });
  const scale = useTransform(() => 1.18 + (zoom.get() - 1.18) * fade.get());
  const pan = useTransform(progress, [0.46, 1], [-8, 0], { ease: easeInOut });
  const x = useTransform(() => `${-8 + (pan.get() + 8) * fade.get()}%`);
  const shade = useTransform(progress, [0.46, 1], [0, 0.62], { ease: easeInOut });

  // Both the outline and its opening use the same coordinates on the original map.
  const selection = "M328 78H572V322H328Z";

  return (
    <article ref={host} id="etape-cadrage">
      <div className={styles.scene} data-layout="wide" data-scene="cadrage">
        <div className={styles.sceneCopy}>
          <h3>Cadrez votre espace de travail</h3>
          <p>Sélectionnez une zone dans laquelle travailler.</p>
        </div>
        <div className={styles.sceneDemo}>
          <div className={styles.stage}>
            <motion.div className={styles.workspaceMap} style={{ scale: reduced ? 1.52 : scale, x: reduced ? 0 : x }}>
              <Image src={`${HOME_ASSETS}/france-cadrage.webp`} alt="Carte de l’Europe avec une zone de travail centrée sur la France"
                fill sizes="(max-width: 760px) 140vw, 1920px" quality={92} />
              <motion.svg viewBox="0 0 900 400" aria-hidden="true" style={{ opacity: fade }}>
                <motion.path d={`M0 0H900V400H0Z ${selection}`} fillRule="evenodd"
                  fill="#121a1e" style={{ opacity: reduced ? 0.62 : shade }} />
                <motion.path d={selection} fill="none" stroke="#154d48" strokeWidth="2"
                  vectorEffect="non-scaling-stroke" style={{ pathLength: reduced ? 1 : outline }} />
              </motion.svg>
            </motion.div>
            <MapCredit kind="osm" />
          </div>
        </div>
      </div>
    </article>
  );
}

// Coordinates are in the same 673 × 687 viewBox as the unlabelled France basemap.
const cities = [
  { name: "Paris", x: 361, y: 203, radius: 22, click: 0.21 },
  { name: "Toulouse", x: 317, y: 578, radius: 17, click: 0.38 },
  { name: "Marseille", x: 510, y: 600, radius: 17, click: 0.55 },
  { name: "Lyon", x: 483, y: 429, radius: 13, click: 0.72 },
  { name: "Nice", x: 604, y: 570, radius: 13, click: 0.89 },
];

function CityMarker({ city, playback }: { city: typeof cities[number]; playback: MotionValue<number> }) {
  const { x, y, radius, click } = city;
  const scale = useTransform(playback, [click, click + 0.035, click + 0.065], [0, 1.15, 1]);
  const ring = useTransform(playback, [click, click + 0.08], [0, radius + 24]);
  const opacity = useTransform(playback, [click, click + 0.08], [0.8, 0]);

  return (
    <g transform={`translate(${x} ${y})`}>
      <motion.circle fill="none" stroke="#dc3f3d" strokeWidth="3" r={ring} style={{ opacity }} />
      <motion.g style={{ scale, transformOrigin: "0px 0px" }}>
        <circle r={radius} fill="#dc3f3d" />
        <text y={-radius - 7} textAnchor="middle" fontSize="16" fontWeight="700"
          fill="#101c2b" stroke="white" strokeWidth="3" paintOrder="stroke">{city.name}</text>
      </motion.g>
    </g>
  );
}

function DemoCursor({ playback }: { playback: MotionValue<number> }) {
  const stops = [0.1, ...cities.flatMap(({ click }) => [click - 0.025, click + 0.035]), 1];
  const x = useTransform(playback, stops, [255, ...cities.flatMap((city) => [city.x, city.x]), 650], { ease: easeInOut });
  const y = useTransform(playback, stops, [250, ...cities.flatMap((city) => [city.y, city.y]), 638], { ease: easeInOut });
  const scale = useTransform(playback, cities.flatMap(({ click }) => [click - 0.02, click, click + 0.03]),
    cities.flatMap(() => [1, 0.75, 1]));
  const opacity = useTransform(playback, [0.09, 0.13, 0.94, 1], [0, 1, 1, 0]);

  return <MapPointer x={x} y={y} scale={scale} opacity={opacity} />;
}

// The two elements alternate, with three changes each after the initial drawing.
function useStyleChanges(playback: MotionValue<number>, first: boolean) {
  const starts = first ? [0.36, 0.56, 0.76] : [0.46, 0.66, 0.86];
  const times = starts.flatMap((start) => [start, start + 0.09]);
  const style = useTransform(playback, times, [0, 1, 1, 2, 2, 3], { ease: easeInOut });
  const final = useTransform(style, [2, 3], [0, 1]);
  const preview = useTransform(final, (value) => 1 - value);
  return { style, final, preview };
}

// Reveal only the edited area of the supplied export, on the same 673 × 650 map.
function FinalDetail({ source, clip, opacity }: {
  source: string; clip: string; opacity: MotionValue<number>;
}) {
  const id = useId();
  const { props } = getImageProps({
    src: `${HOME_ASSETS}/${source}`, width: 640, height: 618, quality: 92, alt: "",
  });
  return (
    <>
      <clipPath id={id}><path d={clip} /></clipPath>
      <motion.image href={props.src} width="673" height="650" clipPath={`url(#${id})`} style={{ opacity }} />
    </>
  );
}

function DrawnStroke({ playback, arrow }: { playback: MotionValue<number>; arrow: boolean }) {
  const maskId = useId();
  const path = arrow ? "M513 534Q567 332 410 216" : "M316.5 546.8L506 569.3";
  const length = useTransform(playback, arrow ? [0.16, 0.35] : [0.02, 0.15], [0, 1], { ease: easeInOut });
  const head = useTransform(playback, [0.32, 0.36], [0, 1]);
  const { style, final, preview } = useStyleChanges(playback, !arrow);
  const color = useTransform(style, [0, 1, 2, 3], arrow
    ? ["#101827", "#6366f1", "#e25337", "#06b6d4"]
    : ["#101827", "#101827", "#198a75", "#efc84c"]);
  const width = useTransform(style, [0, 1, 2, 3], arrow ? [4, 4, 7, 10] : [4, 7, 10, 15]);
  const dash = useTransform(style, [0, 1, 2, 3], arrow
    ? ["19 0", "12 9", "26 12", "0.1 30"]
    : ["16 0", "0.1 16", "22 12", "16 0"]);
  const clip = arrow
    ? "M380 190L450 206L531 350L548 458L553 510L510 543L490 483L510 429L493 358L442 273L390 244Z"
    : "M298 524L524 550L524 590L298 564Z";

  return (
    <>
      <mask id={maskId}>
        <motion.path d={path} fill="none" stroke="white" strokeWidth="18" style={{ pathLength: length }} />
      </mask>
      <motion.g style={{ opacity: preview }}>
        <motion.path d={path} fill="none" strokeLinecap="round" mask={`url(#${maskId})`}
          style={{ stroke: color, strokeWidth: width, strokeDasharray: dash }} />
        {arrow && (
          <g transform="translate(393 202)">
            <motion.path d="M0 0L30 9L15 27Z" style={{ fill: color, scale: head, transformOrigin: "0px 0px" }} />
          </g>
        )}
      </motion.g>
      <FinalDetail source="TraitsAjout.webp" clip={clip} opacity={final} />
    </>
  );
}

function DrawnZone({ playback, coastal }: { playback: MotionValue<number>; coastal: boolean }) {
  const patternId = useId();
  const maskId = useId();
  const path = coastal
    ? "M47 264C95 288 138 299 155 359S124 424 87 382Q52 336 36 290Q31 267 47 264Z"
    : "M308 283L380 279L469 341L382 462L274 398Z";
  const length = useTransform(playback, coastal ? [0.02, 0.15] : [0.16, 0.31], [0, 1], { ease: easeInOut });
  const fillOpacity = useTransform(playback, coastal ? [0.12, 0.16] : [0.3, 0.35], [0, 1]);
  const { style, final, preview } = useStyleChanges(playback, coastal);
  const fill = useTransform(style, [0, 1, 2, 3], coastal
    ? ["#82c0d7", "#d0dffe", "#f7b264", "#a855f7"]
    : ["#49cd813f", "#34393350", "#55b9b378", "#34393350"]);
  const width = useTransform(style, [0, 1, 2, 3], [3, 3, 5, 0]);
  const dash = useTransform(style, [0, 1, 2], ["16 0", "14 9", "1 10"]);
  const texture = useTransform(style, [0, 1, 2], [0, 1, 0]);

  return (
    <>
      <pattern id={patternId} width="16" height="16" patternUnits="userSpaceOnUse">
        {coastal ? <circle cx="8" cy="8" r="2.5" fill="#dc3f3d" /> :
          <path d="M0 16L16 0" stroke="#87320f" strokeWidth="3" />}
      </pattern>
      <mask id={maskId}>
        <motion.path d={path} fill="none" stroke="white" strokeWidth="10" style={{ pathLength: length }} />
      </mask>
      <motion.g style={{ opacity: preview }}>
        <motion.path d={path} style={{ fill, opacity: fillOpacity }} />
        <motion.path d={path} fill={`url(#${patternId})`} style={{ opacity: texture }} />
        <motion.path d={path} fill="none" stroke="#101827" strokeLinejoin="round" strokeLinecap="round"
          mask={`url(#${maskId})`} style={{ strokeWidth: width, strokeDasharray: dash }} />
      </motion.g>
      <FinalDetail source="ZonesAjout.webp" opacity={final}
        clip={coastal ? "M21 250H172V425H21Z" : "M260 265H477V475H260Z"} />
    </>
  );
}

function AnimatedMapScene({ zones = false }: { zones?: boolean }) {
  const host = useRef<HTMLElement>(null);
  const { progress, reduced, fade } = useScenePlayback(host, 6.4);
  const completed = useMotionValue(1);
  const playback = reduced ? completed : progress;
  const id = zones ? "zones" : "traces";

  return (
    <article ref={host} id={`etape-${id}`}>
      <div className={styles.scene} data-layout={zones ? "reverse" : undefined} data-scene={id}>
        <div className={styles.sceneCopy}>
          <h3>{zones ? "Dessinez vos zones" : "Tracez et personnalisez"}</h3>
          <p>{zones
            ? "Délimitez une zone libre ou précise, puis faites ressortir chaque surface avec ses propres couleurs, points ou hachures."
            : "Dessinez un trait ou une flèche, puis modifiez son style et sa couleur sur la carte."}</p>
        </div>
        <div className={styles.sceneDemo}>
          <div className={styles.stage}>
            <Image src={`${HOME_ASSETS}/${zones ? "marqueur-perso-france" : "france-marqueur-3"}.webp`}
              alt="Carte de France" fill sizes="(max-width: 760px) 94vw, 600px" quality={92} />
            <motion.svg className={styles.franceOverlay} viewBox="0 0 673 650" aria-hidden="true" style={{ opacity: fade }}>
              {zones ? <>
                <DrawnZone playback={playback} coastal />
                <DrawnZone playback={playback} coastal={false} />
              </> : <>
                <DrawnStroke playback={playback} arrow={false} />
                <DrawnStroke playback={playback} arrow />
                <circle cx="316.5" cy="546.8" r="17.8" fill="#dc3f3d" />
                <circle cx="506" cy="569.3" r="17.8" fill="#dc3f3d" />
              </>}
            </motion.svg>
            <MapCredit kind="osm" />
          </div>
        </div>
      </div>
    </article>
  );
}

function FranceMap({ playback, libraryProgress, fade }: {
  playback: MotionValue<number>; libraryProgress: MotionValue<number>; fade: MotionValue<number>;
}) {
  return (
    <div className={styles.sceneDemo}>
      <div className={styles.stage}>
        <Image src={`${HOME_ASSETS}/fond-classique-sans-ecritures.webp`} alt="Carte de France"
          fill sizes="(max-width: 760px) 94vw, 600px" quality={92} />
        <motion.svg className={styles.franceOverlay} viewBox="0 0 673 687" aria-hidden="true" style={{ opacity: fade }}>
          {cities.map((city) => <CityMarker key={city.name} city={city} playback={playback} />)}
          <DemoCursor playback={playback} />
        </motion.svg>
        <MapCredit kind="osm" />
        <MarkerLibrary playback={playback} progress={libraryProgress} />
      </div>
    </div>
  );
}

function MarkerScene() {
  const host = useRef<HTMLElement>(null);
  const { progress, reduced, fade, library } = useScenePlayback(host, 4.2, true);
  const placed = useMotionValue(1);
  return (
    <article ref={host} id="etape-marqueurs" className={styles.sceneTrack}
      style={{ "--scene-steps": reduced ? 0 : 5 } as CSSProperties}>
      <div className={styles.scene} data-layout="reverse" data-scene="marqueurs">
        <div className={styles.sceneCopy}>
          <h3>Posez des marqueurs</h3>
          <p>Choisissez un symbole dans la bibliothèque DroMap, puis ajoutez vos repères sur la carte.</p>
        </div>
        <FranceMap playback={reduced ? placed : progress} libraryProgress={library} fade={fade} />
      </div>
    </article>
  );
}

function MapScene({ scene }: { scene: typeof scenes[number] }) {
  const host = useRef<HTMLElement>(null);
  const { id, title, description, layout, Content, duration } = scene;
  const { progress, reduced, fade } = useScenePlayback(host, duration);
  const time = useTransform(progress, value => value * duration);
  const completed = useMotionValue(duration);
  return (
    <article ref={host} id={`etape-${id}`}>
      <div className={styles.scene} data-layout={layout} data-scene={id}>
        <div className={styles.sceneCopy}>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        <div className={styles.sceneDemo}>
          <div className={styles.stage} inert>
            <motion.svg className={styles.franceOverlay} aria-hidden="true" style={{ opacity: fade, fontFamily: DROMAP_CSS_FONT_FAMILY }}
              viewBox={id === "batiments" ? "0 0 990 620" : "0 0 1000 700"}>
              <Content time={reduced ? completed : time} />
            </motion.svg>
          </div>
          <div className={styles.outputCredits}>
            <MapCredit kind="osm" />
            <small>© IGN · BD TOPO® · © Overture Maps Foundation</small>
          </div>
        </div>
      </div>
    </article>
  );
}

export function HomeMapStory() {
  const heading = useRef<HTMLDivElement>(null);
  const visible = useInView(heading);
  const reduced = useHomeReducedMotion();

  return (
    <section className={styles.story} aria-labelledby="home-story-title">
      <div ref={heading} className={styles.storyHeading}>
        <h2 id="home-story-title">Les fonctionnalités principales de DroMap</h2>
        <a href="#etape-cadrage" className={styles.storyArrow} aria-label="Découvrir les fonctionnalités de DroMap">
          <motion.svg
            width="36" height="36" viewBox="0 0 36 36" fill="none" stroke="currentColor"
            strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
            animate={visible && !reduced ? { y: [0, 7, 0] } : { y: 0 }}
            transition={visible && !reduced ? { duration: 1.15, repeat: Infinity, repeatDelay: 0.6 } : { duration: 0 }}
          >
            <path d="M18 5v25m-11-11 11 11 11-11" />
          </motion.svg>
        </a>
      </div>
      <WorkspaceScene />
      <HomeBasemapGallery />
      <MarkerScene />
      <AnimatedMapScene />
      <MapDemonstration id="symbole" />
      <AnimatedMapScene zones />
      <MapDemonstration id="geojson" />
      <MapDemonstration id="encart" />
      {scenes.map((scene) => <MapScene key={scene.id} scene={scene} />)}
    </section>
  );
}
