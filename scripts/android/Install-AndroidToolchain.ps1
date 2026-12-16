<#
.SYNOPSIS
  Installs the tools that build EmberDeck's Android app (scripts/android/Build-Apk.ps1) OUTSIDE the repository:
  Microsoft Build of OpenJDK 21 and Google's Android command-line tools, then with sdkmanager exactly
  platforms;android-35 and build-tools;35.0.0.

.DESCRIPTION
  Target folder: -Sdk, else EMBERDECK_ANDROID_SDK, else "EmberDeck-android-sdk" beside the repository. Nothing is
  installed system-wide: no PATH change, no registry, no administrator rights; JAVA_HOME is not touched (sdkmanager runs
  as a Java class with the new JDK's java.exe).

  Every download is pinned: exact URL and SHA-256 below. The JDK's value is Microsoft's own published checksum
  (<zip>.sha256sum.txt next to the download). For the command-line tools Google publishes only a SHA-1 (in
  https://dl.google.com/android/repository/repository2-3.xml); the script checks that SHA-1 as well, and the pinned
  SHA-256 was taken from the archive after that check passed. A mismatch stops the script before anything is unpacked.
  sdkmanager itself verifies the packages it loads against Google's repository. Running sdkmanager accepts Google's
  licence for these two packages only (it asks once per licence they need); see the licence text it prints.

  Downloads land in <sdk>\_dl (kept, reused when their checksum still matches); archives are unpacked into a new empty
  folder and only then moved into place.
#>
param([string]$Sdk)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
. (Join-Path $PSScriptRoot 'AndroidTools.ps1')
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$Jdk21 = @{
    Name   = 'microsoft-jdk-21.0.13.1-windows-x64.zip'
    Url    = 'https://aka.ms/download-jdk/microsoft-jdk-21.0.13.1-1-windows-x64.zip'
    # https://aka.ms/download-jdk/microsoft-jdk-21.0.13.1-1-windows-x64.zip.sha256sum.txt (Microsoft)
    Sha256 = '206e1fff36e6651cf3317901f185b66e755b4a4cbac916260b3595444deb5452'
}
# Revision 19.0 on purpose: from 24.0 on "sdkmanager" is only a wrapper that downloads Google's "Android CLI" into
# the user profile (%USERPROFILE%\.android) and sends usage metrics. 19.0 is the plain Java sdkmanager.
$CmdlineTools = @{
    Name   = 'commandlinetools-win-13114758_latest.zip'
    Url    = 'https://dl.google.com/android/repository/commandlinetools-win-13114758_latest.zip'
    # Google's repository2-3.xml (cmdline-tools;19.0, host-os windows)
    Sha1   = '54a582f3bf73e04253602f2d1c80bd5868aac115'
    Size   = 143040480
    Sha256 = '98b565cb657b012dae6794cefc0f66ae1efb4690c699b78a614b4a6a3505b003'
}
$Packages = @("platforms;$AndroidPlatform", "build-tools;$AndroidBuildTools")

if (-not $Sdk) { $Sdk = if ($env:EMBERDECK_ANDROID_SDK) { $env:EMBERDECK_ANDROID_SDK } else { Join-Path (Split-Path $AndroidRepo -Parent) 'EmberDeck-android-sdk' } }
$Sdk = [IO.Path]::GetFullPath($Sdk)
$repoFull = [IO.Path]::GetFullPath($AndroidRepo).TrimEnd('\') + '\'
if (($Sdk.TrimEnd('\') + '\').StartsWith($repoFull, [StringComparison]::OrdinalIgnoreCase)) { throw 'Das Android-SDK gehört nicht in das Repository (-Sdk außerhalb wählen).' }
New-Item -ItemType Directory -Force $Sdk | Out-Null
$downloads = Join-Path $Sdk '_dl'
New-Item -ItemType Directory -Force $downloads | Out-Null

function Say([string]$text) { Write-Host "[android] $text" }

function Get-Hash([string]$file, [string]$algorithm) { (Get-FileHash -Algorithm $algorithm -LiteralPath $file).Hash.ToLowerInvariant() }

# Downloads $item into _dl unless a file with the pinned SHA-256 is already there; a mismatch is removed and fails.
function Get-Pinned($item) {
    $file = Join-Path $downloads $item.Name
    if ((Test-Path -LiteralPath $file) -and (Get-Hash $file 'SHA256') -eq $item.Sha256) { Say "$($item.Name): vorhanden, SHA-256 stimmt"; return $file }
    $partial = "$file.partial"
    Remove-Item -LiteralPath $partial -ErrorAction SilentlyContinue
    Say "lade $($item.Url)"
    Invoke-WebRequest -UseBasicParsing -Uri $item.Url -OutFile $partial -TimeoutSec 900
    $sha256 = Get-Hash $partial 'SHA256'
    if ($sha256 -ne $item.Sha256) { Remove-Item -LiteralPath $partial -Force; throw "$($item.Name): SHA-256 stimmt nicht (erwartet $($item.Sha256), erhalten $sha256). Nichts entpackt." }
    if ($item.Sha1 -and (Get-Hash $partial 'SHA1') -ne $item.Sha1) { Remove-Item -LiteralPath $partial -Force; throw "$($item.Name): SHA-1 stimmt nicht mit Googles repository2-3.xml überein. Nichts entpackt." }
    if ($item.Size -and (Get-Item -LiteralPath $partial).Length -ne $item.Size) { Remove-Item -LiteralPath $partial -Force; throw "$($item.Name): Größe stimmt nicht. Nichts entpackt." }
    Move-Item -LiteralPath $partial -Destination $file -Force
    Say "$($item.Name): SHA-256 geprüft"
    return $file
}

# Unpacks into a new, empty folder beside the target and returns the archive's single top folder.
function Expand-Fresh([string]$zip, [string]$name) {
    $stage = Join-Path $Sdk ("_unpack-$name-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
    New-Item -ItemType Directory $stage | Out-Null
    Expand-Archive -LiteralPath $zip -DestinationPath $stage
    $top = @(Get-ChildItem -LiteralPath $stage -Directory)
    if ($top.Count -ne 1 -or @(Get-ChildItem -LiteralPath $stage -File).Count) { throw "$name`: unerwarteter Archivinhalt" }
    return @{ stage = $stage; top = $top[0].FullName }
}

# 1. JDK 21 -> <sdk>\jdk-21
$jdkHome = Join-Path $Sdk 'jdk-21'
if ((Get-JdkMajor $jdkHome) -eq 21 -and ([IO.File]::ReadAllText((Join-Path $jdkHome 'release')) -match 'JAVA_VERSION="21\.0\.13\.1"')) { Say 'JDK 21.0.13.1 schon installiert' }
else {
    $zip = Get-Pinned $Jdk21
    $x = Expand-Fresh $zip 'jdk'
    if (Test-Path -LiteralPath $jdkHome) { Remove-Item -LiteralPath $jdkHome -Recurse -Force }
    Move-Item -LiteralPath $x.top -Destination $jdkHome
    Remove-Item -LiteralPath $x.stage -Recurse -Force
    Say "JDK nach $jdkHome"
}

# 2. Command-line tools -> <sdk>\cmdline-tools\latest
$cmdline = Join-Path $Sdk 'cmdline-tools\latest'
$props = Join-Path $cmdline 'source.properties'
if ((Test-Path -LiteralPath $props) -and ([IO.File]::ReadAllText($props) -match 'Pkg\.Revision=19\.0') -and -not (Test-Path -LiteralPath (Join-Path $cmdline 'bin\android.exe'))) { Say 'Command-line tools 19.0 schon installiert' }
else {
    $zip = Get-Pinned $CmdlineTools
    $x = Expand-Fresh $zip 'cmdline'
    New-Item -ItemType Directory -Force (Split-Path $cmdline) | Out-Null
    if (Test-Path -LiteralPath $cmdline) { Remove-Item -LiteralPath $cmdline -Recurse -Force }
    Move-Item -LiteralPath $x.top -Destination $cmdline
    Remove-Item -LiteralPath $x.stage -Recurse -Force
    Say "Command-line tools nach $cmdline"
}

# 3. platforms;android-35 and build-tools;35.0.0 through sdkmanager. Its Java class is started directly (what
#    bin\sdkmanager.bat does): cmd would split the package names at ";".
if (Find-AndroidSdk $Sdk) { Say "$($Packages -join ' und ') schon installiert" }
else {
    Say "sdkmanager installiert $($Packages -join ', ') (Google-Lizenz nur für diese Pakete)"
    $sdkmanager = @("-Dcom.android.sdklib.toolsdir=$cmdline", '-classpath', (Join-Path $cmdline 'lib\sdkmanager-classpath.jar'),
        'com.android.sdklib.tool.sdkmanager.SdkManagerCli', "--sdk_root=$Sdk", '--install') + $Packages
    # "y" to the licence prompts of these packages (sdkmanager asks only for the licences they need), from a file of
    # plain ASCII lines (a .NET stdin pipe would start with a byte order mark, which sdkmanager reads as "no"). The
    # licence text it prints is shown.
    $work = Join-Path $Sdk ('_sdkmanager-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    New-Item -ItemType Directory $work | Out-Null
    try {
        [IO.File]::WriteAllText((Join-Path $work 'answers.txt'), ("y`n" * 8), (New-Object Text.ASCIIEncoding))
        $process = Start-Process -FilePath (Join-Path $jdkHome 'bin\java.exe') -ArgumentList ($sdkmanager | ForEach-Object { '"' + $_ + '"' }) -NoNewWindow -Wait -PassThru `
            -RedirectStandardInput (Join-Path $work 'answers.txt') -RedirectStandardOutput (Join-Path $work 'out.txt') -RedirectStandardError (Join-Path $work 'err.txt')
        (([IO.File]::ReadAllText((Join-Path $work 'out.txt'))) + "`n" + ([IO.File]::ReadAllText((Join-Path $work 'err.txt')))) -split "`r?`n|`r" |
            Where-Object { $_ -notmatch '^\s*\[=*\s*\]|^\s*$|^\s*\d+%|Loading|Fetch remote|Computing updates' } | ForEach-Object { Write-Host "    $_" }
        if ($process.ExitCode -ne 0) { throw "sdkmanager endete mit $($process.ExitCode)" }
    } finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
    if (-not (Find-AndroidSdk $Sdk)) { throw "Nach sdkmanager fehlen platforms\$AndroidPlatform\android.jar oder build-tools\$AndroidBuildTools\aapt2.exe" }
}

# 4. Proof: java -version (21), aapt2 version, apksigner --version from this folder.
$java = Join-Path $jdkHome 'bin\java.exe'
$tools = Join-Path $Sdk "build-tools\$AndroidBuildTools"
Say ('java:      ' + ((Invoke-Tool $java @('-version') -Quiet) | Select-Object -First 1))
Say ('aapt2:     ' + ((Invoke-Tool (Join-Path $tools 'aapt2.exe') @('version') -Quiet) | Select-Object -First 1))
Say ('apksigner: ' + ((Invoke-Tool $java @('-jar', (Join-Path $tools 'lib\apksigner.jar'), '--version') -Quiet) | Select-Object -First 1))
Say "fertig: $Sdk"
