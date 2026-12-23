// English texts of the games, Steam friends and GitHub cards on phones and tablets (widgets/GamesDirect.tsx,
// widgets/FriendsDirect.tsx, widgets/GitHubDirect.tsx). Loaded with those lazy parts, not with the start
// (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one there); every
// module that shows one of them imports it (src/i18n.test.ts).
import { en } from "./en";

export const enCardsPlay: Record<string, string> = {
  // The game being played: the rate below which only the slowest 1 % and 0.1 % of the frames fall.
  "1 % Low": "1% low",
  "0,1 % Low": "0.1% low",
  // A Steam friend's details: what opens on the PC.
  "Chat am PC öffnen": "Open chat on the PC",
  "Profil am PC öffnen": "Open profile on the PC",
  // Not all friends came from Steam, on a card too narrow for the whole sentence.
  "Nicht alle geladen": "Not all loaded",
  // GitHub: the pull requests' number on the card (short, developers say it in both languages).
  "PRs": "PRs",
  // The hourly limit and numbers that are not today's, on a card too narrow for the whole sentence.
  "GitHub-Limit bis {time}": "GitHub limit until {time}",
  "Limit bis {time}": "Limit until {time}",
  "Limit": "Limit",
  "Alter Stand": "Last known",
  // Why a repository has no values, where the whole sentence has no room.
  "GitHub-Limit": "GitHub limit",
};

for (const [german, english] of Object.entries(enCardsPlay)) if (!(german in en)) en[german] = english;
