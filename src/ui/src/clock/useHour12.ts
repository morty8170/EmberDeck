// "Uhrzeit" in the settings: whether times are written with AM and PM (saidAt, timeText in clockTime.ts).
import { useProfile } from "../DeckContext";
export const useHour12 = () => useProfile().settings.clock24 === false;
