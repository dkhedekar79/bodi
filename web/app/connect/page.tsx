import { Suspense } from "react";
import type { Metadata } from "next";
import Connect from "./connect";

export const metadata: Metadata = { title: "Connect an agent · Bodi" };
export default function Page() { return <Suspense><Connect /></Suspense>; }
