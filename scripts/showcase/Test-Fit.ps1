# Screen fit on the REAL EmberDeck host with demo data (src/ui/showcase/fit.showcase.ts): every dashboard template and
# fixed view at many screen sizes, landscape and portrait, with Windows scaling and EmberDeck's display size. Fails when
# anything sticks out of the window; details in artifacts/qa/fit-<language>/summary.txt and report.json, a screenshot per
# failure. Uses its own empty --data-dir, like the showcase; the real profile is never touched and nothing is published.
#   -SkipBuild   reuse the last build   -Quick   only 100 %, 150 % and 200 % (faster; used by Prepare-Release)
#   -Language en|de|both
#   -Only minimal,views   only these templates (id prefix) or "views" for the fixed views
#   -Shards 2   that many hosts (ports -Port, -Port+1, ...) check their share of the templates and views at the same time
#               (fit.showcase.ts, EMBERDECK_FIT_SHARD); together exactly what one host checks. 1 = one host as before.
param([switch]$SkipBuild, [switch]$Quick, [string]$Only, [int]$Port = 9232, [ValidateSet('en', 'de', 'both')][string]$Language = 'en', [ValidateRange(1, 4)][int]$Shards = 2)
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
    foreach ($lang in $languages) {
        # Fresh results: old screenshots must not look like new failures.
        $qa = Join-Path $root "artifacts/qa/fit-$lang"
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
                $hosts += [pscustomobject]@{ shard = $shard; port = $p; data = $data; process = $hostProcess; run = $null; log = (Join-Path $env:TEMP "EmberDeck-fit-$lang-$shard-$PID.log") }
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
                $command = "npx playwright test -c playwright.showcase.config.ts fit.showcase.ts --output ../../artifacts/showcase/test-results-fit-$lang-$($h.shard) > `"$($h.log)`" 2>&1"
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
            foreach ($h in $hosts) { Get-ChildItem (Join-Path $qa "shard-$($h.shard)") -Filter *.png -ErrorAction SilentlyContinue | Move-Item -Destination $qa -Force }
            $utf8 = New-Object Text.UTF8Encoding($false)
            [IO.File]::WriteAllText((Join-Path $qa 'report.json'), (ConvertTo-Json -InputObject @($all) -Depth 4), $utf8)
            $counts = @($all | Group-Object { "$($_.problem): $($_.target)" } | Sort-Object Count -Descending | ForEach-Object { "$($_.Count)`t$($_.Name)" })
            [IO.File]::WriteAllLines((Join-Path $qa 'summary.txt'), @($screens) + $counts, $utf8)
            foreach ($h in $hosts) { Remove-Item -Recurse -Force (Join-Path $qa "shard-$($h.shard)") -ErrorAction SilentlyContinue }
            if ($failed) { $failures += $lang }
            Write-Host "Findings ($lang): artifacts/qa/fit-$lang/summary.txt"
        } finally {
            foreach ($h in $hosts) {
                if ($h.run -and -not $h.run.HasExited) { Stop-Process -Id $h.run.Id -ErrorAction SilentlyContinue }
                if ($h.process -and -not $h.process.HasExited) {
                    $null = $h.process.CloseMainWindow()
                    if (-not $h.process.WaitForExit(5000)) { Stop-Process -Id $h.process.Id }
                }
                $data = $h.data
                & (Join-Path $PSScriptRoot 'Remove-HostData.ps1') -Path $data
                Remove-Item -LiteralPath $h.log -ErrorAction SilentlyContinue
            }
            Remove-Item Env:EMBERDECK_SHOWCASE_PORT, Env:EMBERDECK_SHOWCASE_LANG, Env:EMBERDECK_FIT_QUICK, Env:EMBERDECK_FIT_ONLY, Env:EMBERDECK_FIT_SHARD, Env:EMBERDECK_QA_OUT -ErrorAction SilentlyContinue
        }
    }
} finally { Pop-Location }
if ($failures.Count) { Write-Host "FAIL  Screen fit: something sticks out of the window ($($failures -join ', '))." -ForegroundColor Red; exit 1 }
Write-Host 'PASS  Screen fit: every template and view fits the window at every tested size.' -ForegroundColor Green
# A complete English run on a fresh build of this content counts for Prepare-Release.ps1 until the interface or the host
# changes (scripts/release/TestRecord.ps1 -Kind fit; release bookkeeping, tests and installer do not count).
if (-not $SkipBuild -and -not $Only -and $languages -contains 'en') { & (Join-Path $root 'scripts/release/TestRecord.ps1') -Kind fit -Write }
