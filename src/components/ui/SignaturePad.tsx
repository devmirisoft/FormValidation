"use client";

import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import SignaturePadLib from "signature_pad";
import { Eraser, PenLine, Type, Undo2 } from "lucide-react";
import { Button } from "./Button";
import { iconProps, input, label as labelClass } from "./styles";

export type SignatureMethod = "DRAWN" | "TYPED";
export type SignatureResult = { ok: true; png: string; method: SignatureMethod } | { ok: false; error: string };
export type SignaturePadHandle = { export: () => SignatureResult };

/** Padding around the trimmed strokes, in CSS px. */
const PAD = 8;
const MIN_STROKES = 2;
const MIN_W = 40;
const MIN_H = 15;
const TYPED_SIZE = 40;
// System script faces only: nothing is downloaded, and the font only ever ends up inside the signature PNG.
const SIGNATURE_FONT = `"Segoe Script", "Brush Script MT", "Snell Roundhand", "Apple Chancery", cursive`;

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
    export(): SignatureResult {
      const canvas = canvasRef.current;
      if (!canvas) return { ok: false, error: "The signature box isn't ready. Reload the page and try again." };
      const color = getComputedStyle(canvas).color;
      if (mode === "type") {
        const name = typed.trim();
        if (name.length < 2) return { ok: false, error: "Type your full name." };
        const ratio = Math.max(window.devicePixelRatio || 1, 1);
        const font = `${TYPED_SIZE}px ${SIGNATURE_FONT}`;
        const out = document.createElement("canvas");
        const ctx = out.getContext("2d");
        if (!ctx) return { ok: false, error: "Your browser can't create the signature image." };
        ctx.font = font;
        const w = Math.ceil(ctx.measureText(name).width) + PAD * 2;
        const h = Math.ceil(TYPED_SIZE * 1.5) + PAD * 2;
        out.width = w * ratio;
        out.height = h * ratio;
        ctx.scale(ratio, ratio);
        ctx.font = font; // resizing resets the context
        ctx.fillStyle = color;
        ctx.textBaseline = "middle";
        ctx.fillText(name, PAD, h / 2);
        return { ok: true, png: out.toDataURL("image/png"), method: "TYPED" };
      }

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
            placeholder="Your full name"
            className={input}
          />
          <p
            aria-hidden
            className="flex h-20 items-center overflow-hidden rounded-control border border-slate-300 bg-white px-4 text-3xl text-slate-900"
            style={{ fontFamily: SIGNATURE_FONT }}
          >
            {typed}
          </p>
        </div>
      )}
    </div>
  );
}
