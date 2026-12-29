# Checks what a release actually ships: an explicit allowlist of files in the program folder (no exclusion list), the
# files both pages need (panel, phone and tablet page), no Debug-only switch in the program, no debug symbols or
# source maps, no local build paths or personal identifiers in any file (binaries included),
# no secrets (gitleaks + TruffleHog over the unpacked program and the release folder), and checksums that match.
# The Android app (android/EmberDeck.apk): signed with the release key (android/release-cert.sha256), not debuggable,
# versionCode as in android/version.properties, only its two permissions, and its SHA-256 built into the program.
# Exit code 1 on any violation. Called by scripts/Build.ps1 -Installer and by Invoke-SecurityAudit.ps1 -Mode Release.
param(
    [string]$Publish = 'artifacts/publish',
    [string]$Release,
    [string]$CpuPublish,       # program folder of the CPU sensor service (LocalSystem), part of the installer
    [string]$Root = (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent),
    # Code signing (docs/security/CODE_SIGNING.md): with -ExpectSigned every program file and setup must carry a valid,
    # timestamped Authenticode signature; files EmberDeck signed must use this certificate. Without it the check only
    # reports how many files are unsigned (the default until a certificate exists).
    [switch]$ExpectSigned,
    [string]$SignThumbprint = $env:EMBERDECK_SIGN_THUMBPRINT,
    # Only for builds without the Android release key (scripts/Build.ps1 -AllowUnsigned in CI, never published): the
    # APK may be missing. An APK that is there is always checked.
    [switch]$WithoutAndroidApp
)
# Native scanners write progress to stderr; that must not abort the script (Windows PowerShell 5.1).
$ErrorActionPreference = 'Continue'
Push-Location $Root
$problems = New-Object System.Collections.Generic.List[string]
try {
    $tools = Join-Path $Root '.tools/security'
    foreach ($t in 'gitleaks.exe', 'trufflehog.exe') { if (-not (Test-Path (Join-Path $tools $t))) { throw "Pflichtwerkzeug fehlt: $t (scripts/security/Install-SecurityTools.ps1)" } }
    $pub = (Resolve-Path $Publish).Path
    # The two slow parts run in the background beside the rest (same checks, about 20 s less): the binary privacy scan
    # of each setup (two files of about 90 MB) and reading the Authenticode signature of every program file.
    $privacyScript = Join-Path $PSScriptRoot 'Test-Privacy.ps1'
    $setupJobs = @(if ($Release -and (Test-Path $Release)) {
        # EmberDeck-Setup.exe (download button) must be a byte-identical copy of the versioned setup (checked below),
        # so scanning the versioned file covers it.
        foreach ($setup in Get-ChildItem $Release -Filter '*.exe' | Where-Object Name -ne 'EmberDeck-Setup.exe') { Start-Job -ScriptBlock { param($script, $path) & $script -Paths $path -Binary } -ArgumentList $privacyScript, $setup.FullName }
    })
    $binaryPaths = @(Get-ChildItem $pub -Recurse -File -Include *.exe, *.dll | ForEach-Object FullName)
    if ($CpuPublish) { $binaryPaths += @(Get-ChildItem (Resolve-Path $CpuPublish).Path -Recurse -File -Include *.exe, *.dll | ForEach-Object FullName) }
    if ($Release -and (Test-Path $Release)) { $binaryPaths += @(Get-ChildItem $Release -File -Filter *.exe | ForEach-Object FullName) }
    $signatureJob = Start-Job -ScriptBlock {
        param($paths)
        foreach ($p in $paths) {
            $sig = Get-AuthenticodeSignature -LiteralPath $p
            [pscustomobject]@{ name = Split-Path $p -Leaf; status = "$($sig.Status)"; timestamped = [bool]$sig.TimeStamperCertificate; subject = "$($sig.SignerCertificate.Subject)"; thumbprint = "$($sig.SignerCertificate.Thumbprint)" }
        }
    } -ArgumentList (, $binaryPaths)

    # 1. Allowlist: everything that may be in the program folder. Anything else fails the check.
    $allowed = @(
        '^[^/]+\.dll$', '^EmberDeck\.exe$', '^createdump\.exe$', '^EmberDeck\.deps\.json$', '^EmberDeck\.runtimeconfig\.json$',
        '^LICENSE$', '^THIRD_PARTY_NOTICES\.md$', '^EmberDeck\.portable$',
        '^[a-z]{2}(-[A-Za-z]{2,4})?/[^/]+\.resources\.dll$', '^amd64/(KernelTraceControl|msdia140)\.dll$', '^runtimes/win-x64/native/WebView2Loader\.dll$',
        '^licenses/[^/]+\.txt$', '^scripts/(Claude-Hook|Claude-Observe|Claude-Approve|Configure-Claude)\.ps1$',
        # The panel (index.html) and the phone and tablet page (remote.html).
        '^wwwroot/index\.html$', '^wwwroot/remote\.html$',
        # Their scripts and stylesheets as vite.config.ts names them, directly in wwwroot/assets: the two entries (index-…,
        # remote-…) and every other chunk as shared-…: code both pages use and the parts loaded when first needed
        # (src/ui/src/lazyPart.tsx). Exactly Vite's 8-character hash; no subfolders, no other names or extensions.
        '^wwwroot/assets/(index|remote|shared)-[A-Za-z0-9_-]{8}\.(js|css)$',
        # The phone page's start guard: a classic script from src/ui/public/assets (no hash; remote/bootCodes.ts).
        '^wwwroot/assets/boot\.js$',
        # The phone page's home-screen manifest and its four icons.
        '^wwwroot/manifest\.webmanifest$', '^wwwroot/icons/(icon-192|icon-512|icon-maskable-512|apple-touch-icon-180)\.png$',
        # The Android app (scripts/android/Build-Apk.ps1 -Release), checked below.
        '^android/EmberDeck\.apk$'
    )
    $files = Get-ChildItem $pub -Recurse -File | ForEach-Object { $_.FullName.Substring($pub.Length + 1).Replace('\', '/') }
    # The pictures an iPhone or iPad shows while the phone page opens (scripts/make-start-images.mjs): exactly the ones the
    # published remote.html names, no other name, and each of them has to be there.
    $phonePage = Join-Path $pub 'wwwroot\remote.html'
    $startPictures = @(if (Test-Path -LiteralPath $phonePage) { [regex]::Matches([IO.File]::ReadAllText($phonePage), '<link rel="apple-touch-startup-image"[^>]* href="\./(icons/start-\d{3,4}x\d{3,4}\.png)"') | ForEach-Object { "wwwroot/$($_.Groups[1].Value)" } })
    foreach ($f in $files) { if ($startPictures -cnotcontains $f -and -not ($allowed | Where-Object { $f -match $_ })) { $problems.Add("Nicht erlaubte Datei im Programmordner: $f") } }
    foreach ($f in $startPictures) { if ($files -cnotcontains $f) { $problems.Add("Pflichtdatei fehlt im Programmordner: $f") } }
    # 1a. Both pages ship complete: the panel and the phone page with their entry scripts, the phone page's manifest and
    #     icons, and the licences of ASP.NET Core (Kestrel, the local server), which ships in the same folder.
    $required = '^wwwroot/index\.html$', '^wwwroot/assets/index-[A-Za-z0-9_-]{8}\.js$', '^wwwroot/remote\.html$', '^wwwroot/assets/remote-[A-Za-z0-9_-]{8}\.js$', '^wwwroot/assets/boot\.js$',
        '^wwwroot/manifest\.webmanifest$', '^wwwroot/icons/icon-192\.png$', '^wwwroot/icons/icon-512\.png$', '^wwwroot/icons/icon-maskable-512\.png$',
        '^wwwroot/icons/apple-touch-icon-180\.png$', '^licenses/AspNetCore-MIT\.txt$', '^licenses/AspNetCore-THIRD-PARTY-NOTICES\.txt$'
    if (-not $WithoutAndroidApp) { $required += '^android/EmberDeck\.apk$' }
    foreach ($r in $required) { if (-not ($files | Where-Object { $_ -match $r })) { $problems.Add("Pflichtdatei fehlt im Programmordner: $($r.Trim('^', '$').Replace('\', ''))") } }
    # 1d. The Android app: what a phone installs must be the release build of this version, and the program must name
    #     exactly this file (EmberDeck installs only an APK with the SHA-256 in its AssemblyMetadata AndroidApkSha256).
    $apk = Join-Path $pub 'android\EmberDeck.apk'
    if (Test-Path -LiteralPath $apk) {
        . (Join-Path (Split-Path $PSScriptRoot -Parent) 'android/AndroidTools.ps1')
        $androidSdk = Find-AndroidSdk
        $androidJdk = if ($androidSdk) { Find-Jdk $androidSdk } else { $null }
        if (-not $androidSdk -or -not $androidJdk) { $problems.Add('Android-App: Android-Werkzeuge für die APK-Prüfung fehlen (scripts/android/Install-AndroidToolchain.ps1)') }
        else {
            try {
                $facts = Get-ApkFacts $androidSdk $androidJdk $apk
                $apkList = Test-ApkFacts $facts (Read-AndroidVersion) -Release
                $apkProblems = @($apkList)
                foreach ($p in $apkProblems) { $problems.Add("Android-App: $p") }
                foreach ($c in @(
                        @{ name = 'Zertifikat = android/release-cert.sha256'; bad = @($apkProblems | Where-Object { $_ -match 'Zertifikat|release-cert|Signatur' }) },
                        @{ name = 'nicht debuggable'; bad = @($apkProblems | Where-Object { $_ -match 'debuggable' }) },
                        @{ name = "versionCode $($facts.versionCode) = android/version.properties"; bad = @($apkProblems | Where-Object { $_ -match 'versionCode|versionName' }) })) {
                    if (-not $c.bad.Count) { Write-Host "PASS  Android-App: $($c.name)" -ForegroundColor Green }
                }
                $programBytes = if (Test-Path -LiteralPath (Join-Path $pub 'EmberDeck.dll')) { [IO.File]::ReadAllBytes((Join-Path $pub 'EmberDeck.dll')) } else { [byte[]]@() }
                if (-not [Text.Encoding]::ASCII.GetString($programBytes).Contains($facts.sha256)) { $problems.Add('Android-App: ihr SHA-256 steht nicht im Programm (AndroidApkSha256); Programm und APK stammen nicht aus demselben Build') }
            } catch { $problems.Add("Android-App: Prüfung fehlgeschlagen ($($_.Exception.Message))") }
        }
    }
    # 1b. Debug-only switches never reach a release build (Test-BuildPolicy.ps1 checks the sources): the program's
    #     own code holds none of their names (.NET keeps string literals as UTF-16).
    $program = Join-Path $pub 'EmberDeck.dll'
    if (Test-Path -LiteralPath $program) {
        # A string may start at an even or an odd offset of the file: both readings.
        $bytes = [IO.File]::ReadAllBytes($program)
        $code = [Text.Encoding]::Unicode.GetString($bytes) + "`n" + [Text.Encoding]::Unicode.GetString($bytes, 1, $bytes.Length - 1)
        # --usage-preview / --stats-url=: the anonymous usage numbers' local test server (UsageStats.ForArgs, Debug only).
        foreach ($switch in '--inspect-ui=', '--fps-service', '--hdr-switch', '--pc-actions', '--remote-loopback-test', '--usage-preview', '--stats-url=') { if ($code.Contains($switch)) { $problems.Add("Debug-Schalter im Release-Programm: $switch") } }
    } else { $problems.Add('EmberDeck.dll fehlt im Programmordner') }
    foreach ($f in $files | Where-Object { $_ -match '\.(pdb|map|xml|config|log|env|bak|tmp)$' }) { $problems.Add("Debug-/Nebendatei im Release: $f") }
    $js = Get-ChildItem (Join-Path $pub 'wwwroot/assets') -Filter *.js
    foreach ($j in $js) { if ((Get-Content $j.FullName -Raw) -match 'sourceMappingURL') { $problems.Add("Source-Map-Verweis im UI-Bundle: $($j.Name)") } }

    # 1c. CPU sensor service: own allowlist, same rules.
    if ($CpuPublish) {
        $cpu = (Resolve-Path $CpuPublish).Path
        $cpuAllowed = '^[^/]+\.dll$', '^EmberDeck\.CpuSensor\.(exe|deps\.json|runtimeconfig\.json)$', '^createdump\.exe$', '^[a-z]{2}(-[A-Za-z]{2,4})?/[^/]+\.resources\.dll$', '^amd64/(KernelTraceControl|msdia140)\.dll$'
        $cpuFiles = Get-ChildItem $cpu -Recurse -File | ForEach-Object { $_.FullName.Substring($cpu.Length + 1).Replace('\', '/') }
        foreach ($f in $cpuFiles) { if (-not ($cpuAllowed | Where-Object { $f -match $_ })) { $problems.Add("Nicht erlaubte Datei im Sensordienst: $f") } }
        foreach ($f in $cpuFiles | Where-Object { $_ -match '\.(pdb|map|xml|config|log|env|bak|tmp)$' }) { $problems.Add("Debug-/Nebendatei im Sensordienst: $f") }
        $privacy = & (Join-Path $PSScriptRoot 'Test-Privacy.ps1') -Paths ((Get-ChildItem $cpu -Recurse -File | Where-Object { $_.Name -like 'EmberDeck*' }).FullName) -Binary
        foreach ($p in $privacy) { $problems.Add("Persönliche Kennung im Sensordienst: $($p.file.Substring($cpu.Length + 1)) ($($p.rule), $($p.masked))") }
    }

    # 2. Personal identifiers and build paths in every file, binaries included (own files; runtime DLLs are Microsoft's).
    $own = Get-ChildItem $pub -Recurse -File | Where-Object { $_.Name -like 'EmberDeck*' -or $_.FullName -match '\\(wwwroot|scripts|licenses)\\' -or $_.Extension -in '.json', '.md', '' }
    $privacy = & (Join-Path $PSScriptRoot 'Test-Privacy.ps1') -Paths ($own.FullName) -Binary
    foreach ($p in $privacy) { $problems.Add("Persönliche Kennung in Release-Datei: $($p.file.Substring($pub.Length + 1)) ($($p.rule), $($p.masked))") }
    if ($Release -and (Test-Path $Release)) {
        # Release folder: exactly the published deliverables, nothing else.
        $releaseAllowed = '^EmberDeck-Setup\.exe$', '^EmberDeck-Setup-\d+\.\d+\.\d+(-test)?(-silent)?\.exe$', '^EmberDeck-\d+\.\d+\.\d+(-test)?(-cpu-sensor)?-sbom\.cdx\.json$', '^CHANGELOG\.md$', '^SHA256SUMS\.txt$', '^SHA256SUMS\.txt\.sig$'
        foreach ($f in Get-ChildItem $Release -Recurse -File) { if (-not ($releaseAllowed | Where-Object { $f.Name -match $_ }) -or $f.DirectoryName -ne (Resolve-Path $Release).Path) { $problems.Add("Nicht erlaubte Datei im Release-Ordner: $($f.Name)") } }
        # The fixed-name copy for the README's download button: exactly the versioned setup, byte for byte.
        $fixedSetup = Join-Path $Release 'EmberDeck-Setup.exe'
        if (Test-Path -LiteralPath $fixedSetup) {
            $versionedSetup = @(Get-ChildItem $Release -File | Where-Object Name -match '^EmberDeck-Setup-\d+\.\d+\.\d+(-test)?\.exe$')
            if ($versionedSetup.Count -ne 1 -or (Get-FileHash -Algorithm SHA256 -LiteralPath $fixedSetup).Hash -ne (Get-FileHash -Algorithm SHA256 -LiteralPath $versionedSetup[0].FullName).Hash) {
                $problems.Add('EmberDeck-Setup.exe ist keine exakte Kopie von EmberDeck-Setup-<version>.exe')
            }
        }
        # The setups' binary privacy scan runs in the background (collected below).
        $texts = Get-ChildItem $Release -File | Where-Object Extension -in '.json', '.md', '.txt'
        $privacy = & (Join-Path $PSScriptRoot 'Test-Privacy.ps1') -Paths ($texts.FullName)
        foreach ($p in $privacy) { $problems.Add("Persönliche Kennung in Release-Datei: $(Split-Path $p.file -Leaf) ($($p.rule), $($p.masked))") }
    }

    # 3. Secrets: gitleaks and TruffleHog (no verification) over the program folder and the release folder.
    $report = Join-Path $Root 'artifacts/security'; New-Item -ItemType Directory -Force $report | Out-Null
    foreach ($target in @($pub) + @($CpuPublish, $Release | Where-Object { $_ -and (Test-Path $_) } | ForEach-Object { (Resolve-Path $_).Path })) {
        & (Join-Path $tools 'gitleaks.exe') dir $target --config (Join-Path $Root '.gitleaks.toml') --redact --no-banner --exit-code 3 *> $null
        if ($LASTEXITCODE -eq 3) { $problems.Add("gitleaks meldet Funde in $target (Details: gitleaks dir --redact)") }
        elseif ($LASTEXITCODE -ne 0) { $problems.Add("gitleaks konnte $target nicht prüfen (Code $LASTEXITCODE)") }
        $th = & (Join-Path $tools 'trufflehog.exe') filesystem $target --no-verification --json --no-update 2>$null
        $found = @($th | Where-Object { $_ -like '{*' } | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.DetectorName })
        if ($LASTEXITCODE -ne 0 -and -not $found.Count) { $problems.Add("TruffleHog konnte $target nicht prüfen (Code $LASTEXITCODE)") }
        foreach ($x in $found) { $problems.Add("TruffleHog: $($x.DetectorName) in $($x.SourceMetadata.Data.Filesystem.file.Replace($target, '')) (unverifiziert)") }
    }

    # 5. Update signature, if present: valid for the key built into the app (UpdateService.cs).
    if ($Release -and (Test-Path (Join-Path $Release 'SHA256SUMS.txt.sig'))) {
        & (Join-Path (Split-Path $PSScriptRoot -Parent) 'release/UpdateSigningKey.ps1') -Verify $Release | Out-Null
        if ($LASTEXITCODE) { $problems.Add('Update-Signatur (SHA256SUMS.txt.sig) passt nicht zum Schlüssel in UpdateService.cs') }
    }
    # 4. Checksums in SHA256SUMS.txt match the files.
    if ($Release -and (Test-Path (Join-Path $Release 'SHA256SUMS.txt'))) {
        foreach ($line in Get-Content (Join-Path $Release 'SHA256SUMS.txt')) {
            $hash, $name = $line -split '\s+', 2
            $file = Join-Path $Release $name.Trim()
            if (-not (Test-Path $file)) { $problems.Add("Prüfsummendatei nennt fehlende Datei: $name"); continue }
            if ((Get-FileHash -Algorithm SHA256 $file).Hash.ToLowerInvariant() -ne $hash) { $problems.Add("Prüfsumme stimmt nicht: $name") }
        }
    }
    # 6. Code signing (Authenticode). Smart App Control checks every EXE and DLL Windows loads, so with a certificate
    #    all of them must be signed and timestamped (Microsoft's runtime files already are).
    $signatures = @(Receive-Job (Wait-Job $signatureJob)); Remove-Job $signatureJob -Force
    # Every program file must have an answer; a missing one (crashed job) is a failure, never a pass.
    if ($signatures.Count -ne $binaryPaths.Count) { $problems.Add("Code-Signatur: $($signatures.Count) von $($binaryPaths.Count) Programmdateien geprüft") }
    $unsigned = 0
    foreach ($sig in $signatures) {
        if ($sig.status -eq 'NotSigned') { $unsigned++; if ($ExpectSigned) { $problems.Add("Nicht signiert: $($sig.name)") }; continue }
        if (-not $ExpectSigned) { continue }
        if ($sig.status -ne 'Valid') { $problems.Add("Signatur ungültig ($($sig.status)): $($sig.name)"); continue }
        if (-not $sig.timestamped) { $problems.Add("Signatur ohne Zeitstempel: $($sig.name)") }
        $ours = $sig.subject -notmatch 'O=Microsoft Corporation|CN=\.NET'
        if ($ours -and $SignThumbprint -and $sig.thumbprint -ne $SignThumbprint.Replace(' ', '').ToUpperInvariant()) { $problems.Add("Mit fremdem Zertifikat signiert: $($sig.name)") }
    }
    if (-not $ExpectSigned) { Write-Host "INFO  Code-Signatur: $unsigned von $($binaryPaths.Count) Programmdateien unsigniert (Signierung ist nicht eingeschaltet)" -ForegroundColor DarkGray }
    # The setups' binary privacy scan (background, one job per setup).
    foreach ($job in $setupJobs) {
        $null = Wait-Job $job
        if ($job.State -ne 'Completed') { $problems.Add("Datenschutzprüfung eines Setups abgebrochen ($($job.State))") }
        foreach ($p in @(Receive-Job $job)) { $problems.Add("Persönliche Kennung in Setup: $(Split-Path $p.file -Leaf) ($($p.rule), $($p.masked))") }
        Remove-Job $job -Force
    }
} catch { $problems.Add("Prüfung abgebrochen: $($_.Exception.Message)") }
finally { Pop-Location }

if ($problems.Count) { $problems | ForEach-Object { Write-Host "FAIL  $_" -ForegroundColor Red }; exit 1 }
Write-Host "PASS  Release-Artefakte: Allowlist, keine Debug-Dateien, keine persönlichen Kennungen, keine Secrets, Prüfsummen" -ForegroundColor Green
exit 0
