// Setting up a widget right on the card: the markets and GitHub widgets open their choice (symbols with live prices,
// repositories) in a dialog and save each change at once, without going through edit mode.
import { ChartCandlestick, GitBranch, Newspaper } from "lucide-react";
import { ChoiceChips, Dialog } from "./dialogs";
import { FeedEditor, RepoEditor, SymbolEditor } from "./FeatureSettings";
import { IntegrationStatusLine } from "./Integrations";
import { useWidgetEdit } from "./featureHooks";
import type { Widget } from "./types";
import { t } from "./i18n";

export function MarketsSetup({ widget, onClose }: { widget: Widget; onClose: () => void }) {
  const edit = useWidgetEdit(widget.id);
  const currency = widget.config.marketCurrency ?? "EUR";
  return <Dialog wide title={t("Kurse auswählen")} subtitle={t("Tippen und mit + übernehmen; die Kurse erscheinen sofort.")} icon={<ChartCandlestick size={22} />} onClose={onClose}>
    <div className="widget-setup">
      <IntegrationStatusLine topic="markets" />
      <SymbolEditor symbols={widget.config.marketSymbols ?? []} currency={currency}
        onChange={(marketSymbols) => edit((c) => { c.marketSymbols = marketSymbols.length ? marketSymbols : undefined; })} />
      <ChoiceChips label={t("Währung")} value={currency} columns={4} options={[["EUR", "EUR"], ["USD", "USD"], ["GBP", "GBP"], ["CHF", "CHF"]] as const}
        onChange={(next) => edit((c) => { c.marketCurrency = next === "EUR" ? undefined : next; })} />
      <p className="muted">{t("Nur zum Beobachten, keine Anlageberatung. Aktienkurse sind je nach Börse verzögert; das Widget zeigt Quelle und Stand.")}</p>
    </div>
  </Dialog>;
}

export function NewsSetup({ widget, onClose }: { widget: Widget; onClose: () => void }) {
  const edit = useWidgetEdit(widget.id);
  return <Dialog title={t("Feeds")} subtitle={t("RSS- oder Atom-Adresse einfügen; EmberDeck prüft sie vor dem Speichern.")} icon={<Newspaper size={22} />} onClose={onClose}>
    <div className="widget-setup">
      <FeedEditor feeds={widget.config.newsFeeds ?? []} onChange={(newsFeeds) => edit((c) => { c.newsFeeds = newsFeeds.length ? newsFeeds : undefined; })} />
    </div>
  </Dialog>;
}

export function ReposSetup({ widget, onClose }: { widget: Widget; onClose: () => void }) {
  const edit = useWidgetEdit(widget.id);
  return <Dialog title={t("Repositories")} subtitle={t("Öffentliche Repositories gehen ohne Anmeldung.")} icon={<GitBranch size={22} />} onClose={onClose}>
    <div className="widget-setup">
      <IntegrationStatusLine topic="github" />
      <RepoEditor repos={widget.config.githubRepos ?? []} onChange={(githubRepos) => edit((c) => { c.githubRepos = githubRepos.length ? githubRepos : undefined; })} />
    </div>
  </Dialog>;
}
