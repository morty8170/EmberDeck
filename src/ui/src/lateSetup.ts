// The choice of prices, feeds and repositories right on a card (WidgetSetup.tsx), loaded when one of them opens: with the editors of
// a card's settings they are a larger part. They change the profile, so a phone or tablet never has them (notOnPhone.ts).
import { inCard, lazyPart } from "./lazyPart";
import { notOnPhone } from "./notOnPhone";

const setup = notOnPhone("WidgetSetup.tsx", () => import("./WidgetSetup"));
export const MarketsSetup = lazyPart(() => setup().then((m) => m.MarketsSetup), inCard);
export const NewsSetup = lazyPart(() => setup().then((m) => m.NewsSetup), inCard);
export const ReposSetup = lazyPart(() => setup().then((m) => m.ReposSetup), inCard);
