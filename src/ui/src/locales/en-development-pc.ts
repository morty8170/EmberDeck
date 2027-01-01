// English for what only the PC shows of the Development page and the agents' cards: the hint and the invitation of agents that are not
// set up, sessions in a terminal. Loaded with them (see en-development.ts); a phone never fetches it.
import { en } from "./en";

export const enDevelopmentPc: Record<string, string> = {
  "Darf {agent} das tun?": "May {agent} do this?",
  "{agent} wartet wohl im Terminal auf dich": "{agent} is probably waiting for you in the terminal",
  "zuletzt {when} etwas gehört": "last heard of {when}",
  "{agent} ist nicht eingerichtet": "{agent} is not set up",
  "{agent} ist nicht angemeldet": "{agent} is not signed in",
  "{agent} wird gerade eingerichtet": "{agent} is being set up",
  "Lass dir beim Programmieren helfen": "Get help with your code",
  "Claude Code oder Codex arbeiten in deinem Projekt, du siehst hier den Stand.": "Claude Code or Codex work in your project, and you see here how it is going.",
  "Beim nächsten normalen Start von EmberDeck sind sie wieder da.": "They are back with the next normal start of EmberDeck.",
  "Hinweis zu {agent} nicht mehr zeigen": "Do not show the hint about {agent} again",
  "Der Hinweis ist weg. Einrichten kannst du KI-Agenten jederzeit in den Einstellungen.": "The hint is gone. You can set up AI agents in the settings at any time.",
  "Hinweise zu KI-Agenten, die nicht eingerichtet sind": "Hints about AI agents that are not set up",
  "Klein oben auf der Seite „Development“, mit dem Weg zum Einrichten.": "Small at the top of the “Development” page, with the way to set them up.",
};
for (const [german, english] of Object.entries(enDevelopmentPc)) if (!(german in en)) en[german] = english;
