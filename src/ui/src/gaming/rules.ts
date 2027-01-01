// From when on a temperature is marked, on the Gaming page and in the hardware details (Temperature.tsx). Everything else there is a value and
// nothing but a value: no words about how good or bad it is.

/** The parts of the PC with a temperature, and from how many °C on it is marked. */
export type HotPart = "cpu" | "gpu";
export const hotFrom: Record<HotPart, number> = { cpu: 88, gpu: 90 };
/** Once marked it stays so for two degrees more, so one that sways around its mark does not blink every two seconds. */
const COOLER = 2;

/** `was`: it is marked already. By whole degrees, as they stand there. */
export const isHot = (part: HotPart, temperature: number | null | undefined, was = false) => temperature != null && Math.round(temperature) >= hotFrom[part] - (was ? COOLER : 0);
