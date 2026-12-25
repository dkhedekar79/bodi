"use client";
// An image of a finished block to post: 1080 × 1350. Drawn in the browser; nothing is uploaded. The task name is on it only if you choose.
import { useEffect, useRef, useState } from "react";
import { Button, Checkbox } from "./ui";

const W = 1080, H = 1350, INK = "#F2F5F9";
// The app's own type, whatever name the build gave it.
const face = () => getComputedStyle(document.documentElement).getPropertyValue("--font-geist-sans").trim() || "system-ui";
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
  const type = face();
  const [bodi, far, near] = await Promise.all([load("/bodi/mood/mood-proud.webp"), load("/alpine/range-far.webp"), load("/alpine/ridge-near.webp"), document.fonts.load(`600 90px ${type}`)]);
  const c = canvas.getContext("2d")!;
  const text = (t: string, x: number, y: number, font: string, color = INK) => { c.font = font; c.fillStyle = color; c.fillText(t, x, y); };
  const sky = c.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#090F1A"); sky.addColorStop(.55, "#101B2C"); sky.addColorStop(1, "#1B3047");
  c.fillStyle = sky; c.fillRect(0, 0, W, H);
  c.globalAlpha = .75; c.drawImage(far, -500, H - 560, 2222, 560); c.globalAlpha = 1;
  c.drawImage(near, -260, H - 330, 1700, 576);
  text("bodi", 96, 160, `600 54px ${type}`);
  const big = s.percent !== null ? `${s.percent}%` : `${s.minutes} min`;
  text(big, 88, 470, `550 230px ${type}`);
  text(s.percent !== null ? `focused for ${s.minutes} minutes` : "of focus, start to finish", 96, 550, `450 44px ${type}`, "#B2BFD0");
  c.font = `550 62px ${type}`;
  wrap(c, showTask ? s.task : "One block, done.", W - 192, 3).forEach((line, i) => text(line, 96, 690 + i * 76, `550 62px ${type}`));
  c.drawImage(bodi, W - 440, H - 430, 360, 360);
  text([new Date().toLocaleDateString(undefined, { day: "numeric", month: "long" }), s.streak > 1 && `${s.streak} days in a row`].filter(Boolean).join(" · "), 96, H - 90, `450 34px ${type}`, "#B2BFD0");
}

export function ShareCard({ shared, onClose }: { shared: Shared; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [showTask, setShowTask] = useState(false);
  const [note, setNote] = useState("");
  const { minutes, percent, task, streak } = shared;
  useEffect(() => {
    if (canvas.current) draw(canvas.current, { minutes, percent, task, streak }, showTask).catch(() => setNote("The card didn’t draw. Close it and let’s try again."));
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
    } catch (e) { if ((e as Error).name !== "AbortError") setNote("The image didn’t save. Let’s try again."); }
  };
  const copy = async () => {
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": file() })]); setNote("Copied. Paste it into a post."); }
    catch { setNote("This browser can’t copy images. Save it instead."); }
  };
  return (
    <section className="share-card" aria-label="Share this block">
      <canvas ref={canvas} width={W} height={H} role="img" aria-label={`${percent !== null ? `${percent}% focused for ` : ""}${minutes} minutes${showTask ? `, ${task}` : ""}`} />
      <div>
        <label className="agree"><Checkbox checked={showTask} onChange={(e) => setShowTask(e.target.checked)} /><span>Show what I worked on</span></label>
        <div className="setting-actions"><Button variant="primary" onClick={() => void share()}>Save or share</Button>
          <Button onClick={() => void copy()}>Copy image</Button><Button variant="ghost" onClick={onClose}>Close</Button></div>
        <p className="start-hint" role="status">{note}</p>
      </div>
    </section>
  );
}
