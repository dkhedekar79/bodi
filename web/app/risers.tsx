import { Lantern } from "./scenery";

export interface Riser { id: string; label: string; value: string; /** 0 to 1: how high it floats. */ up: number; now?: boolean; lit?: boolean; said: string }
/** Lanterns floating over the water, higher for more. The words and numbers say it too, so nothing rests on the picture. */
export function Risers({ items, label }: { items: Riser[]; label: string }) {
  return (
    <ul className="risers" aria-label={label} style={{ "--n": items.length } as React.CSSProperties}>
      {items.map((r, i) => (
        <li key={r.id} data-now={r.now || undefined}><span className="sr-only">{r.said}</span>
          <div className="riser" aria-hidden="true" style={{ "--up": Math.min(1, Math.max(0, r.up)), "--i": i } as React.CSSProperties}><b>{r.value}</b><Lantern look={r.lit === false ? "dim" : "lit"} /></div>
          <span aria-hidden="true">{r.label}</span></li>
      ))}
    </ul>
  );
}
