import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function PolicySection({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return <section id={id}><h2>{title}</h2>{children}</section>;
}

export function PolicyHeading({ title, updated, children }: { title: string; updated: string; children?: React.ReactNode }) {
  return (
    <div className="policy-heading">
      <Link className="inline-action" href="/"><ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />Back to Bodi</Link>
      <h1>{title}</h1>
      <p>Last updated {updated}. {children}</p>
    </div>
  );
}
