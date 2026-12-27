import { useLanguage } from "./language-provider";
import { easeInOut, motion, useTransform, type MotionValue } from "framer-motion";
import { useId } from "react";
import { BuildingsButton } from "@/editor/editor-action-buttons";
import { HOME_ASSETS } from "./home-map-galleries";
import { MapPointer } from "./home-map-demonstrations";

type SceneTime = { time: MotionValue<number> };

// Local coordinates of the five selected footprints in the cropped Limoges export.
const buildings = [
  { x: 254, y: 261, path: "M196 364L203 316L207 310L211 262L219 247L250 243L255 248L294 246L299 241L362 239V264L317 265V271H304V278L287 280L250 272L239 274L224 368Z" },
  { x: 402, y: 394, path: "M338 372L364 371L365 383L444 380L443 354L468 353L473 419L449 420V409L420 410V415H391V410L365 412V424L341 425Z" },
  { x: 784, y: 454, path: "M755 409L859 473L842 503L848 507L836 520L818 509L815 496L734 444Z" },
  { x: 826, y: 330, path: "M798 310L817 296L856 350L837 365Z" },
  { x: 926, y: 312, path: "M876 326L948 273L951 277L961 270L981 296L977 299L982 304L930 342L924 334L897 353Z" },
];

// Surrounding footprints traced in the coordinate system of the 765 × 537 import preview.
const neighbours = [
  "M25 42H46V66H26ZM72 84H90V60H104L100 112H82V107H68ZM105 81L109 45L153 51L149 86ZM106 88L132 90V107L104 104ZM145 86L168 83L172 117L151 120Z",
  "M29 130H121V136H131L151 151L147 158H133V167L69 182V162L30 169ZM48 130L51 166M68 131L70 181M78 132L78 155H119L120 168M123 136V156M31 150H60V173L34 188Z",
  "M175 58L218 45L240 103L185 116ZM224 60L250 46L271 84L244 101ZM258 50L280 36L304 68L279 88Z",
  "M35 204L75 196L80 224H64L63 220L37 229ZM78 199L104 194L109 219L82 223ZM104 191L128 187L141 245L129 248L122 205L111 209ZM128 187L148 183L155 199L131 202Z",
  "M149 182L163 181L168 206L162 232L142 230L139 202L153 200ZM143 234L161 236L152 297L138 294L133 259L147 260ZM18 232L48 224L53 283L122 289L122 302H153L149 336L4 319Z",
  "M194 177L285 174L308 181L315 222L301 222V207L283 208L283 194L262 195V226L193 226ZM204 177V199H217L220 225M215 176L216 196M226 176V225M237 176V201H247V226M253 175V225M270 174V194M284 174V207M298 178V205",
  "M319 201L336 202V214L352 215V202L371 204V226H319ZM259 268L279 267L281 310L259 311ZM327 237L347 234L349 272L356 271L358 302H335V274H327ZM372 270L401 269L403 287L385 286V303L372 305ZM389 312H402L405 348L394 350Z",
  "M417 204L487 183L493 218L478 229L468 255L419 225ZM429 200L437 235L480 223M436 199L443 229M447 195L455 230M464 190L471 225M452 212L468 209M440 235L456 246L483 227L491 237L501 230L493 218",
  "M494 180L521 175L558 179L580 183L590 188L570 211L555 199L493 218L483 226L468 255L491 237L483 226L493 218L500 214ZM505 178L513 211M521 175L525 193L515 193L518 202L527 199L537 195L537 176M541 177L540 202M558 179L557 197L577 190L580 183M493 218L503 230L520 216L543 208L542 202",
  "M486 265L495 249L504 254L509 251L506 247L545 217L551 211L558 218L562 215L565 219L521 255L513 264L502 273L496 273ZM506 255L513 264M512 242L521 255M528 228L538 239M545 217L552 227M519 275L538 259L554 272L543 282L539 278L528 288L520 286ZM543 263L580 228L587 242L554 272M537 293L546 286L543 282L554 272L565 286L548 298ZM560 279L593 253L597 261L565 286Z",
  "M577 222L592 207L603 222L603 228L611 228L611 234L619 246L608 254L602 240L595 240L596 249L592 250ZM589 200L598 190L622 190L626 220L612 222L612 216L605 218L605 212L597 214ZM605 191L607 209M612 191L615 215M617 221L623 243L632 239L627 220M622 190L658 183L658 214L651 218L649 212L630 221L626 220ZM630 188L632 219M636 187L638 217M642 186L644 214M649 185L651 211M659 174L686 170L690 189L711 189L711 206L691 205L681 223L667 211ZM681 121L711 129L704 161L666 165L670 143Z",
  "M481 314L501 300L568 334L560 340L529 326L515 343L493 334L485 344L464 332ZM451 304L470 313L458 345L439 348L435 363L417 359ZM470 365L486 376L477 391L463 382Z",
  "M4 333L37 339L23 424L1 421ZM42 333L71 338L66 402L93 405L103 342L137 348L130 413L145 414L138 433L31 417ZM40 446L123 457L119 482L91 481L87 511L15 503L29 470L42 472Z",
  "M175 339L191 345L189 362L200 365L198 395L223 389L225 409L183 421L178 441L165 437ZM199 417L247 409L250 425L203 433ZM249 405L281 401L282 419L256 423ZM286 396L322 394L324 411L289 415ZM333 398L382 390L401 381L408 410L341 419ZM248 386L258 384L259 397L248 399ZM275 384L283 382L284 394H276ZM325 380L332 379L334 388L326 390ZM383 347L404 345L405 373L388 372Z",
  "M159 451L183 451L180 480L157 482ZM191 450L237 443L242 474L224 475L226 495L182 493ZM244 445L267 442L272 476L257 492L248 489ZM269 443L322 435L324 455L308 458L311 474L286 479L283 458L271 460ZM327 436L355 432L358 449L331 453ZM360 432L406 428L410 473L397 474L397 445L373 448L373 458L361 459Z",
  "M423 381L444 383L438 407L425 407ZM451 401L514 415L510 443L452 432ZM519 410L547 419L537 458L506 452ZM434 435L455 440L450 464L466 468L456 495L429 489ZM495 465L519 472L511 505L487 499Z",
  "M582 420L596 404L615 420L642 385L658 399L637 424L645 431L626 454L610 442L620 428L601 434ZM555 483L583 455L607 442L620 456L590 482L575 477L571 491ZM637 451L658 436L673 452L698 433L723 457L699 481L681 459L658 481ZM660 320L709 285L722 301L680 343ZM671 340L705 316L756 390L722 417Z",
].join("");

function Building({ index, time }: SceneTime & { index: number }) {
  const id = useId();
  const shape = buildings[index];
  const click = 3.3 + index * 0.6;
  const select = useTransform(time, [click, click + 0.12, 6.05, 6.4], [0, 1, 1, 0]);
  const pulse = useTransform(time, [click, click + 0.38], [6, 48]);
  const pulseOpacity = useTransform(time, [click - 0.02, click, click + 0.38], [0, 1, 0]);
  const imported = useTransform(time, [6.05, 6.4], [0, 1]);
  const styleAt = 6.65 + index * 0.4;
  const styled = useTransform(time, [styleAt, styleAt + 0.36], [0, 1], { ease: easeInOut });
  return (
    <g>
      <clipPath id={id}><path d={shape.path} /></clipPath>
      <motion.path d={shape.path} stroke="#b45309" strokeWidth="4" fill="#f3ae45" style={{ opacity: select }} />
      <motion.circle cx={shape.x} cy={shape.y} fill="none" stroke="#b45309" strokeWidth="3"
        r={pulse} style={{ opacity: pulseOpacity }} />
      <motion.g style={{ opacity: imported }}>
        <g clipPath={`url(#${id})`}>
          <image href={`${HOME_ASSETS}/batiments-neutres.webp`} width="990" height="620" />
          <motion.image href={`${HOME_ASSETS}/batiments-styles.webp`} width="990" height="620" style={{ opacity: styled }} />
        </g>
        <motion.path d={shape.path} stroke="#111827" fill="none" strokeWidth={index === 2 ? 5 : 2}
          strokeDasharray={index === 2 ? "7 8" : undefined} strokeLinejoin="round" style={{ opacity: styled }} />
      </motion.g>
    </g>
  );
}

function BuildingLabel({ text, time, start, x, y }: SceneTime & { text: string; start: number; x: number; y: number }) {
  const opacity = useTransform(time, [start, start + 0.3], [0, 1]);
  const rise = useTransform(time, [start, start + 0.4], [12, 0], { ease: easeInOut });
  return (
    <motion.text x={x} y={y} textAnchor="middle" fill="#0f172a" stroke="white" strokeWidth="7" paintOrder="stroke"
      fontSize="24" fontWeight="700" style={{ opacity, translateY: rise }}>{text}</motion.text>
  );
}

export function BuildingImport({ time }: SceneTime) {
  const { messages: { home } } = useLanguage();
  const id = useId();
  const button = useTransform(time, [0.8, 1.1], [1, 0]);
  const press = useTransform(time, [0.48, 0.58, 0.76], [1, 0.95, 1]);
  const sweep = useTransform(time, [1, 2.85], [0, 995], { ease: easeInOut });
  const beam = useTransform(time, [1, 1.2, 2.6, 2.85], [0, 1, 1, 0]);
  const contours = useTransform(time, [6.05, 6.4], [1, 0]);
  const clicks = [0.58, ...buildings.map((_, i) => 3.3 + i * 0.6)];
  const stops = [0, 0.5, 0.85, 1.4, 2.8, ...clicks.slice(1).flatMap(t => [t - 0.06, t + 0.13]), 6.3];
  const x = useTransform(time, stops, [438, 215, 215, 125, 125, ...buildings.flatMap(b => [b.x, b.x]), 900], { ease: easeInOut });
  const y = useTransform(time, stops, [200, 80, 80, 181, 181, ...buildings.flatMap(b => [b.y, b.y]), 402], { ease: easeInOut });
  const scale = useTransform(time, clicks.flatMap(t => [t - 0.08, t, t + 0.13]), clicks.flatMap(() => [1.32, 0.94, 1.32]));
  const opacity = useTransform(time, [0, 0.15, 5.94, 6.29], [0, 1, 1, 0]);
  return (
    <>
      <svg width="990" height="620" viewBox="3795 164 2217 1386" preserveAspectRatio="none" overflow="hidden">
        <image href={`${HOME_ASSETS}/encart-limoges.webp`} width="6032" height="5824" />
      </svg>
      <clipPath id={id}><motion.rect width={sweep} height="620" /></clipPath>
      <linearGradient id={id + "-beam"}>
        <stop stopColor="#0d9488" stopOpacity="0" /><stop offset="1" stopColor="#0d9488" stopOpacity="0.35" />
      </linearGradient>
      <motion.g clipPath={`url(#${id})`} style={{ opacity: contours }} fill="#475569" fillOpacity=".15"
        stroke="#475569" strokeWidth="1.45" strokeLinejoin="round">
        <path transform="matrix(1.47 0 0 1.49 -61 -112)" d={neighbours} />
        {buildings.map(b => <path key={b.x} d={b.path} strokeWidth="2.2" />)}
      </motion.g>
      <motion.g style={{ x: sweep, opacity: beam }}>
        <rect x="-110" width="110" height="620" fill={`url(#${id}-beam)`} />
        <path d="M0 0V620" stroke="white" strokeWidth="8" /><path d="M0 0V620" stroke="#0d9488" strokeWidth="4" />
      </motion.g>
      {buildings.map((b, i) => <Building key={b.x} index={i} time={time} />)}
      <BuildingLabel text="Rue Neuve des Carmes" x={262} y={213} time={time} start={8.85} />
      <BuildingLabel text="Collège Ozanam" x={782} y={554} time={time} start={9.32} />
      <motion.g style={{ opacity: button, scale: press, transformBox: "fill-box" }}>
        <foreignObject x="24" y="24" width="275" height="80" transform="scale(1.45)">
          <BuildingsButton tabIndex={-1} title={home.importBuildings} label={home.buildings} sources={home.sources} />
        </foreignObject>
      </motion.g>
      <MapPointer x={x} y={y} scale={scale} opacity={opacity} />
    </>
  );
}
