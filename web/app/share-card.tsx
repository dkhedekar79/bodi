"use client";
// An image of a finished block to post: 1080 × 1350. Drawn in the browser; nothing is uploaded. The task name is on it only if you choose.
import { useEffect, useRef, useState } from "react";

const W = 1080, H = 1350, INK = "#0e1b2e";
const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
function wrap(c: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (c.measureText(next).width <= width || !line) line = next; else { lines.push(line); line = word; }
  }
  lines.push(line);
  if (lines.length > max) { lines.length = max; lines[max - 1] = `${lines[max - 1]}…`; }
  return lines;
}

export interface Shared { minutes: number; percent: number | null; task: string; streak: number }

async function draw(canvas: HTMLCanvasElement, s: Shared, showTask: boolean) {
  const [bodi] = await Promise.all([load("/bodi/mood/mood-celebrate-256.webp"), document.fonts.load("400 90px 'Young Serif'"), document.fonts.load("500 40px 'Mona Sans'")]);
  const c = canvas.getContext("2d")!;
  const text = (t: string, x: number, y: number, font: string, color = INK) => { c.font = font; c.fillStyle = color; c.fillText(t, x, y); };
  c.fillStyle = "#f4f8fc"; c.fillRect(0, 0, W, H);
  c.fillStyle = "#fff"; c.strokeStyle = "#dce5ef"; c.lineWidth = 2;
  c.beginPath(); c.roundRect(60, 60, W - 120, H - 120, 32); c.fill(); c.stroke();
  text("bodi", 120, 178, "400 60px 'Young Serif', serif");
  c.drawImage(bodi, W - 380, 90, 260, 260);
  const big = s.percent !== null ? `${s.percent}%` : `${s.minutes} min`;
  text(big, 112, 620, "500 250px 'Mona Sans', sans-serif");
  text(s.percent !== null ? `focused for ${s.minutes} minutes` : "of focus, start to finish", 120, 700, "500 46px 'Mona Sans', sans-serif", "#3b4b62");
  if (s.percent !== null) {
    c.fillStyle = "#dce5ef"; c.beginPath(); c.roundRect(120, 760, W - 240, 20, 10); c.fill();
    c.fillStyle = INK; c.beginPath(); c.roundRect(120, 760, Math.max(20, (W - 240) * s.percent / 100), 20, 10); c.fill();
  }
  c.font = "400 70px 'Young Serif', serif";
  wrap(c, showTask ? s.task : "One block, done.", W - 240, 3).forEach((line, i) => text(line, 120, 920 + i * 86, "400 70px 'Young Serif', serif"));
  text([new Date().toLocaleDateString(undefined, { day: "numeric", month: "long" }), s.streak > 1 && `${s.streak} days in a row`].filter(Boolean).join(" · "), 120, H - 130, "500 38px 'Mona Sans', sans-serif", "#56667d");
}

export function ShareCard({ shared, onClose }: { shared: Shared; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [showTask, setShowTask] = useState(false);
  const [note, setNote] = useState("");
  const { minutes, percent, task, streak } = shared;
  useEffect(() => {
    if (canvas.current) draw(canvas.current, { minutes, percent, task, streak }, showTask).catch(() => setNote("Couldn’t draw the card. Try again."));
  }, [minutes, percent, task, streak, showTask]);
  const file = () => new Promise<File>((ok, no) => canvas.current!.toBlob((b) => (b ? ok(new File([b], "bodi-focus.png", { type: "image/png" })) : no(new Error("no image"))), "image/png"));
  const share = async () => {
    try {
      const f = await file();
      if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }); return; }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(f); a.download = f.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      setNote("Saved to your downloads.");
    } catch (e) { if ((e as Error).name !== "AbortError") setNote("Couldn’t make the image. Try again."); }
  };
  const copy = async () => {
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": file() })]); setNote("Copied. Paste it into a post."); }
    catch { setNote("This browser can’t copy images. Save it instead."); }
  };
  return (
    <section className="share-card" aria-label="Share this block">
      <canvas ref={canvas} width={W} height={H} role="img" aria-label={`${percent !== null ? `${percent}% focused for ` : ""}${minutes} minutes${showTask ? `, ${task}` : ""}`} />
      <div>
        <label className="agree"><input type="checkbox" checked={showTask} onChange={(e) => setShowTask(e.target.checked)} /><span>Show what I worked on</span></label>
        <div className="setting-actions"><button type="button" className="btn-main" onClick={() => void share()}>Save or share</button>
          <button type="button" className="btn-quiet" onClick={() => void copy()}>Copy image</button><button type="button" className="link" onClick={onClose}>Close</button></div>
        <p className="start-hint" role="status">{note}</p>
      </div>
    </section>
  );
}
