import "../locales/en-center";
// Ways to begin a task without a keyboard: each puts a whole sentence into the field of a new task, which can be changed. In the
// KI-Center (NewTask.tsx) and on the Development page.
import { t } from "../i18n";

export const starters = () => [
  { label: t("Projekt erklären"), text: t("Erklär mir dieses Projekt in einfachen Worten: Was macht es, wie ist es aufgebaut und wo fange ich am besten an? Ändere nichts.") },
  { label: t("Fehler suchen"), text: t("Such in diesem Projekt nach Fehlern. Nenn mir die wichtigsten, wo sie stehen und wie man sie behebt. Ändere noch nichts.") },
  { label: t("Tests reparieren"), text: t("Führ die Tests dieses Projekts aus und reparier, was nicht funktioniert. Sag mir danach kurz, was du geändert hast.") },
];
