// Stepping of the theme decoration without a browser: fake animations, elements and document.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followDecor, startDecorThrottle } from "./decorThrottle";

class FakeAnimation {
  writes = 0;
  playState: "running" | "paused" | "idle" = "running";
  private time = 0;
  constructor(public effect: { target: FakeElement }) {}
  get currentTime() { return this.time; }
  set currentTime(value: number) { this.time = value; this.writes++; }
  pause() { this.playState = "paused"; }
  play() { this.playState = "running"; }
}
class FakeElement {
  animations: FakeAnimation[] = [];
  constructor(private inside: string[]) {}
  closest(selector: string) { return selector.split(",").map((s) => s.trim()).some((s) => this.inside.includes(s)) ? this : null; }
  getAnimations(_options?: { subtree?: boolean }) { return this.animations; }
  animate() { const a = new FakeAnimation({ target: this }); this.animations.push(a); return a; }
}
class FakeDocument {
  hidden = false;
  scans = 0;
  elements: FakeElement[] = [];
  private listeners = new Map<string, ((event: Event) => void)[]>();
  getAnimations() { this.scans++; return this.elements.flatMap((e) => e.animations); }
  addEventListener(name: string, fn: (event: Event) => void) { this.listeners.set(name, [...(this.listeners.get(name) ?? []), fn]); }
  removeEventListener(name: string, fn: (event: Event) => void) { this.listeners.set(name, (this.listeners.get(name) ?? []).filter((f) => f !== fn)); }
  dispatch(name: string, target?: FakeElement) { for (const fn of this.listeners.get(name) ?? []) fn({ target } as unknown as Event); }
}

describe("decoration stepping", () => {
  let doc: FakeDocument, background: FakeAnimation, particle: FakeAnimation, control: FakeAnimation;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "performance"] });
    // Element is what the throttle checks with instanceof for events; the fakes stand in for it.
    vi.stubGlobal("Element", FakeElement);
    doc = new FakeDocument();
    const wall = new FakeElement([".dashboard-wallpaper"]), front = new FakeElement([".theme-front"]), button = new FakeElement([".app"]);
    doc.elements.push(wall, front, button);
    background = wall.animate(); particle = front.animate(); control = button.animate();
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const start = () => startDecorThrottle(24, doc as unknown as Document);

  it("collects the animations once instead of searching the document on every step", () => {
    const throttle = start();
    const before = doc.scans;
    vi.advanceTimersByTime(1000);
    // Until 0.25: document.getAnimations() 24 times a second (each forces a style recalculation).
    expect(doc.scans - before).toBe(0);
    vi.advanceTimersByTime(3000);
    expect(doc.scans - before).toBe(1);
    throttle.stop();
  });

  it("steps particles at 24 and the background under the cards at 8 per second, never controls", () => {
    const throttle = start();
    particle.writes = background.writes = 0;
    vi.advanceTimersByTime(1000);
    expect(particle.writes).toBeGreaterThanOrEqual(23);
    expect(background.writes).toBeGreaterThanOrEqual(7);
    expect(background.writes).toBeLessThanOrEqual(9);
    expect(control.writes).toBe(0);
    expect(control.playState).toBe("running");
    throttle.stop();
  });

  it("takes over an animation of a pseudo-element as soon as it starts, also while paused", () => {
    const throttle = start();
    throttle.setPaused(true);
    // The browser lists it only with the subtree; its start event names the decoration it belongs to.
    const decor = new FakeElement([".surface-decor"]), wave = decor.animate();
    decor.getAnimations = (options?: { subtree?: boolean }) => options?.subtree ? decor.animations : [];
    doc.dispatch("animationstart", decor);
    expect(wave.playState).toBe("paused");
    throttle.stop();
  });

  it("does nothing while paused and resumes where the motion stopped", () => {
    const throttle = start();
    vi.advanceTimersByTime(500);
    throttle.setPaused(true);
    const frozen = particle.currentTime, scans = doc.scans, writes = particle.writes;
    vi.advanceTimersByTime(10_000);
    // Until 0.25 the step ran on 24 times a second in standby and while gaming.
    expect(particle.writes).toBe(writes);
    expect(doc.scans).toBe(scans);
    throttle.setPaused(false);
    expect(particle.currentTime).toBeCloseTo(frozen, 0);
    vi.advanceTimersByTime(1000);
    expect(particle.currentTime - frozen).toBeGreaterThan(900);
    expect(particle.currentTime - frozen).toBeLessThan(1100);
    throttle.stop();
  });

  it("takes over new decoration at once, also while paused", () => {
    const throttle = start();
    throttle.setPaused(true);
    const mascot = new FakeElement([".theme-front"]);
    doc.elements.push(mascot);
    const animation = mascot.animate();
    doc.dispatch("animationstart", mascot);
    expect(animation.playState).toBe("paused");
    throttle.stop();
    expect(animation.playState).toBe("running");
  });

  it("stops while the window is hidden", () => {
    const throttle = start();
    doc.hidden = true; doc.dispatch("visibilitychange");
    const writes = particle.writes;
    vi.advanceTimersByTime(5000);
    expect(particle.writes).toBe(writes);
    doc.hidden = false; doc.dispatch("visibilitychange");
    vi.advanceTimersByTime(1000);
    expect(particle.writes).toBeGreaterThan(writes + 20);
    throttle.stop();
  });

  it("takes followers along with every step, and leaves them alone while paused", () => {
    const throttle = start();
    const times: number[] = [];
    const leave = followDecor((now) => times.push(now));
    vi.advanceTimersByTime(1000);
    expect(times.length).toBeGreaterThanOrEqual(23);
    expect(times.length).toBeLessThanOrEqual(25);
    expect(times.at(-1)! - times[0]).toBeGreaterThan(900);
    throttle.setPaused(true);
    const count = times.length;
    vi.advanceTimersByTime(5000);
    expect(times.length).toBe(count);
    throttle.setPaused(false);
    leave();
    const resumed = times.length;
    vi.advanceTimersByTime(1000);
    expect(times.length).toBe(resumed);
    throttle.stop();
  });
});
