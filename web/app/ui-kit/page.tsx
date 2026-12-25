import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Kit from "./kit";

export const metadata: Metadata = { title: "UI kit · Bodi", robots: { index: false } };

/** Every shared part on one page, for whoever is building. It doesn't exist on the live site. */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Kit />;
}
