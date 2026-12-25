import { Suspense } from "react";
import type { Metadata } from "next";
import Welcome from "./welcome";

export const metadata: Metadata = { title: "Welcome · Bodi" };
export default function WelcomePage() { return <Suspense><Welcome /></Suspense>; }
