# Screen fit on the REAL EmberDeck host with demo data (src/ui/showcase/fit.showcase.ts): every dashboard template and
# fixed view at many screen sizes, landscape and portrait, with Windows scaling and EmberDeck's display size. Fails when
# anything sticks out of the window; details in artifacts/qa/fit-<language>/summary.txt and report.json, a screenshot per
# failure. Uses its own empty --data-dir, like the showcase; the real profile is never touched and nothing is published.
#   -Target phone   the phone and tablet page instead (src/ui/showcase/phonefit.showcase.ts): every widget kind and every
#                   template on phone and tablet sizes, upright and turned, full screen and in a browser, four text sizes;
#                   fails when a widget is cut off, scrolls inside its card or keeps switching its level
#                   (artifacts/qa/phonefit-<language>/).
#   -Sweep          (-Target panel) instead: every widget on the dashboard itself (src/ui/showcase/panelfit.showcase.ts):
#                   each kind, its variants (clock designs, hardware views, built widgets ...) and its states (empty, many
#                   entries ...) at every size from the smallest one on, turned and upright, on eight window sizes; fails
#                   when text is cut off or broken, a list ends in the middle of a row, parts lie on each other or a control
#                   cannot be hit. Results in artifacts/qa/panelfit-<language>/: sweep.txt (one table per widget, below it
#                   what was found and hints for the eye), report.json. -Look, -Kinds, -Design glass, -Light and -TextSize
#                   switch it on as well:
#     -Look                     adds contact sheets: all sizes of a widget in one window on one picture (sheet-*.png)
#     -Kinds clock,notes:many   only these kinds with all their variants and states, or only these labels
#     -Only 1540x720,480x800    only these windows   -Quick   three windows, without the extra states
#     -Design glass, -Light, -TextSize 1.4   another design, the light scheme, another text size (0.8 to 1.4); the folder
#                               gets their names, e.g. panelfit-en-glass
#   -SkipBuild   reuse the last build   -Quick   only 100 %, 150 % and 200 % (faster; used by Prepare-Release)
#   -Language en|de|both
#   -Only minimal,views   only these templates (id prefix) or "views" for the fixed views
#   -Only matrix-all,preset-balanced   (-Target phone) only these targets (id prefix)
#   -Kinds clock,weather   (-Target phone) only these widget kinds in the matrix and in the sweep
#   -Sweep   (-Target phone) instead: every size of each kind, not only the three the editor offers (sweep.txt: one table
#            per kind, form and side); -Look adds contact sheets of all sizes (sheet-*.png)
#   -Family   (-Target phone) only pictures: the cards of all kinds at the same size beside each other (family-*.png)
#   -Design glass   (-Target phone) in the Glass design instead of Classic
#   -MinSizes   (-Target phone) instead: the smallest size of every kind per form, turned and upright (min-sizes.json,
#               to compare with "Klein" in src/ui/src/devices/layout/sizes.ts)
#   -NormalSizes   (-Target phone) instead: the smallest card that shows each direct-control widget's normal controls
#               whole (normal-sizes.json: box and box / --font-scale, the values of the *NormalSize constants,
#               src/ui/src/widgets/direct/README.md step 1); -Only media,discord limits it to these entries; with
#               $env:EMBERDECK_PHONEFIT_NORMAL_TEXT = '1.4' at the largest text size (the constants take the larger value)
#   -Shards 2   that many hosts (ports -Port, -Port+1, ...) check their share of the templates and views at the same time
#               (fit.showcase.ts, EMBERDECK_FIT_SHARD); together exactly what one host checks. 1 = one host as before.
param([switch]$SkipBuild, [switch]$Quick, [string]$Only, [int]$Port = 9232, [ValidateSet('en', 'de', 'both')][string]$Language = 'en', [ValidateRange(1, 4)][int]$Shards = 2,
    [ValidateSet('panel', 'phone')][string]$Target = 'panel', [switch]$MinSizes, [switch]$NormalSizes, [switch]$Sweep, [switch]$Look, [switch]$Family, [string]$Kinds,
    [ValidateSet('classic', 'glass')][string]$Design = 'classic', [switch]$Light, [ValidateRange(0.8, 1.4)][double]$TextSize = 1)
if ($MinSizes -and $Target -ne 'phone') { throw '-MinSizes belongs to -Target phone.' }
if ($NormalSizes -and $Target -ne 'phone') { throw '-NormalSizes belongs to -Target phone.' }
if ($Family -and $Target -ne 'phone') { throw '-Family belongs to -Target phone.' }
if (($Light -or $TextSize -ne 1) -and $Target -ne 'panel') { throw '-Light and -TextSize belong to -Target panel.' }
# The widgets of the dashboard one by one instead of its templates and views.
$cards = $Target -eq 'panel' -and ($Sweep -or $Look -or $Kinds -or $Light -or $TextSize -ne 1 -or $Design -ne 'classic')
$textSizeName = $TextSize.ToString([Globalization.CultureInfo]::InvariantCulture)
# One host measures every entry in turn (the search is not split into shares).
if ($NormalSizes) { $Shards = 1 }
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Push-Location -LiteralPath $root
$failures = @()
try {
    if (-not $SkipBuild) {
        npm run build --prefix src/ui
        if ($LASTEXITCODE) { throw 'UI build failed' }
        dotnet build src/EmberDeck/EmberDeck.csproj --nologo -v:q
        if ($LASTEXITCODE) { throw 'Host build failed' }
    }
    $hostPath = Join-Path $root 'src/EmberDeck/bin/Debug/net10.0-windows10.0.19041.0/EmberDeck.exe'
    $languages = if ($Language -eq 'both') { @('en', 'de') } else { @($Language) }
    # Playwright takes the file as a pattern: "fit.showcase.ts" alone would also run phonefit.showcase.ts.
    $spec = if ($Target -eq 'phone') { 'phonefit\.showcase\.ts' } elseif ($cards) { 'panelfit\.showcase\.ts' } else { '\bfit\.showcase\.ts' }
    $kind = if ($Target -eq 'phone') { 'phonefit' } elseif ($cards) { 'panelfit' } else { 'fit' }
    $style = if ($cards) { "$(if ($Design -ne 'classic') { "-$Design" })$(if ($Light) { '-light' })$(if ($TextSize -ne 1) { "-text$textSizeName" })" } else { '' }
    foreach ($lang in $languages) {
        # Fresh results: old screenshots must not look like new failures.
        $qa = Join-Path $root "artifacts/qa/$kind-$lang$style"
        Remove-Item -Recurse -Force $qa -ErrorAction SilentlyContinue
        $hosts = @()
        try {
            for ($shard = 1; $shard -le $Shards; $shard++) {
                $p = $Port + $shard - 1
                for ($wait = 0; $wait -lt 30 -and (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue); $wait++) { Start-Sleep -Milliseconds 500 }
                if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) { throw "Port $p is in use." }
                $data = Join-Path $env:TEMP ('EmberDeck-fit-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
                New-Item -ItemType Directory -Force $data | Out-Null
                # --no-agents: the check never asks Codex or Claude with this PC's accounts.
                $hostProcess = Start-Process -FilePath $hostPath -ArgumentList "--inspect-ui=$p", "--data-dir=$data", "--language=$lang", '--no-agents' -WindowStyle Hidden -PassThru
                $hosts += [pscustomobject]@{ shard = $shard; port = $p; data = $data; process = $hostProcess; run = $null; log = (Join-Path $env:TEMP "EmberDeck-$kind-$lang-$shard-$PID.log") }
            }
            foreach ($h in $hosts) {
                $ready = $false
                for ($i = 0; $i -lt 60; $i++) {
                    try { $null = Invoke-WebRequest -Uri "http://127.0.0.1:$($h.port)/json/version" -TimeoutSec 1 -UseBasicParsing; $ready = $true; break }
                    catch { Start-Sleep -Milliseconds 250 }
                }
                if (-not $ready) { throw "Fit host on port $($h.port) did not open its DevTools port." }
            }
            # One Playwright run per host, at the same time; each writes its own findings folder and test output.
            foreach ($h in $hosts) {
                $env:EMBERDECK_SHOWCASE_PORT = "$($h.port)"; $env:EMBERDECK_SHOWCASE_LANG = $lang
                $env:EMBERDECK_FIT_SHARD = "$($h.shard)/$Shards"; $env:EMBERDECK_QA_OUT = Join-Path $qa "shard-$($h.shard)"
                if ($Quick) { $env:EMBERDECK_FIT_QUICK = '1' } else { Remove-Item Env:EMBERDECK_FIT_QUICK -ErrorAction SilentlyContinue }
                if ($Only) { $env:EMBERDECK_FIT_ONLY = $Only } else { Remove-Item Env:EMBERDECK_FIT_ONLY -ErrorAction SilentlyContinue }
                if ($MinSizes) { $env:EMBERDECK_PHONEFIT_SEARCH = '1' } else { Remove-Item Env:EMBERDECK_PHONEFIT_SEARCH -ErrorAction SilentlyContinue }
                if ($NormalSizes) { $env:EMBERDECK_PHONEFIT_NORMAL = '1' } else { Remove-Item Env:EMBERDECK_PHONEFIT_NORMAL -ErrorAction SilentlyContinue }
                if ($Sweep) { $env:EMBERDECK_PHONEFIT_SWEEP = '1' } else { Remove-Item Env:EMBERDECK_PHONEFIT_SWEEP -ErrorAction SilentlyContinue }
                if ($Look) { $env:EMBERDECK_PHONEFIT_LOOK = '1' } else { Remove-Item Env:EMBERDECK_PHONEFIT_LOOK -ErrorAction SilentlyContinue }
                if ($Family) { $env:EMBERDECK_PHONEFIT_FAMILY = '1' } else { Remove-Item Env:EMBERDECK_PHONEFIT_FAMILY -ErrorAction SilentlyContinue }
                if ($Kinds) { $env:EMBERDECK_FIT_KINDS = $Kinds } else { Remove-Item Env:EMBERDECK_FIT_KINDS -ErrorAction SilentlyContinue }
                if ($Target -eq 'phone') { $env:EMBERDECK_PHONEFIT_DESIGN = $Design }
                if ($cards) {
                    $env:EMBERDECK_PANELFIT_DESIGN = $Design; $env:EMBERDECK_PANELFIT_TEXT = $textSizeName
                    if ($Light) { $env:EMBERDECK_PANELFIT_SCHEME = 'light' } else { Remove-Item Env:EMBERDECK_PANELFIT_SCHEME -ErrorAction SilentlyContinue }
                    if ($Look) { $env:EMBERDECK_PANELFIT_LOOK = '1' } else { Remove-Item Env:EMBERDECK_PANELFIT_LOOK -ErrorAction SilentlyContinue }
                }
                $command = "npx playwright test -c playwright.showcase.config.ts $spec --output ../../artifacts/showcase/test-results-$kind-$lang-$($h.shard) > `"$($h.log)`" 2>&1"
                $h.run = Start-Process -FilePath "$env:SystemRoot\System32\cmd.exe" -ArgumentList '/d', '/c', $command -WorkingDirectory (Join-Path $root 'src/ui') -WindowStyle Hidden -PassThru
                $null = $h.run.Handle   # keeps the exit code readable after the process ended (Windows PowerShell 5.1)
            }
            $failed = $false
            foreach ($h in $hosts) {
                $h.run.WaitForExit()
                Write-Host "-- share $($h.shard)/$Shards (port $($h.port))"
                Get-Content -LiteralPath $h.log -Encoding utf8 -ErrorAction SilentlyContinue | Where-Object { $_ -match '^\s+(ok|x|-)\s+\d|passed|failed|skipped|Error|finding' } | ForEach-Object { Write-Host $_ }
                if ($h.run.ExitCode) { $failed = $true }
            }
            # One report as before: findings of all shares together, their pictures in one folder.
            $all = @(foreach ($h in $hosts) {
                $part = Join-Path $qa "shard-$($h.shard)/report.json"
                # foreach: Windows PowerShell 5.1 hands a JSON array over as one object.
                if (Test-Path -LiteralPath $part) { foreach ($finding in ([IO.File]::ReadAllText($part) | ConvertFrom-Json)) { $finding } } else { $failed = $true }
            })
            $screens = (Get-Content -LiteralPath (Join-Path $qa 'shard-1/summary.txt') -TotalCount 1 -ErrorAction SilentlyContinue)
            foreach ($h in $hosts) { Get-ChildItem (Join-Path $qa "shard-$($h.shard)") -Include *.png, min-sizes.json, normal-sizes.json, debug.json -Recurse -ErrorAction SilentlyContinue | Move-Item -Destination $qa -Force }
            $utf8 = New-Object Text.UTF8Encoding($false)
            if ($Sweep -or $cards) {
                $tables =@(foreach ($h in $hosts) { $part = Join-Path $qa "shard-$($h.shard)/sweep.txt"; if (Test-Path -LiteralPath $part) { [IO.File]::ReadAllText($part) } })
                [IO.File]::WriteAllText((Join-Path $qa 'sweep.txt'), ($tables -join ''), $utf8)
                Write-Host ($tables -join '')
            }
            [IO.File]::WriteAllText((Join-Path $qa 'report.json'), (ConvertTo-Json -InputObject @($all) -Depth 4), $utf8)
            # The phone check counts by widget kind (its targets are layouts of many kinds) and keeps each share's lines
            # with the screens, text sizes and layouts of every finding; the panel's counts by template.
            $counts = @($all | Group-Object { "$($_.problem): $(if ($Target -eq 'phone') { $_.kind } else { $_.target })" } | Sort-Object Count -Descending | ForEach-Object { "$($_.Count)`t$($_.Name)" })
            if ($Target -eq 'phone') {
                $counts += @(foreach ($h in $hosts) { Get-Content -LiteralPath (Join-Path $qa "shard-$($h.shard)/summary.txt") -Encoding utf8 -ErrorAction SilentlyContinue | Select-Object -Skip 1 | ForEach-Object { "share $($h.shard)`t$_" } })
            }
            [IO.File]::WriteAllLines((Join-Path $qa 'summary.txt'), @($screens) + $counts, $utf8)
            foreach ($h in $hosts) { Remove-Item -Recurse -Force (Join-Path $qa "shard-$($h.shard)") -ErrorAction SilentlyContinue }
            if ($failed) { $failures += $lang }
            Write-Host "Findings ($lang): artifacts/qa/$kind-$lang$style/summary.txt"
        } finally {
            foreach ($h in $hosts) {
                if ($h.run -and -not $h.run.HasExited) { Stop-Process -Id $h.run.Id -ErrorAction SilentlyContinue }
                if ($h.process -and -not $h.process.HasExited) {
                    # A hidden host has no main window to close: it is stopped at once.
                    if (-not ($h.process.CloseMainWindow() -and $h.process.WaitForExit(5000))) { Stop-Process -Id $h.process.Id }
                }
                $data = $h.data
                & (Join-Path $PSScriptRoot 'Remove-HostData.ps1') -Path $data
                Remove-Item -LiteralPath $h.log -ErrorAction SilentlyContinue
            }
            Remove-Item Env:EMBERDECK_SHOWCASE_PORT, Env:EMBERDECK_SHOWCASE_LANG, Env:EMBERDECK_FIT_QUICK, Env:EMBERDECK_FIT_ONLY, Env:EMBERDECK_FIT_SHARD, Env:EMBERDECK_QA_OUT, Env:EMBERDECK_PHONEFIT_SEARCH, Env:EMBERDECK_PHONEFIT_NORMAL,
                Env:EMBERDECK_PHONEFIT_SWEEP, Env:EMBERDECK_PHONEFIT_LOOK, Env:EMBERDECK_PHONEFIT_FAMILY, Env:EMBERDECK_PHONEFIT_DESIGN, Env:EMBERDECK_FIT_KINDS,
                Env:EMBERDECK_PANELFIT_LOOK, Env:EMBERDECK_PANELFIT_DESIGN, Env:EMBERDECK_PANELFIT_SCHEME, Env:EMBERDECK_PANELFIT_TEXT -ErrorAction SilentlyContinue
        }
    }
} finally { Pop-Location }
if ($Target -eq 'phone') {
    if ($failures.Count) { Write-Host "FAIL  Phone fit: a widget is cut off or scrolls inside its card ($($failures -join ', '))." -ForegroundColor Red; exit 1 }
    Write-Host 'PASS  Phone fit: every widget fits its card on every tested phone and tablet size.' -ForegroundColor Green
    exit 0
}
if ($cards) {
    if ($failures.Count) { Write-Host "FAIL  Widget fit: a widget does not fit its card on the dashboard, see sweep.txt ($($failures -join ', '))." -ForegroundColor Red; exit 1 }
    Write-Host 'PASS  Widget fit: every tested widget fits its card on the dashboard at every tested size.' -ForegroundColor Green
    exit 0
}
if ($failures.Count) { Write-Host "FAIL  Screen fit: something sticks out of the window ($($failures -join ', '))." -ForegroundColor Red; exit 1 }
Write-Host 'PASS  Screen fit: every template and view fits the window at every tested size.' -ForegroundColor Green
# A complete English run on a fresh build of this content counts for Prepare-Release.ps1 until the interface or the host
# changes (scripts/release/TestRecord.ps1 -Kind fit; release bookkeeping, tests and installer do not count).
if (-not $SkipBuild -and -not $Only -and $languages -contains 'en') { & (Join-Path $root 'scripts/release/TestRecord.ps1') -Kind fit -Write }
