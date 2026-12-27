import Image from "next/image";
import type { ReactNode } from "react";
import { Button } from "../ui";

/** The question, in Bodi's words, with him beside it. */
export function Ask({ art, title, children }: { art?: { src: string; w: number; h: number }; title: string; children?: ReactNode }) {
  return <div className="onb-ask">{art && <Image src={art.src} width={art.w} height={art.h} alt="" priority />}<h1 tabIndex={-1}>{title}</h1>{children && <p>{children}</p>}</div>;
}
export function Foot({ onBack, children }: { onBack?: () => void; children: ReactNode }) {
  return <div className="onb-foot">{onBack && <Button variant="ghost" size="lg" onClick={onBack}>Back</Button>}{children}</div>;
}
