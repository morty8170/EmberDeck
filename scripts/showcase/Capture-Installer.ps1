# Pictures of the branded setup (src/EmberDeck.Setup) for docs/media, without installing anything: the setup's own
# preview mode (--page=<page>) shows one page with its defaults and no payload is needed (a Debug build has none). The
# window is captured with PrintWindow (the whole client area, also when another window covers it) as PNG into
# <Raw>/shots/<scene>.png; Update-Showcase.ps1 turns it into WebP like every other capture.
#   installer-rights            "What may a phone or tablet do?" with everything preselected (the default of a new installation)
#   installer-consent           done page of a new installation: "Support EmberDeck" (the usage numbers question)
#   installer-consent-details   the same with "More about privacy" open
#   installer-consent-thanks    after "Yes, happy to support": thanks and the invitation to the Discord server
#   installer-done             the plain done page (update, or a decision already made)
# The consent scenes show the community numbers of the counting service unless -Stats or -StatsUrl say otherwise:
#   -Stats offline   the fallback, without any request      -Stats loading   the loading skeleton
#   -StatsUrl http://127.0.0.1:<port>/...   fixed numbers from a server on this PC (demo data; the setup refuses other hosts)
# Only the setup started here is closed again. It reads nothing of this PC into the page except the language chosen here.
param(
    [string]$Raw = (Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'artifacts/showcase'),
    [ValidateSet('en', 'de')][string]$Language = 'en',
    [string[]]$Scenes = @('installer-rights'),
    [ValidateSet('', 'offline', 'loading')][string]$Stats = '',
    [string]$StatsUrl = '',
    [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$pages = @{ 'installer-rights' = 'rights'; 'installer-consent' = 'consent'; 'installer-consent-details' = 'consent-details'; 'installer-consent-thanks' = 'consent-thanks'; 'installer-done' = 'done' }
if ($StatsUrl -and $StatsUrl -notmatch '^http://(127\.0\.0\.1|localhost):[0-9]{1,5}/') { throw "-StatsUrl must be http://127.0.0.1:<port>/... or http://localhost:<port>/... (got '$StatsUrl')" }
# -Scenes a,b from another PowerShell process arrives as one string.
$Scenes = @($Scenes | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
# Its own output folder. The window shows the version of its payload.txt, so that file alone is embedded (the app's
# version, the single source as Build.ps1 reads it) through MSBuild's CustomAfterMicrosoftCommonTargets hook; without
# the engine the setup stays a preview that cannot install anything.
$output = Join-Path $root 'artifacts/showcase-setup'
if (-not $SkipBuild) {
    $version = ([xml](Get-Content -LiteralPath (Join-Path $root 'src/EmberDeck/EmberDeck.csproj') -Raw)).Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1
    if (-not $version) { throw 'Version missing in src/EmberDeck/EmberDeck.csproj' }
    $payload = Join-Path $root 'artifacts/showcase-setup-payload'
    New-Item -ItemType Directory -Force $payload | Out-Null
    $utf8 = New-Object Text.UTF8Encoding($false)
    [IO.File]::WriteAllText((Join-Path $payload 'payload.txt'), "version=$version`ntitle=EmberDeck`n", $utf8)
    $targets = Join-Path $payload 'payload.targets'
    [IO.File]::WriteAllText($targets, "<Project><ItemGroup><EmbeddedResource Include=`"$(Join-Path $payload 'payload.txt')`" LogicalName=`"payload.txt`" /></ItemGroup></Project>`n", $utf8)
    dotnet build (Join-Path $root 'src/EmberDeck.Setup/EmberDeck.Setup.csproj') --nologo -v:q "-p:Version=$version" "-p:CustomAfterMicrosoftCommonTargets=$targets" -o $output
    if ($LASTEXITCODE) { throw 'Setup build failed' }
}
$setup = Join-Path $output 'EmberDeck-Setup.exe'
if (-not (Test-Path $setup)) { throw "Setup build missing: $setup" }

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class ShowcaseWindowCapture
{
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out Rect value, int size);
    /// <summary>The window as drawn (PW_RENDERFULLCONTENT: WPF content too), at its real pixel size.</summary>
    public static void Save(IntPtr hwnd, string path)
    {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
        Rect r;
        if (DwmGetWindowAttribute(hwnd, 9, out r, Marshal.SizeOf(typeof(Rect))) != 0) throw new InvalidOperationException("window bounds not readable");
        using (var bitmap = new Bitmap(r.Right - r.Left, r.Bottom - r.Top, PixelFormat.Format32bppArgb))
        {
            using (var g = Graphics.FromImage(bitmap))
            {
                var hdc = g.GetHdc();
                try { if (!PrintWindow(hwnd, hdc, 2)) throw new InvalidOperationException("PrintWindow failed"); }
                finally { g.ReleaseHdc(hdc); }
            }
            bitmap.Save(path, ImageFormat.Png);
        }
    }
}
'@

$shots = Join-Path $Raw 'shots'
New-Item -ItemType Directory -Force $shots | Out-Null
foreach ($scene in $Scenes) {
    if (-not $pages.ContainsKey($scene)) { throw "Unknown installer scene: $scene" }
    $arguments = @("--page=$($pages[$scene])", "--language=$Language")
    $consent = $pages[$scene] -like 'consent*'
    if ($consent -and $Stats) { $arguments += "--stats=$Stats" }
    elseif ($consent -and $StatsUrl) { $arguments += "--stats-url=$StatsUrl" }
    $process = Start-Process -FilePath $setup -ArgumentList $arguments -PassThru
    try {
        for ($i = 0; $i -lt 60 -and $process.MainWindowHandle -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 250; $process.Refresh() }
        if ($process.MainWindowHandle -eq [IntPtr]::Zero) { throw "The setup window did not open ($scene)." }
        # The page slides in (320 ms) and the fonts settle; the consent pages also wait for the numbers (at most 6 s) and
        # their count-up (900 ms).
        Start-Sleep -Milliseconds $(if ($consent -and -not $Stats) { 3500 } else { 1500 })
        [ShowcaseWindowCapture]::Save($process.MainWindowHandle, (Join-Path $shots "$scene.png"))
        Write-Host "installer capture: $scene"
    } finally {
        if (-not $process.HasExited) {
            $null = $process.CloseMainWindow()
            if (-not $process.WaitForExit(5000)) { Stop-Process -Id $process.Id }
        }
    }
}
