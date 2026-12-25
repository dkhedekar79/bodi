import { Suspense } from "react";
import type { Metadata } from "next";
import AuthPage from "../../auth-page";

export const metadata: Metadata = { title: "Create account · Bodi" };
export default function Page() { return <Suspense><AuthPage mode="signup" /></Suspense>; }
