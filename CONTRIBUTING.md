# Contributing to EmberDeck

Thank you for helping. EmberDeck is maintained by one person in their spare time, so please be patient with reviews.
Issues and pull requests in English or German are both fine.

## Ways to help

- **Report a bug** or **suggest an idea** with the [issue forms](../../issues/new/choose).
- **Test on your hardware.** Feedback from different touch panels, screen sizes and DPI settings is especially useful.
- **Improve the documentation** in `docs/`.
- **Contribute code.** For larger changes, please open an issue first so we can agree on the approach.

## Set up

```powershell
npm ci --prefix src/ui --ignore-scripts
dotnet build EmberDeck.slnx
powershell -File scripts/security/Install-SecurityTools.ps1   # scanners, SHA-256 checked, into .tools/security
powershell -File scripts/security/Install-Hooks.ps1           # pre-commit and pre-push hooks
```

For the privacy scan, create a **local** file `.security-local/private-patterns.txt` (template:
`scripts/security/private-patterns.example.txt`): one regular expression per line for your Windows user name, your
private e-mail, your PC name and your Home Assistant address. The file is never committed.

More on building, testing and the architecture: [docs/development.md](docs/development.md).

## Before you open a pull request

```powershell
npm test --prefix src/ui
npm run lint --prefix src/ui
npm run build --prefix src/ui
dotnet test tests/EmberDeck.Tests/EmberDeck.Tests.csproj
powershell -File scripts/security/Invoke-SecurityAudit.ps1 -Mode Full
```

Check interface changes in the real host with `scripts/Test-UI.ps1` (it uses temporary data folders, never your own
profile). If you change what the app looks like, renew the
affected pictures with `scripts/showcase/Update-Showcase.ps1 -Only <scene>` and review them.

## Rules

- **No credentials or personal data**, ever: no tokens, keys, certificates, profiles, databases or logs, and no real
  user paths, IP addresses, device or Home Assistant names or e-mail addresses in code, tests, docs or screenshots.
  Use placeholders (`example.com`, `homeassistant.local`, `<user>`); examples only as `*.example.*`.
- **Commit with your GitHub noreply address** (`<id>+<name>@users.noreply.github.com`), not a private one.
- **Dependencies:** explain every new dependency in the pull request; versions are fixed by the lockfiles, install
  scripts stay disabled (`npm ci --ignore-scripts`).
- **GitHub Actions:** pin actions to a full commit SHA, use minimal `permissions`, no `pull_request_target`.
- **Contracts:** host commands, payloads and events are shared between `src/EmberDeck` and `src/ui`. Change both sides,
  the tests and the documentation together.
- **Honest UI:** never replace missing real data with invented values in the product; show what is missing instead.
- **Document what you change:** update `CHANGELOG.md` under *Unreleased* and the relevant guide in `docs/`.
- **Texts in the interface:** write them in German inside `t("…")` and add the English text to
  `src/ui/src/locales/en.ts` (`npm test` fails otherwise). Improvements to the English wording are very welcome.
- `--no-verify` skips the local hooks, but GitHub runs the same checks.

Security problems: please report them privately as described in [SECURITY.md](SECURITY.md).

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE) and that you follow the
[Code of Conduct](CODE_OF_CONDUCT.md).
