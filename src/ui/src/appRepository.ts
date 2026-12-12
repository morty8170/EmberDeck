// EmberDeck's own GitHub repository ("owner/name") for the feedback form, the example in the GitHub widget and its
// default. One source: RepositoryUrl in src/EmberDeck/EmberDeck.csproj; the host hands it over with "init"
// (app.repository). Empty until then and in the browser preview, so nothing here names a repository by itself.
import { validRepo } from "./featureConfig";

let current = "";

/** Takes the host's value; anything that is not "owner/name" counts as unknown. */
export function setAppRepository(value: unknown): void {
  current = validRepo(value) ? (value as string) : "";
}

export function appRepository(): string {
  return current;
}
