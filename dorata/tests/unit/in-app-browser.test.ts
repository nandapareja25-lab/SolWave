import { describe, expect, it } from "vitest";
import { inAppBrowser } from "@/lib/in-app-browser";

describe("inAppBrowser", () => {
  it("detecta Instagram en iPhone", () => {
    expect(inAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.40.92")).toEqual({ app: "Instagram", os: "ios" });
  });
  it("detecta Facebook y TikTok en Android", () => {
    expect(inAppBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/470.0.0.40.98;]")?.app).toBe("Facebook");
    expect(inAppBrowser("Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 musical_ly_2023405030 BytedanceWebview/d8a21c6")).toEqual({ app: "TikTok", os: "android" });
  });
  it("no se muestra en Safari ni Chrome normales", () => {
    expect(inAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1")).toBeNull();
    expect(inAppBrowser("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36")).toBeNull();
  });
});
