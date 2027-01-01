// The way into a card's settings (lazyWidgetSettings.tsx). The build gives this file a name of its own; WidgetSettings.tsx itself lies in
// a file shared with the options' parts and with the window "Handy & Tablet", which bundleBudget.ts could not tell from what a phone needs.
import type { ComponentProps } from "react";
import { WidgetSettings } from "./WidgetSettings";

export function WidgetSettingsWindow(props: ComponentProps<typeof WidgetSettings>) { return <WidgetSettings {...props} />; }
