import type { Metadata } from "next";
import Feedback from "./feedback";

export const metadata: Metadata = { title: "Tell Bodi what went wrong · Bodi" };
export default function FeedbackPage() { return <Feedback />; }
