// What the phone page takes a device for (device.ts), by what its browser says: a Linux computer with a touch screen is no
// Android phone, and what could be either is only "perhaps Android". Real user agent forms, no real device.
import { describe, expect, it } from "vitest";
import { androidBrowser } from "./appBridge";
import { defaultDeviceName, deviceInfo, needsHomeScreen, type DeviceEnv, type DeviceInfo } from "./device";

const env = (userAgent: string, over: Partial<DeviceEnv> = {}): DeviceEnv => ({ userAgent, maxTouchPoints: 10, width: 1280, height: 800, standalone: false, ...over });
const chrome = (system: string) => `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36`;
const firefox = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";

describe("the kind of device", () => {
  it("knows iPhone, iPad and Android by what they say", () => {
    expect(deviceInfo(env("Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)", { width: 393, height: 852 }))).toEqual({ platform: "iphone", form: "phone", standalone: false });
    expect(deviceInfo(env("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", { maxTouchPoints: 5 })).platform).toBe("ipad");
    expect(deviceInfo(env("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", { maxTouchPoints: 0 })).platform).toBe("other");
    const phone = deviceInfo(env(chrome("Linux; Android 15; K"), { width: 412, height: 915, system: "Linux armv81" }));
    // Said outright: no doubt, so no way out on the app's page.
    expect(phone).toEqual({ platform: "android", form: "phone", standalone: false });
    expect(androidBrowser(phone)).toBe(true);
    // A tablet asking for desktop pages whose client hint still says Android.
    expect(deviceInfo(env(chrome("X11; Linux x86_64"), { system: "Linux armv81", hint: "Android" }))).toEqual({ platform: "android", form: "tablet", standalone: false });
  });

  it("a Linux laptop with a touch screen is a computer, without any doubt", () => {
    for (const [ua, system] of [[chrome("X11; Linux x86_64"), "Linux x86_64"], [firefox, "Linux x86_64"], ["Mozilla/5.0 (X11; Linux i686)", "Linux i686"]] as const) {
      const laptop = deviceInfo(env(ua, { system, hint: "Linux" }));
      expect(laptop, ua).toEqual({ platform: "other", form: "tablet", standalone: false });
      expect(androidBrowser(laptop), ua).toBe(false);
      expect(defaultDeviceName(laptop), ua).toBeNull();
    }
    // Without a touch screen it never was a question.
    expect(deviceInfo(env(chrome("X11; Linux aarch64"), { maxTouchPoints: 0, system: "Linux aarch64" })).maybeAndroid).toBeUndefined();
  });

  it("what could be an Android tablet or a Raspberry Pi is only perhaps Android", () => {
    for (const system of ["Linux armv81", "Linux aarch64", "Linux armv7l", "", undefined]) {
      const device = deviceInfo(env(chrome("X11; Linux x86_64"), { system }));
      expect(device, String(system)).toEqual({ platform: "other", form: "tablet", standalone: false, maybeAndroid: true });
      // Not Android for the note on the app, the name and what the PC is told.
      expect(androidBrowser(device)).toBe(false);
      expect(defaultDeviceName(device)).toBeNull();
    }
  });
});

// ---- One row per device and browser: what it says about itself, its page and its whole screen ----
const safari = (system: string, tail = "Version/18.5 Mobile/15E148 Safari/604.1") => `Mozilla/5.0 (${system}) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;
const iphone = safari("iPhone; CPU iPhone OS 18_5 like Mac OS X");
/** iPadOS, and an iPhone that asks for desktop pages: word for word a Mac's Safari. */
const macintosh = safari("Macintosh; Intel Mac OS X 10_15_7", "Version/18.5 Safari/605.1.15");
const mobile = (system: string, browser = "") => `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) ${browser}Chrome/140.0.0.0 Mobile Safari/537.36`;
const samsungDesktop = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Safari/537.36";
const webview = (kind: "" | "Mobile ") => `Mozilla/5.0 (Linux; Android 15; K Build/AB1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 ${kind}Safari/537.36`;

type Size = readonly [number, number];
interface Row { device: string; ua: string; page: Size; screen: Size; is: Partial<DeviceInfo>; touch?: number; standalone?: boolean; system?: string; hint?: string }
const arm = "Linux armv81";
const isPhone = { platform: "iphone", form: "phone" } as const, isPad = { platform: "ipad", form: "tablet" } as const;
const isAndroid = { platform: "android", form: "phone" } as const, isAndroidTablet = { platform: "android", form: "tablet" } as const;
const rows: Row[] = [
  // iPhone: iOS never turns its screen.
  { device: "iPhone, Safari", ua: iphone, page: [393, 659], screen: [393, 852], system: "iPhone", is: isPhone },
  { device: "iPhone, Safari, turned", ua: iphone, page: [852, 343], screen: [393, 852], system: "iPhone", is: isPhone },
  { device: "iPhone, from the home screen", ua: safari("iPhone; CPU iPhone OS 18_5 like Mac OS X", "Mobile/15E148"), page: [393, 852], screen: [393, 852], standalone: true, system: "iPhone", is: { ...isPhone, standalone: true } },
  { device: "iPhone asking for desktop pages", ua: macintosh, page: [980, 1643], screen: [393, 852], system: "MacIntel", is: isPhone },
  { device: "iPhone asking for desktop pages, turned", ua: macintosh, page: [980, 394], screen: [393, 852], system: "MacIntel", is: isPhone },
  { device: "large iPhone asking for desktop pages", ua: macintosh, page: [440, 789], screen: [440, 956], system: "MacIntel", is: isPhone },
  { device: "small iPhone asking for desktop pages", ua: macintosh, page: [375, 553], screen: [375, 667], system: "MacIntel", is: isPhone },
  // iPad: the smallest is 744 points across.
  { device: "iPad", ua: macintosh, page: [820, 1106], screen: [820, 1180], system: "MacIntel", is: isPad },
  { device: "iPad mini", ua: macintosh, page: [744, 1059], screen: [744, 1133], system: "MacIntel", is: isPad },
  { device: "iPad mini, turned", ua: macintosh, page: [1133, 670], screen: [744, 1133], system: "MacIntel", is: isPad },
  { device: "iPad, a narrow window beside another app", ua: macintosh, page: [375, 1106], screen: [820, 1180], system: "MacIntel", is: isPad },
  { device: "iPad asking for phone pages", ua: safari("iPad; CPU OS 18_5 like Mac OS X"), page: [820, 1106], screen: [820, 1180], system: "iPad", is: isPad },
  { device: "iPad, from the home screen", ua: safari("Macintosh; Intel Mac OS X 10_15_7", "Mobile/15E148"), page: [820, 1180], screen: [820, 1180], standalone: true, system: "MacIntel", is: { ...isPad, standalone: true } },
  // Android phones.
  { device: "Android phone, Chrome", ua: mobile("Linux; Android 10; K"), page: [412, 785], screen: [412, 915], system: arm, hint: "Android", is: isAndroid },
  { device: "Android phone, Chrome, turned", ua: mobile("Linux; Android 10; K"), page: [883, 332], screen: [915, 412], system: arm, is: isAndroid },
  { device: "Android phone, Samsung Internet", ua: mobile("Linux; Android 10; K", "SamsungBrowser/28.0 "), page: [360, 640], screen: [360, 780], system: arm, is: isAndroid },
  { device: "Android phone, Firefox", ua: "Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0", page: [412, 780], screen: [412, 915], system: "Linux aarch64", is: isAndroid },
  // Chrome's desktop pages are 980 px wide and say "Linux": the screen still tells the phone, the rest stays a question.
  { device: "Android phone asking for desktop pages, Chrome", ua: chrome("X11; Linux x86_64"), page: [980, 1867], screen: [412, 915], system: arm, is: { platform: "other", form: "phone", maybeAndroid: true } },
  { device: "Android phone asking for desktop pages, Samsung Internet", ua: samsungDesktop, page: [980, 1743], screen: [360, 780], system: arm, is: isAndroid },
  // Android tablets.
  { device: "Android tablet, Chrome", ua: chrome("Linux; Android 10; K"), page: [800, 1159], screen: [800, 1280], system: arm, is: isAndroidTablet },
  { device: "Android tablet asking for desktop pages, Chrome", ua: chrome("X11; Linux x86_64"), page: [1280, 679], screen: [1280, 800], system: arm, is: { platform: "other", form: "tablet", maybeAndroid: true } },
  { device: "Android tablet asking for desktop pages, Samsung Internet", ua: samsungDesktop, page: [1280, 655], screen: [1280, 800], system: arm, is: isAndroidTablet },
  { device: "Android tablet asking for desktop pages, Firefox", ua: firefox, page: [1280, 690], screen: [1280, 800], system: arm, is: { platform: "other", form: "tablet", maybeAndroid: true } },
  { device: "Android tablet, a narrow window beside another app", ua: chrome("Linux; Android 10; K"), page: [400, 679], screen: [1280, 800], system: arm, is: isAndroidTablet },
  // A foldable phone is what it is right now.
  { device: "foldable phone, closed", ua: mobile("Linux; Android 10; K"), page: [384, 742], screen: [384, 899], system: arm, is: isAndroid },
  { device: "foldable phone, open", ua: mobile("Linux; Android 10; K"), page: [841, 580], screen: [841, 701], system: arm, is: isAndroidTablet },
  // The EmberDeck app.
  { device: "EmberDeck app on a phone", ua: webview("Mobile "), page: [412, 915], screen: [412, 915], system: arm, is: isAndroid },
  { device: "EmberDeck app on a tablet", ua: webview(""), page: [1280, 800], screen: [1280, 800], system: arm, is: isAndroidTablet },
  // Computers with a touch screen: no phone and no tablet to help with. Here the window counts, not the screen.
  { device: "Windows laptop with a touch screen", ua: chrome("Windows NT 10.0; Win64; x64") + " Edg/140.0.0.0", page: [1536, 730], screen: [1536, 864], touch: 10, system: "Win32", hint: "Windows", is: { platform: "other", form: "tablet" } },
  { device: "Windows laptop with a touch screen, a narrow window", ua: chrome("Windows NT 10.0; Win64; x64"), page: [480, 730], screen: [1536, 864], touch: 10, system: "Win32", is: { platform: "other", form: "phone" } },
  { device: "Windows laptop, Samsung Internet", ua: samsungDesktop.replace("X11; Linux x86_64", "Windows NT 10.0; Win64; x64"), page: [1536, 730], screen: [1536, 864], touch: 10, system: "Win32", is: { platform: "other", form: "tablet" } },
  { device: "ChromeOS", ua: chrome("X11; CrOS x86_64 14541.0.0"), page: [1366, 641], screen: [1366, 768], touch: 10, system: "Linux x86_64", hint: "Chrome OS", is: { platform: "other", form: "tablet" } },
  { device: "ChromeOS on an ARM processor", ua: chrome("X11; CrOS aarch64 14541.0.0"), page: [1200, 1900], screen: [1200, 2000], touch: 10, system: arm, is: { platform: "other", form: "tablet" } },
  { device: "Mac", ua: macintosh, page: [1440, 789], screen: [1440, 900], touch: 0, system: "MacIntel", is: { platform: "other", form: "tablet" } },
];

describe("real user agents with their page and their whole screen", () => {
  it.each(rows)("$device", ({ ua, page, screen, is, touch = 5, standalone = false, system, hint }) => {
    const read = (width: number, height: number) => deviceInfo({ userAgent: ua, maxTouchPoints: touch, width: page[0], height: page[1], screen: { width, height }, standalone, system, hint });
    expect(read(screen[0], screen[1])).toEqual({ standalone: false, ...is });
    // iOS turns only the page, Android the screen as well: either way round it is the same device.
    expect(read(screen[1], screen[0])).toEqual({ standalone: false, ...is });
  });

  it("an iPhone asking for desktop pages gets the iPhone's help, not the iPad's", () => {
    const page = { maxTouchPoints: 5, width: 980, height: 1643, system: "MacIntel" };
    const phone = deviceInfo(env(macintosh, { ...page, screen: { width: 393, height: 852 } }));
    expect(defaultDeviceName(phone)).toBe("iPhone");
    expect(needsHomeScreen(phone)).toBe(true);
    // A browser that keeps its screen to itself: an iPad, as before.
    expect(deviceInfo(env(macintosh, page)).platform).toBe("ipad");
    expect(deviceInfo(env(macintosh, { ...page, screen: { width: 0, height: 0 } })).platform).toBe("ipad");
  });
});
