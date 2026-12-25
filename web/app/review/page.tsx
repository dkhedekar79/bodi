import type { Metadata } from "next";
import Review from "./review";

export const metadata: Metadata = { title: "Weekly review · Bodi" };
export default function ReviewPage() { return <Review />; }
