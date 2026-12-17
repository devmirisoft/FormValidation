"use client";

import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import localFont from "next/font/local";
import SignaturePadLib from "signature_pad";
import { Eraser, PenLine, Type, Undo2 } from "lucide-react";
import { Button } from "./Button";
import { iconProps, input, label as labelClass } from "./styles";

export type SignatureMethod = "DRAWN" | "TYPED";
export type SignatureResult = { ok: true; png: string; method: SignatureMethod } | { ok: false; error: string };
export type SignaturePadHandle = { export: () => Promise<SignatureResult> };

/** Padding around the trimmed strokes, in CSS px. */
const PAD = 8;
const MIN_STROKES = 2;
const MIN_W = 40;
const MIN_H = 15;
const TYPED_SIZE = 40;
const signatureFont = localFont({
  src: "./fonts/Allura-Regular.ttf",
  weight: "400",
  preload: false,
  adjustFontFallback: false,
});

async function renderTypedSignature(name: string, color: string): Promise<SignatureResult> {
  if (name.length < 2) return { ok: false, error: "Type your full name." };
  const font = `${TYPED_SIZE}px ${signatureFont.style.fontFamily}`;
  try {
    const faces = await document.fonts.load(font, "Aa");
    if (faces.length === 0) throw new Error("Signature font is unavailable.");
  } catch {
    return { ok: false, error: "The signature font couldn't load. Try again or draw your signature." };
  }
  const out = document.createElement("canvas");
  const ctx = out.getContext("2d");
  if (!ctx) return { ok: false, error: "Your browser can't create the signature image." };
  ctx.font = font;
  const ink = ctx.measureText(name);
  if (ink.actualBoundingBoxRight + ink.actualBoundingBoxLeft <= 0 ||
      ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent <= 0) {
    return { ok: false, error: "Type your full name." };
  }

  const ratio = Math.max(window.devicePixelRatio || 1, 1);
  const w = Math.max(MIN_W, Math.ceil(ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight) + 2 * PAD);
  const h = Math.max(MIN_H, Math.ceil(ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent) + 2 * PAD);
  out.width = Math.ceil(w * ratio);
  out.height = Math.ceil(h * ratio);
  ctx.scale(ratio, ratio);
  ctx.font = font; // Resizing resets the canvas context.
  ctx.fillStyle = color;
  ctx.fillText(name, PAD + ink.actualBoundingBoxLeft, PAD + ink.actualBoundingBoxAscent);
  return { ok: true, png: out.toDataURL("image/png"), method: "TYPED" };
}

/**
 * Draw (mouse, touch, pen) or type a signature; export() returns a PNG trimmed to the ink.
 * Uses signature_pad directly. The pen colour is read from the canvas's text colour (slate-900), so no hex lives here.
 */
export function SignaturePad({ ref, defaultName = "", label = "Signature" }: { ref?: Ref<SignaturePadHandle>; defaultName?: string; label?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePadLib | null>(null);
  const [mode, setMode] = useState<"draw" | "type">("draw");
  const [strokes, setStrokes] = useState(0);
  const [typed, setTyped] = useState(defaultName);
  const [preview, setPreview] = useState<{ name: string; png: string }>();
  const typedName = typed.trim();
  const id = useId();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pad = new SignaturePadLib(canvas, {
      minWidth: 0.75,
      maxWidth: 2.5,
      penColor: getComputedStyle(canvas).color,
      backgroundColor: "rgba(0,0,0,0)",
    });
    padRef.current = pad;
    const count = () => setStrokes(pad.toData().length);
    pad.addEventListener("endStroke", count);
    // Size the bitmap to the box at device resolution, keeping what was drawn.
    const resize = () => {
      const data = pad.toData();
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      canvas.width = canvas.offsetWidth * ratio;
      canvas.height = canvas.offsetHeight * ratio;
      canvas.getContext("2d")?.scale(ratio, ratio);
      pad.clear();
      pad.fromData(data);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      pad.removeEventListener("endStroke", count);
      pad.off();
      padRef.current = null;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (mode !== "type" || !canvas || typedName.length < 2) return;
    let active = true;
    void renderTypedSignature(typedName, getComputedStyle(canvas).color).then((image) => {
      if (active && image.ok) setPreview({ name: typedName, png: image.png });
    });
    return () => { active = false; };
  }, [mode, typedName]);

  const undo = () => {
    const pad = padRef.current;
    if (!pad) return;
    const data = pad.toData();
    data.pop();
    pad.fromData(data);
    setStrokes(data.length);
  };
  const clear = () => {
    padRef.current?.clear();
    setStrokes(0);
  };

  useImperativeHandle(ref, () => ({
    async export(): Promise<SignatureResult> {
      const canvas = canvasRef.current;
      if (!canvas) return { ok: false, error: "The signature box isn't ready. Reload the page and try again." };
      const color = getComputedStyle(canvas).color;
      if (mode === "type") return renderTypedSignature(typedName, color);

      const data = padRef.current?.toData() ?? [];
      const points = data.flatMap((g) => g.points);
      if (data.length < MIN_STROKES || !points.length) {
        return { ok: false, error: "Sign with at least two strokes, or use Type instead." };
      }
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      if (maxX - minX < MIN_W || maxY - minY < MIN_H) return { ok: false, error: "That signature is too small. Sign across more of the box." };
      const ratio = canvas.width / canvas.offsetWidth;
      const x = Math.max(0, minX - PAD);
      const y = Math.max(0, minY - PAD);
      const w = Math.min(canvas.offsetWidth, maxX + PAD) - x;
      const h = Math.min(canvas.offsetHeight, maxY + PAD) - y;
      const out = document.createElement("canvas");
      out.width = Math.round(w * ratio);
      out.height = Math.round(h * ratio);
      out.getContext("2d")?.drawImage(canvas, x * ratio, y * ratio, w * ratio, h * ratio, 0, 0, out.width, out.height);
      return { ok: true, png: out.toDataURL("image/png"), method: "DRAWN" };
    },
  }));

  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <span id={`${id}-label`} className={`${labelClass} mb-0`}>{label}</span>
        <Button
          variant="ghost"
          className="h-8 px-2"
          icon={mode === "draw" ? <Type {...iconProps} /> : <PenLine {...iconProps} />}
          onClick={() => setMode(mode === "draw" ? "type" : "draw")}
        >
          {mode === "draw" ? "Type instead" : "Draw instead"}
        </Button>
      </div>

      {/* The canvas stays mounted while typing, so switching back keeps the drawing. */}
      <div className={mode === "draw" ? "" : "hidden"}>
        <div className="relative h-40 rounded-control border border-slate-300 bg-white">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label="Signature drawing area. Draw with a mouse, finger or pen, or choose Type instead."
            aria-describedby={`${id}-label`}
            className="h-full w-full touch-none rounded-control text-slate-900"
          />
          <span aria-hidden className="pointer-events-none absolute right-6 bottom-8 left-6 border-b border-slate-200" />
          {strokes === 0 && (
            <span aria-hidden className="pointer-events-none absolute bottom-2 left-6 text-xs text-slate-500">Sign above the line</span>
          )}
        </div>
        <div className="mt-2 flex gap-2">
          <Button variant="ghost" className="h-8 px-2" icon={<Undo2 {...iconProps} />} onClick={undo} disabled={strokes === 0}>
            Undo
          </Button>
          <Button variant="ghost" className="h-8 px-2" icon={<Eraser {...iconProps} />} onClick={clear} disabled={strokes === 0}>
            Clear
          </Button>
        </div>
      </div>

      {mode === "type" && (
        <div className="space-y-3">
          <label htmlFor={`${id}-typed`} className="sr-only">Type your full name</label>
          <input
            id={`${id}-typed`}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="name"
            maxLength={120}
            placeholder="Your full name"
            className={input}
          />
          <div className="flex h-20 items-center rounded-control border border-slate-300 bg-white px-3">
            {preview && preview.name === typedName && (
              // eslint-disable-next-line @next/next/no-img-element -- exact PNG preview generated from the signature canvas
              <img src={preview.png} alt="Typed signature preview" className="max-h-full max-w-full object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
