import { useLanguage } from "./language-provider";
import { easeInOut, motion, useInView, useMotionValue, useTransform, type MotionValue } from "framer-motion";
import dynamic from "next/dynamic";
import { useRef } from "react";
import { RenderButton } from "@/editor/editor-action-buttons";
import { HOME_ASSETS } from "./home-map-galleries";
import { MapPointer } from "./home-map-demonstrations";

type SceneTime = { time: MotionValue<number> };
const origin = { transformBox: "view-box", originX: 0, originY: 0 } as const;
const ease = { ease: easeInOut };

// Editor, legend on the right, bottom, over the map, then left.
const positions = [0.95, 1.85, 6.7, 7.65, 8.55, 9.5, 10.35, 11.35];

const EditorLegend = dynamic(() => import("./home-editor-legend"), { ssr: false });

function Legend({ time }: SceneTime) {
  const panel = useRef<SVGForeignObjectElement>(null);
  const nearby = useInView(panel, { margin: "900px 0px", once: true });
  const opacity = useTransform(time, [1.32, 1.87], [0, 1]);
  const x = useTransform(time, positions, [805, 662, 662, 8, 8, 171, 171, 2], ease);
  const y = useTransform(time, positions, [40, 40, 40, 405, 405, 300, 300, 40], ease);
  const scale = useTransform(time, positions, [0.8, 0.8, 0.8, 0.8, 0.8, 0.62, 0.62, 0.8], ease);
  return (
    <motion.g style={{ x, y, opacity, scale, ...origin }}>
      <foreignObject ref={panel} width="1230" height="780" overflow="visible">
        {nearby && <EditorLegend time={time} />}
      </foreignObject>
    </motion.g>
  );
}

function Composition({ time }: SceneTime) {
  const { messages: { home } } = useLanguage();
  const x = useTransform(time, positions, [194, 18, 18, 302, 302, 157, 157, 342], ease);
  const y = useTransform(time, positions, [92, 40, 40, 12, 12, 19, 19, 40], ease);
  const scale = useTransform(time, positions, [0.955, 1, 1, 0.62, 0.62, 1.07, 1.07, 1], ease);
  const insetX = useTransform(time, [11.45, 12.22], [374, 350], ease);
  const insetY = useTransform(time, [11.45, 12.22], [0, -30], ease);
  const linkX = useTransform(insetX, value => value + 56);
  const linkY = useTransform(insetY, value => value + 166);
  return (
    <>
      <motion.g style={{ x, y, scale, ...origin }}>
        <image href={`${HOME_ASSETS}/zones-styles.webp`} width="640" height="618" />
        <motion.line x1="290" y1="378" x2={linkX} y2={linkY} stroke="#334155" strokeWidth="3" strokeDasharray="9 6" />
        <motion.g style={{ x: insetX, y: insetY }}>
          <rect width="266" height="166" fill="white" />
          <image href={`${HOME_ASSETS}/batiments-styles.webp`} width="266" height="166" />
          <rect width="266" height="166" fill="none" stroke="#0f172a" strokeWidth="2.5" />
          <text x="133" y="22" fontWeight="800" textAnchor="middle" fontSize="20" fill="#0f172a"
            stroke="white" strokeWidth="4" paintOrder="stroke">{home.insetLocation}</text>
        </motion.g>
      </motion.g>
      <Legend time={time} />
    </>
  );
}

export function LegendPreview({ time }: SceneTime) {
  const { messages: { home } } = useLanguage();
  const button = useTransform(time, [0.85, 1.15], [1, 0]);
  const press = useTransform(time, [0.6, 0.72, 0.88], [1, 0.94, 1]);
  const x = useTransform(time, [0, 0.62, 0.86, 1.2], [696, 540, 540, 646], ease);
  const y = useTransform(time, [0, 0.62, 0.86, 1.2], [215, 48, 48, 140], ease);
  const scale = useTransform(time, [0.58, 0.72, 0.87], [1.35, 1, 1.35]);
  const opacity = useTransform(time, [0, 0.19, 0.86, 1.18], [0, 1, 1, 0]);
  return (
    <>
      <Composition time={time} />
      <motion.g style={{ opacity: button, scale: press, transformBox: "fill-box" }}>
        <foreignObject transform="translate(270 11) scale(1.95)" width="236" height="44">
          <div className="flex justify-center"><RenderButton tabIndex={-1}>{home.render}</RenderButton></div>
        </foreignObject>
      </motion.g>
      <MapPointer x={x} y={y} scale={scale} opacity={opacity} />
    </>
  );
}

const formats = ["PNG", "JPEG", "WebP", "PDF", "SVG"];

function Format({ time, index }: SceneTime & { index: number }) {
  const second = index >= 3;
  const width = second ? 146 : 94;
  const start = 1.15 + index * 0.08;
  const y = useTransform(time, [start, start + 0.35], [second ? 110 : 48, second ? 126 : 64], ease);
  const opacity = useTransform(time, [start, start + 0.28], [0, 1]);
  const choice = index === 3;
  const fill = useTransform(time, [2.4, 2.64], ["#fff", choice ? "#0d9488" : "#fff"]);
  const ink = useTransform(time, [2.4, 2.64], ["#115e59", choice ? "#fff" : "#115e59"]);
  return (
    <motion.g style={{ x: second ? (index - 3) * 156 : index * 104, y, opacity }}>
      <motion.rect width={width} height="52" rx="10" stroke="#99f6e4" fill={second ? fill : "#0d9488"} />
      <motion.text x={width / 2} y="34" textAnchor="middle" fontWeight="600" fontSize="22" fill={second ? ink : "white"}>
        {formats[index]}
      </motion.text>
    </motion.g>
  );
}

export function ExportPreview({ time }: SceneTime) {
  const { messages: { home } } = useLanguage();
  const complete = useMotionValue(13);
  const paperX = useTransform(time, [0.1, 0.78, 3.2, 4.28], [55, 22, 22, 108], ease);
  const paperY = useTransform(time, [0.1, 0.78, 3.2, 4.28], [38, 129, 129, 30], ease);
  const paperScale = useTransform(time, [0.1, 0.78, 3.2, 4.28], [0.89, 0.615, 0.615, 0.784], ease);
  const menu = useTransform(time, [0.23, 0.78, 2.99, 3.55], [0, 1, 1, 0]);
  const menuX = useTransform(time, [0.23, 0.78, 2.99, 3.55], [820, 670, 670, 945], ease);
  const x = useTransform(time, [0.34, 0.92, 1.3, 2.4, 2.74, 3.21], [566, 860, 860, 752, 752, 881], ease);
  const y = useTransform(time, [0.34, 0.92, 1.3, 2.4, 2.74, 3.21], [388, 260, 260, 383, 383, 481], ease);
  const scale = useTransform(time, [0.9, 1.03, 1.15, 2.4, 2.53, 2.69], [1.25, 0.9, 1.25, 1.25, 0.9, 1.25]);
  const opacity = useTransform(time, [0.35, 0.6, 2.76, 3.1], [0, 1, 1, 0]);
  const saved = useTransform(time, [3.95, 4.38], [0, 1]);
  const rise = useTransform(time, [3.95, 4.38], [640, 600], ease);
  const width = useTransform(time, [4.21, 5.19], [0, 710], ease);
  const check = useTransform(time, [5.24, 5.59], [0, 1], ease);
  const caret = useTransform(time, [1, 1.25], [0, 180]);
  return (
    <>
      <rect width="1000" height="700" fill="#e2e8f0" />
      <motion.g style={{ x: paperX, y: paperY, scale: paperScale, ...origin }}>
        <rect y="8" width="1000" height="700" fill="#0f172a" opacity=".09" />
        <rect width="1000" height="700" fill="white" />
        <Composition time={complete} />
      </motion.g>
      <motion.g style={{ x: menuX, y: 233, opacity: menu }}>
        <rect x="-16" y="-16" width="334" height="210" rx="18" fill="white" />
        <rect width="302" height="52" rx="14" fill="#f0fdfa" stroke="#99f6e4" />
        <text x="17" y="34" fontWeight="700" fill="#115e59" fontSize="23">{home.download}</text>
        <motion.path d="M261 22H280L270 32Z" fill="#115e59" style={{ rotate: caret }} />
        {formats.map((format, index) => <Format key={format} time={time} index={index} />)}
      </motion.g>
      <MapPointer x={x} y={y} scale={scale} opacity={opacity} />
      <motion.g style={{ x: 145, y: rise, opacity: saved }}>
        <text y="40" fontWeight="600" fontSize="26" fill="#0f172a">{home.mapName}.pdf</text>
        <rect y="56" width="710" height="7" rx="3.5" fill="#cbd5e1" />
        <motion.rect y="56" width={width} height="7" rx="3.5" fill="#0d9488" />
        <motion.path d="M672 25l12 12 23-25" stroke="#0f766e" strokeWidth="6" strokeLinecap="round"
          strokeLinejoin="round" fill="none" style={{ pathLength: check }} />
      </motion.g>
    </>
  );
}
