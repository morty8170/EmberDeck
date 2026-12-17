# Reproducible release build. Version comes from src/EmberDeck/EmberDeck.csproj (single source).
#   -Installer   also builds the Inno engine, the branded setup (EmberDeck-Setup-<v>.exe) and checksums
#   -TestBuild   installer variant with its own AppId/name for install/update/uninstall tests beside a real installation
#   -Sign        Authenticode code signing (off by default; also on with EMBERDECK_SIGN=1, so the release gate signs
#                too). Needs EMBERDECK_SIGN_THUMBPRINT (certificate in the user store, e.g. Certum through SimplySign
#                Desktop) and optionally EMBERDECK_SIGN_TIMESTAMP (RFC 3161, default Certum's). Order: program files ->
#                service files -> Inno engine and uninstaller -> branded setup -> checksums -> update signature.
#                See docs/security/CODE_SIGNING.md.
#   -AllowUnsigned  builds an unsigned installer although scripts/release/code-signing.json requires signed releases
#                (only for CI checks without signing credentials; such files are never published)
#   -DryRun      the same build and checks, but into artifacts/dry-run/release/<version> and without the update
#                signature (trial runs of the release gate: nothing a release or the updater can use)
param([switch]$Installer, [switch]$TestBuild, [switch]$Sign, [switch]$SkipUi, [switch]$AllowUnsigned, [switch]$DryRun)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
Push-Location -LiteralPath $projectRoot
try {
    $project = [xml](Get-Content -LiteralPath 'src/EmberDeck/EmberDeck.csproj' -Raw)
    $version = $project.Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Version in EmberDeck.csproj fehlt oder ist ungültig: '$version'" }
    # The repository has one source as well (RepositoryUrl; the app reads it from its assembly, AppInfo.Repository).
    $repositoryUrl = $project.Project.PropertyGroup.RepositoryUrl | Where-Object { $_ } | Select-Object -First 1
    if ($repositoryUrl -notmatch '^https://github\.com/[A-Za-z0-9-]+/[A-Za-z0-9._-]+$') { throw "RepositoryUrl in EmberDeck.csproj fehlt oder ist ungültig: '$repositoryUrl'" }
    $uiVersion = (Get-Content -LiteralPath 'src/ui/package.json' -Raw | ConvertFrom-Json).version
    if ($uiVersion -ne $version) { throw "src/ui/package.json ($uiVersion) und EmberDeck.csproj ($version) haben verschiedene Versionen." }
    Write-Host "EmberDeck $version" -ForegroundColor Cyan

    # Code signing stays off until a certificate exists: nothing below runs without -Sign or EMBERDECK_SIGN=1.
    $Sign = $Sign -or $env:EMBERDECK_SIGN -eq '1'
    # Once a certificate exists, scripts/release/code-signing.json makes signed releases mandatory: the release gate
    # (Invoke-SecurityAudit -Mode Release builds through here) then refuses an unsigned installer.
    $signingPolicy = Get-Content -LiteralPath 'scripts/release/code-signing.json' -Raw | ConvertFrom-Json
    if ($Installer -and -not $TestBuild -and -not $Sign -and -not $AllowUnsigned -and $signingPolicy.requiredForReleases -eq $true) {
        throw 'Releases müssen signiert sein (scripts/release/code-signing.json). EMBERDECK_SIGN=1 setzen (docs/security/CODE_SIGNING.md); nur für CI-Prüfungen -AllowUnsigned.'
    }
    $signTool = $null
    $timestamp = if ($env:EMBERDECK_SIGN_TIMESTAMP) { $env:EMBERDECK_SIGN_TIMESTAMP } else { 'http://time.certum.pl' }
    if ($Sign) {
        # The same checks as scripts/release/Test-CodeSigning.ps1 (certificate, private key, code signing usage, validity).
        & (Join-Path $PSScriptRoot 'release/Test-CodeSigning.ps1') -Quiet
        if ($LASTEXITCODE) { throw 'Code-Signierung nicht bereit (Details oben). Ohne Signatur bauen: EMBERDECK_SIGN entfernen.' }
        $signTool = & (Join-Path $PSScriptRoot 'release/Test-CodeSigning.ps1') -SignToolPath
    }
    function Sign-File([string]$path) {
        if (-not $signTool) { return }
        & $signTool sign /sha1 $env:EMBERDECK_SIGN_THUMBPRINT /fd sha256 /tr $timestamp /td sha256 /d 'EmberDeck' /du $repositoryUrl $path
        if ($LASTEXITCODE) { throw "Signieren fehlgeschlagen: $path" }
        $signature = Get-AuthenticodeSignature -LiteralPath $path
        if ($signature.Status -ne 'Valid' -or -not $signature.TimeStamperCertificate) { throw "Signatur nicht gültig oder ohne Zeitstempel: $path ($($signature.Status))" }
    }
    # Every EXE and DLL of a program folder that is not signed yet (EmberDeck's own files and the bundled open-source
    # libraries). Microsoft's runtime files keep their signature; Smart App Control checks each file Windows loads.
    function Sign-Folder([string]$folder) {
        if (-not $signTool) { return }
        Get-ChildItem -LiteralPath $folder -Recurse -File -Include *.exe, *.dll |
            Where-Object { (Get-AuthenticodeSignature -LiteralPath $_.FullName).Status -eq 'NotSigned' } |
            ForEach-Object { Sign-File $_.FullName }
    }

    if (-not $SkipUi) {
        # No install scripts of dependencies run during the build (none is needed; see docs/security).
        npm ci --prefix src/ui --no-fund --no-audit --ignore-scripts
        if ($LASTEXITCODE) { throw 'npm ci failed' }
        npm run build --prefix src/ui
        if ($LASTEXITCODE) { throw 'UI build failed' }
    }
    # Android app (android/, scripts/android/Build-Apk.ps1), built before the program: the program carries the APK's
    # SHA-256 and versionCode (AssemblyMetadata) and installs only exactly that APK on a phone. A release (-Installer)
    # needs the release key (.security-local/android-release.p12); only -AllowUnsigned (CI cross-checks, never
    # published) builds without the app when the key is missing. Other builds take a debug APK if the tools are there.
    . (Join-Path $PSScriptRoot 'android/AndroidTools.ps1')
    $androidVersion = Read-AndroidVersion
    $androidApk = $null
    $androidArgs = @()
    $androidBuild = @{}
    $androidKey = Test-Path -LiteralPath (Join-Path $projectRoot '.security-local/android-release.p12')
    if ($Installer -and ($androidKey -or -not $AllowUnsigned)) { $androidBuild.Release = $true }
    elseif (-not $Installer -and (Find-AndroidSdk) -and (Find-Jdk (Find-AndroidSdk))) { $androidBuild.Debug = $true }
    elseif ($Installer) { Write-Warning 'Ohne Android-App gebaut: kein Android-Release-Schlüssel auf diesem PC (-AllowUnsigned, nur für CI-Prüfungen).' }
    else { Write-Host 'Android-App übersprungen: keine Android-Werkzeuge (scripts/android/Install-AndroidToolchain.ps1).' -ForegroundColor DarkGray }
    if ($androidBuild.Count) {
        $androidApk = Join-Path $projectRoot 'artifacts/android/EmberDeck.apk'
        & (Join-Path $PSScriptRoot 'android/Build-Apk.ps1') @androidBuild -Out $androidApk
        $androidHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $androidApk).Hash.ToLowerInvariant()
        $androidArgs = @("-p:AndroidApkSha256=$androidHash", "-p:AndroidAppVersionCode=$($androidVersion.versionCode)", "-p:AndroidAppVersionName=$($androidVersion.versionName)")
    }
    # Locked mode: the build fails instead of resolving packages that differ from packages.lock.json.
    dotnet publish src/EmberDeck/EmberDeck.csproj -c Release -r win-x64 --self-contained true -o artifacts/publish --nologo -v:q -p:RestoreLockedMode=true @androidArgs
    if ($LASTEXITCODE) { throw 'Windows publish failed' }
    # The APK beside the program (an older build's copy never stays: the publish folder is not emptied by dotnet).
    $androidTarget = Join-Path $projectRoot 'artifacts/publish/android'
    if (Test-Path -LiteralPath $androidTarget) { Remove-Item -LiteralPath $androidTarget -Recurse -Force }
    if ($androidApk) {
        New-Item -ItemType Directory -Force $androidTarget | Out-Null
        Copy-Item -LiteralPath $androidApk -Destination (Join-Path $androidTarget 'EmberDeck.apk')
    }
    Copy-Item -LiteralPath 'LICENSE','THIRD_PARTY_NOTICES.md' -Destination 'artifacts/publish'
    $licenseDirectory = Join-Path $projectRoot 'artifacts/publish/licenses'
    New-Item -ItemType Directory -Force $licenseDirectory | Out-Null
    Copy-Item -Path 'licenses/*' -Destination $licenseDirectory
    # Licences follow the project files, so a dependency update cannot leave them behind: every runtime package of the
    # interface ("dependencies" in src/ui/package.json; build tools are not shipped) ...
    $uiPackages = @((Get-Content -LiteralPath 'src/ui/package.json' -Raw | ConvertFrom-Json).dependencies.PSObject.Properties.Name)
    if (-not $uiPackages) { throw 'src/ui/package.json nennt keine Laufzeitpakete.' }
    foreach ($packageName in $uiPackages) {
        Copy-Item -LiteralPath (Join-Path $projectRoot "src/ui/node_modules/$packageName/LICENSE") -Destination (Join-Path $licenseDirectory ($packageName.TrimStart('@').Replace('/', '-') + '.txt'))
    }
    # ... and the WebView2 SDK in the version the lock file pins (the one the locked publish above restored).
    $webviewVersion = @((Get-Content -LiteralPath 'src/EmberDeck/packages.lock.json' -Raw | ConvertFrom-Json).dependencies.PSObject.Properties.Value |
        ForEach-Object { $_.'Microsoft.Web.WebView2'.resolved } | Where-Object { $_ } | Select-Object -Unique)
    if ($webviewVersion.Count -ne 1) { throw "WebView2-Version in src/EmberDeck/packages.lock.json nicht eindeutig: '$($webviewVersion -join ', ')'" }
    $webviewPackage = Join-Path $env:USERPROFILE ".nuget/packages/microsoft.web.webview2/$($webviewVersion[0])"
    Copy-Item -LiteralPath (Join-Path $webviewPackage 'LICENSE.txt') -Destination (Join-Path $licenseDirectory 'WebView2-SDK.txt')
    Copy-Item -LiteralPath (Join-Path $webviewPackage 'NOTICE.txt') -Destination (Join-Path $licenseDirectory 'WebView2-NOTICE.txt')
    $runtimeMetadata = Get-Content -LiteralPath 'artifacts/publish/EmberDeck.runtimeconfig.json' -Raw | ConvertFrom-Json
    $coreVersion = ($runtimeMetadata.runtimeOptions.includedFrameworks | Where-Object name -eq 'Microsoft.NETCore.App').version
    $desktopVersion = ($runtimeMetadata.runtimeOptions.includedFrameworks | Where-Object name -eq 'Microsoft.WindowsDesktop.App').version
    $runtimePackage = Join-Path $env:USERPROFILE ('.nuget/packages/microsoft.netcore.app.runtime.win-x64/' + $coreVersion)
    Copy-Item -LiteralPath (Join-Path $runtimePackage 'LICENSE.TXT') -Destination (Join-Path $licenseDirectory 'dotnet-MIT.txt')
    Copy-Item -LiteralPath (Join-Path $runtimePackage 'THIRD-PARTY-NOTICES.TXT') -Destination (Join-Path $licenseDirectory 'dotnet-THIRD-PARTY-NOTICES.txt')
    Copy-Item -LiteralPath (Join-Path $env:USERPROFILE ('.nuget/packages/microsoft.windowsdesktop.app.runtime.win-x64/' + $desktopVersion + '/LICENSE')) -Destination (Join-Path $licenseDirectory 'WindowsDesktop-MIT.txt')
    # ASP.NET Core (Kestrel, the local server for phones and tablets) ships in the same self-contained folder.
    $aspNetVersion = ($runtimeMetadata.runtimeOptions.includedFrameworks | Where-Object name -eq 'Microsoft.AspNetCore.App').version
    if (-not $aspNetVersion) { throw 'Microsoft.AspNetCore.App fehlt in EmberDeck.runtimeconfig.json.' }
    $aspNetPackage = Join-Path $env:USERPROFILE ('.nuget/packages/microsoft.aspnetcore.app.runtime.win-x64/' + $aspNetVersion)
    Copy-Item -LiteralPath (Join-Path $aspNetPackage 'LICENSE.txt') -Destination (Join-Path $licenseDirectory 'AspNetCore-MIT.txt')
    Copy-Item -LiteralPath (Join-Path $aspNetPackage 'THIRD-PARTY-NOTICES.TXT') -Destination (Join-Path $licenseDirectory 'AspNetCore-THIRD-PARTY-NOTICES.txt')
    Sign-Folder (Join-Path $projectRoot 'artifacts/publish')

    if ($Installer) {
        dotnet publish src/EmberDeck.CpuSensor/EmberDeck.CpuSensor.csproj -c Release -r win-x64 --self-contained true -o artifacts/cpu-publish --nologo -v:q -p:RestoreLockedMode=true
        if ($LASTEXITCODE) { throw 'CPU service publish failed' }
        Sign-Folder (Join-Path $projectRoot 'artifacts/cpu-publish')
        $compilerPath = Join-Path $projectRoot '.tools/InnoSetup/ISCC.exe'
        if (!(Test-Path -LiteralPath $compilerPath)) { $compilerPath = (Get-Command ISCC.exe -ErrorAction SilentlyContinue).Source }
        if (!$compilerPath) { throw 'Inno Setup compiler not found. Install Inno Setup 7 or provide .tools/InnoSetup/ISCC.exe.' }

        # 1. Inno engine (installs, updates, uninstalls, CPU service).
        $suffix = if ($TestBuild) { '-test' } else { '' }
        $isccArgs = @('/Q', "/DAppVersion=$version")
        if ($TestBuild) { $isccArgs += '/DTestBuild' }
        if (-not $androidApk) { $isccArgs += '/DNoAndroidApp' }
        # Inno signs the engine (setup and the silent installer the updater runs) and the uninstaller (SignedUninstaller).
        if ($signTool) { $isccArgs += "/DSignTool=emberdeck"; $isccArgs += "/Semberdeck=`"$signTool`" sign /sha1 $env:EMBERDECK_SIGN_THUMBPRINT /fd sha256 /tr $timestamp /td sha256 /d `$qEmberDeck`$q `$f" }
        Remove-Item artifacts/installer/uninst-*.e32 -ErrorAction SilentlyContinue
        & $compilerPath @isccArgs installer/EmberDeck.iss
        if ($LASTEXITCODE) { throw 'Installer build failed' }
        $engine = Join-Path $projectRoot "artifacts/installer/EmberDeck-Setup-$version$suffix-engine.exe"

        # 2. Branded setup with the engine embedded.
        $payload = Join-Path $projectRoot "artifacts/setup-payload$suffix"
        New-Item -ItemType Directory -Force $payload | Out-Null
        Copy-Item -LiteralPath $engine -Destination (Join-Path $payload 'engine.exe') -Force
        $installed = (Get-ChildItem artifacts/publish, artifacts/cpu-publish -Recurse -File | Measure-Object Length -Sum).Sum
        $appId = if ($TestBuild) { '{3E1B2B57-6C1D-4E8A-9B51-2E7A0D7C9F11}' } else { '{80E97ACB-8BB5-4A3C-A064-AB146BDCC141}' }
        $title = if ($TestBuild) { 'EmberDeck Test' } else { 'EmberDeck' }
        # The setup front end checks the extracted engine against this hash before Windows elevates it.
        $engineHash = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $payload 'engine.exe')).Hash.ToLowerInvariant()
        [IO.File]::WriteAllText((Join-Path $payload 'payload.txt'), "version=$version`nappId=$appId`ntitle=$title`ntestBuild=$(if ($TestBuild) { 'true' } else { 'false' })`ninstalledBytes=$installed`nengineSha256=$engineHash`n", (New-Object Text.UTF8Encoding($false)))
        dotnet build src/EmberDeck.Setup/EmberDeck.Setup.csproj -c Release --nologo -v:q "-p:Version=$version" "-p:PayloadDir=$payload" -o "artifacts/setup-build$suffix"
        if ($LASTEXITCODE) { throw 'Setup front end build failed' }

        # 3. Release folder: setup, engine (silent/IT installs and the in-app updater), checksums. No portable ZIP: the
        #    setup installs just for the user without administrator rights, and only installed copies update themselves.
        $release = Join-Path $projectRoot "artifacts/$(if ($DryRun) { 'dry-run/release' } else { 'release' })/$version$suffix"
        if (Test-Path $release) { Remove-Item -Recurse -Force $release }
        New-Item -ItemType Directory -Force $release | Out-Null
        $setup = Join-Path $release "EmberDeck-Setup-$version$suffix.exe"
        Copy-Item -LiteralPath (Join-Path $projectRoot "artifacts/setup-build$suffix/EmberDeck-Setup.exe") -Destination $setup
        Sign-File $setup
        # The README's "Download for Windows" button links releases/latest/download/EmberDeck-Setup.exe, which GitHub
        # only forwards to the newest release while the file name stays the same: a byte-identical copy without the
        # version (real releases only; Publish-Release.ps1 refuses a release without it).
        if (-not $TestBuild) { Copy-Item -LiteralPath $setup -Destination (Join-Path $release 'EmberDeck-Setup.exe') }
        Copy-Item -LiteralPath $engine -Destination (Join-Path $release "EmberDeck-Setup-$version$suffix-silent.exe")
        Copy-Item -LiteralPath 'CHANGELOG.md' -Destination $release
        # SBOM (CycloneDX) of the program folder. Scanned as "." with a fixed source name, so no local path ends up in it.
        $syft = Join-Path $projectRoot '.tools/security/syft.exe'
        if (-not (Test-Path -LiteralPath $syft)) { throw 'syft fehlt für die SBOM: scripts/security/Install-SecurityTools.ps1 ausführen.' }
        $sbom = Join-Path $release "EmberDeck-$version$suffix-sbom.cdx.json"
        Push-Location -LiteralPath (Join-Path $projectRoot 'artifacts/publish')
        try { & $syft scan 'dir:.' --source-name 'EmberDeck' --source-version $version -o "cyclonedx-json=$sbom" -q }
        finally { Pop-Location }
        if ($LASTEXITCODE -or -not (Test-Path -LiteralPath $sbom)) { throw 'SBOM konnte nicht erzeugt werden.' }
        # The Android app as a component of its own (syft does not read APKs): EmberDeck's own code on the Android SDK,
        # without third-party components.
        if ($androidApk) {
            node -e "const fs=require('fs');const [file,version,code,hash]=process.argv.slice(1);const bom=JSON.parse(fs.readFileSync(file,'utf8'));(bom.components??=[]).push({type:'application','bom-ref':'emberdeck-android-app',name:'EmberDeck Android app',version,description:'Full-screen WebView for the phone page of EmberDeck; Android SDK only, no third-party components.',hashes:[{alg:'SHA-256',content:hash}],properties:[{name:'emberdeck:path',value:'android/EmberDeck.apk'},{name:'emberdeck:android:package',value:'io.github.morty8170.emberdeck'},{name:'emberdeck:android:versionCode',value:code},{name:'emberdeck:thirdPartyComponents',value:'none'}]});fs.writeFileSync(file,JSON.stringify(bom,null,2));" $sbom $androidVersion.versionName "$($androidVersion.versionCode)" $androidHash
            if ($LASTEXITCODE) { throw 'SBOM-Eintrag der Android-App fehlgeschlagen.' }
        }
        # Second SBOM for the CPU sensor service (separate program folder, runs as LocalSystem).
        $cpuSbom = Join-Path $release "EmberDeck-$version$suffix-cpu-sensor-sbom.cdx.json"
        Push-Location -LiteralPath (Join-Path $projectRoot 'artifacts/cpu-publish')
        try { & $syft scan 'dir:.' --source-name 'EmberDeck.CpuSensor' --source-version $version -o "cyclonedx-json=$cpuSbom" -q }
        finally { Pop-Location }
        if ($LASTEXITCODE -or -not (Test-Path -LiteralPath $cpuSbom)) { throw 'SBOM des Sensordienstes konnte nicht erzeugt werden.' }
        $sums = Get-ChildItem $release -File | Where-Object Name -ne 'SHA256SUMS.txt' | ForEach-Object { "$((Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash.ToLowerInvariant())  $($_.Name)" }
        [IO.File]::WriteAllLines((Join-Path $release 'SHA256SUMS.txt'), $sums, (New-Object Text.UTF8Encoding($false)))
        # Update signature (in-app updater): signed with the release key kept on this PC (.security-local). Without the
        # key (CI, other PCs) the build still works; Publish-Release.ps1 refuses a release without a valid signature.
        if ($DryRun) { Write-Host 'Trockenlauf: keine Update-Signatur (der Schlüssel signiert nur echte Releases).' }
        elseif (-not $TestBuild -and (Test-Path (Join-Path $projectRoot '.security-local/update-signing-key.bin'))) {
            & (Join-Path $PSScriptRoot 'release/UpdateSigningKey.ps1') -Sign $release
            if ($LASTEXITCODE) { throw 'Update-Signatur fehlgeschlagen.' }
        } elseif (-not $TestBuild) { Write-Warning 'Kein Update-Signaturschlüssel auf diesem PC: SHA256SUMS.txt.sig fehlt (Veröffentlichen verlangt sie).' }
        # What ships is checked before it counts as built: file allowlist, no debug files or personal data, no secrets.
        & (Join-Path $PSScriptRoot 'security/Test-ReleaseArtifacts.ps1') -Publish (Join-Path $projectRoot 'artifacts/publish') -CpuPublish (Join-Path $projectRoot 'artifacts/cpu-publish') -Release $release -ExpectSigned:([bool]$signTool) -WithoutAndroidApp:(-not $androidApk)
        if ($LASTEXITCODE) { throw 'Release-Artefaktprüfung fehlgeschlagen (Details oben). Release nicht verwenden.' }
        Write-Host "Release: $release" -ForegroundColor Green
        Get-ChildItem $release | ForEach-Object { Write-Host ("  {0,-48} {1,8:N1} MB" -f $_.Name, ($_.Length / 1MB)) }
    }
} finally { Pop-Location }
