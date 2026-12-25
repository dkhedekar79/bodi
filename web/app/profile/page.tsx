import { Suspense } from "react";
import type { Metadata } from "next";
import Profile from "./profile";

export const metadata: Metadata = { title: "Profile · Bodi" };
export default function ProfilePage() { return <Suspense><Profile /></Suspense>; }
