"use client";
// The painted valley, at full strength, for Home and Focus. Night and dawn are the same view, so one can fade into the other.
import { useNow } from "./app-client";
import "./scenery.css";

export type Hour = "night" | "dawn" | "dusk";
/** Which painting fits this time of day. */
export function hourOf(now: number): Hour {
  const h = new Date(now).getHours();
  return h >= 5 && h < 16 ? "dawn" : h >= 16 && h < 20 ? "dusk" : "night";
}

/** `sun`, from 0 to 1, brings the morning up over the night. */
export function Scenery({ hour, sun = 0 }: { hour: Hour; sun?: number }) {
  return (
    <div className="scenery" aria-hidden="true">
      {(hour === "night" || (hour === "dawn" && sun > 0)) && <i data-hour="night" />}
      {hour === "dawn" && <i data-hour="dawn" style={sun > 0 ? { opacity: sun } : undefined} />}
      {hour === "dusk" && <i data-hour="dusk" />}
      <i className="scenery-shade" />
    </div>
  );
}

/** The valley behind a page of reading: it stays put while the page scrolls. */
export function Backdrop() {
  const now = useNow();
  return <div className="backdrop">{now > 0 && <Scenery hour={hourOf(now)} />}</div>;
}

/** A paper lantern. Lit for something with a time, dim for something waiting, cool for the calendar's own. */
export function Lantern({ look = "lit" }: { look?: "lit" | "dim" | "cool" }) {
  return (
    <span className="lantern" data-look={look} aria-hidden="true">
      <svg viewBox="0 0 64 76">
        <path className="paper" d="M13 9h38c3 0 5 2 4.700 5l-4 47c-.3 3-2.400 5-5.400 5H17.700c-3 0-5.100-2-5.400-5l-4-47C8 11 10 9 13 9z" />
        <path className="flame" d="M32 25c7 8 11 14 11 21a11 11 0 0 1-22 0c0-7 4-13 11-21z" />
        <path className="ribs" d="M9 26h46M10.500 43h43M21 10l3 55M43 10l-3 55" />
        <path className="wood" d="M10 4h44v6H10zM14 65h36v6H14z" />
      </svg>
    </span>
  );
}
