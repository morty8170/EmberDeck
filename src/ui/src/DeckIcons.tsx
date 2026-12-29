import type { SVGProps } from "react";

/**
 * Own two-tone hardware icons. Outline in currentColor, surfaces in the accent colour at low
 * opacity, details in full accent. Sized by the caller (default 24).
 */
type IconProps = SVGProps<SVGSVGElement> & { size?: number };
const base = (size: number, props: SVGProps<SVGSVGElement>) => ({
  width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6,
  strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, ...props,
});

export function CpuIcon({ size = 24, ...props }: IconProps) {
  return <svg {...base(size, props)}>
    <rect x="5" y="5" width="14" height="14" rx="2.6" fill="var(--accent)" fillOpacity=".18" />
    <rect x="8.6" y="8.6" width="6.8" height="6.8" rx="1.2" fill="var(--accent)" stroke="none" />
    <path d="M9 2.5v2.5M12 2.5v2.5M15 2.5v2.5M9 19v2.5M12 19v2.5M15 19v2.5M2.5 9h2.5M2.5 12h2.5M2.5 15h2.5M19 9h2.5M19 12h2.5M19 15h2.5" />
  </svg>;
}

export function GpuIcon({ size = 24, ...props }: IconProps) {
  return <svg {...base(size, props)}>
    <path d="M2.5 5.5v14" />
    <rect x="4.5" y="6" width="17" height="10.5" rx="2.2" fill="var(--accent)" fillOpacity=".18" />
    <circle cx="10" cy="11.25" r="3.4" />
    <path d="M10 7.85c1.2 1.1 1.2 2.3 0 3.4-1.2 1.1-1.2 2.3 0 3.4M6.6 11.25c1.1-1.2 2.3-1.2 3.4 0 1.1 1.2 2.3 1.2 3.4 0" stroke="var(--accent)" />
    <rect x="15.6" y="9" width="3.6" height="4.5" rx=".8" fill="var(--accent)" stroke="none" />
    <path d="M7 16.5v2.5M9.5 16.5v2.5M12 16.5v2.5M14.5 16.5v2.5M17 16.5v2.5" />
  </svg>;
}

export function RamIcon({ size = 24, ...props }: IconProps) {
  return <svg {...base(size, props)}>
    <path d="M3 7.5h18v8.5H12.9v-1.4h-1.8V16H3z" fill="var(--accent)" fillOpacity=".18" />
    <rect x="5.2" y="9.6" width="2.6" height="3.6" rx=".5" fill="var(--accent)" stroke="none" />
    <rect x="9" y="9.6" width="2.6" height="3.6" rx=".5" fill="var(--accent)" stroke="none" />
    <rect x="13.2" y="9.6" width="2.6" height="3.6" rx=".5" fill="var(--accent)" stroke="none" />
    <rect x="16.9" y="9.6" width="2" height="3.6" rx=".5" fill="var(--accent)" stroke="none" />
    <path d="M5 16v2.5M7.5 16v2.5M10 16v2.5M14 16v2.5M16.5 16v2.5M19 16v2.5" />
  </svg>;
}

/** A memory chip: the graphics card's own memory. */
export function VramIcon({ size = 24, ...props }: IconProps) {
  return <svg {...base(size, props)}>
    <rect x="6" y="3" width="12" height="18" rx="2.2" fill="var(--accent)" fillOpacity=".18" />
    <path d="M10 7.5h4M10 12h4M10 16.5h4" stroke="var(--accent)" strokeWidth={2.8} />
    <path d="M3 6.5h3M3 12h3M3 17.5h3M18 6.5h3M18 12h3M18 17.5h3" />
  </svg>;
}

/** Monitor with a crescent moon: "darken this display". */
export function OledIcon({ size = 24, ...props }: IconProps) {
  return <svg {...base(size, props)}>
    <rect x="2.5" y="4" width="19" height="12.5" rx="2.2" fill="var(--accent)" fillOpacity=".14" />
    <path d="M9 20.5h6M12 16.5v4" />
    <path d="M13.9 7.4a3.6 3.6 0 1 0 2.9 5.6 3 3 0 0 1-2.9-5.6z" fill="var(--accent)" stroke="var(--accent)" strokeWidth="1.1" />
  </svg>;
}

/** Discord logo mark (simple-icons, CC0). Filled, uses currentColor. */
export function DiscordLogo({ size = 24, ...props }: IconProps) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
    <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
  </svg>;
}
