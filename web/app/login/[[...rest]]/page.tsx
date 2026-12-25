import { Suspense } from "react";
import type { Metadata } from "next";
import AuthPage from "../../auth-page";

export const metadata: Metadata = { title: "Log in · Bodi" };
export default function Page() { return <Suspense><AuthPage mode="login" /></Suspense>; }
