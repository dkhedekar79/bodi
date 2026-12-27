import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "../proxy";

const visit = (ua: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest("https://www.usebodi.com/?ref=abc123", { headers: { "user-agent": ua, ...headers } }));
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

describe("the home page", () => {
  it.each([
    ["iPhone", IPHONE, "/mobile.html"],
    ["Android phone", "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36", "/mobile.html"],
    ["Android tablet", "Mozilla/5.0 (Linux; Android 15; SM-X910) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36", "/landing.html"],
    ["computer", MAC, "/landing.html"],
  ])("%s", (_, ua, page) => {
    const to = new URL(visit(ua).headers.get("x-middleware-rewrite")!);
    expect(to.pathname).toBe(page);
    expect(to.search).toBe("?ref=abc123");
  });
  it("sends people with a workspace to the app, on a phone too", () => {
    expect(visit(IPHONE, { cookie: "bodi_auth=x" }).headers.get("location")).toMatch(/\/dashboard$/);
  });
});
