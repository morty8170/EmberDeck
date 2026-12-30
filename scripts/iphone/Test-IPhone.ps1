<#
.SYNOPSIS
  Checks EmberDeck's phone page on a real iOS: Safari and the Home Screen app of a virtual iPhone on this PC.

.DESCRIPTION
  Playwright's WebKit draws the page like Safari, but it is no iPhone: it knows neither the size iOS gives a Home Screen app nor
  its status bar, its home bar or Apple's own buttons. This runs src/ui/e2e/iphone.spec.ts against a virtual iPhone on this PC,
  with the built page and invented demo data, on 127.0.0.1 only. Optional: the tool and its iPhone are installed by hand; neither
  they nor anything of Apple's are part of this repository.

  Where they are stands in .security-local/iphone-tool.json (git-ignored; fields: docs/development.md); -Launcher and -Phone, or
  EMBERDECK_IPHONE_LAUNCHER and EMBERDECK_IPHONE, name others. An iPhone that already runs is used as it is and stays
  on. Otherwise this starts it on a Windows desktop of its own, so that no window appears, and shuts it down again. It needs about
  14 GB of free memory (scripts/TestRoom.ps1) and waits for them, so it can be started beside other tests: with enough memory it
  runs at the same time, else after them.

  Exit code 0 = PASS, 1 = FAIL, 2 = no virtual iPhone on this PC, 3 = not enough free memory in time. Never a silent pass.
  Pictures: artifacts/iphone. A passed run is recorded (scripts/release/TestRecord.ps1 -Kind iphone).
#>
param(
    # The tool's start script (PowerShell) and the folder of the iPhone with its Disk.img.
    [string]$Launcher,
    [string]$Phone,
    # Uses src/ui/dist as it is.
    [switch]$SkipBuild,
    # Only the tests whose name fits (a pattern of Playwright's -g); such a run is not recorded.
    [string]$Only,
    [double]$WaitMinutes = 20,
    # Leaves an iPhone this run started on (the next run is then faster).
    [switch]$KeepRunning,
    # Shows the iPhone's window on this desktop.
    [switch]$Visible
)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'TestRoom.ps1')
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'

$settingsFile = Join-Path $root '.security-local/iphone-tool.json'
$settings = if (Test-Path -LiteralPath $settingsFile) { [IO.File]::ReadAllText($settingsFile) | ConvertFrom-Json } else { $null }
if (-not $Launcher) { $Launcher = $env:EMBERDECK_IPHONE_LAUNCHER }
if (-not $Launcher -and $settings) { $Launcher = $settings.launcher }
if (-not $Phone) { $Phone = $env:EMBERDECK_IPHONE }
if (-not $Phone -and $settings) { $Phone = $settings.phone }
if (-not $Launcher -or -not (Test-Path -LiteralPath $Launcher) -or -not $Phone -or -not (Test-Path -LiteralPath (Join-Path $Phone 'Disk.img'))) {
    Write-Host 'SKIPPED: no virtual iPhone on this PC (.security-local/iphone-tool.json, see docs/development.md).' -ForegroundColor Yellow
    exit 2
}
$Launcher = [IO.Path]::GetFullPath($Launcher)
$Phone = [IO.Path]::GetFullPath($Phone)

# The running emulator of this iPhone and the port its control service answers on.
function Get-RunningIPhone {
    $folder = $Phone.TrimEnd('\').Replace('\', '/')
    foreach ($process in @(Get-CimInstance Win32_Process -Filter "Name='qemu-system-aarch64.exe'" -ErrorAction SilentlyContinue)) {
        $line = "$($process.CommandLine)".Replace('\', '/')
        if ($line.IndexOf("$folder/", [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
        if ($line -match 'virtio-vsock-user-pci[^"\s]*host-port=(\d+)') { return [pscustomobject]@{ id = [int]$process.ProcessId; port = [int]$Matches[1] } }
    }
}

# Starts a program on a Windows desktop of its own; every window it and its children open stays there.
Add-Type -TypeDefinition @'
using System; using System.ComponentModel; using System.Runtime.InteropServices; using System.Text;
public static class EmberDeckTestDesktop {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Start { public int cb; public string r, desktop, title; public int x, y, w, h, cw, ch, fill, flags; public short show, r2; public IntPtr r3, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] struct Made { public IntPtr process, thread; public int pid, tid; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktopW(string name, IntPtr a, IntPtr b, int flags, uint access, IntPtr c);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcessW(string app, StringBuilder line, IntPtr a, IntPtr b, bool inherit, uint flags, IntPtr env, string dir, ref Start s, out Made m);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  public static int Run(string desktop, string line, string dir) {
    if (desktop != null && CreateDesktopW(desktop, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero) == IntPtr.Zero) throw new Win32Exception();
    var s = new Start(); s.cb = Marshal.SizeOf(typeof(Start)); s.desktop = desktop; Made m;
    if (!CreateProcessW(null, new StringBuilder(line), IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, dir, ref s, out m)) throw new Win32Exception();
    CloseHandle(m.thread); CloseHandle(m.process);
    return m.pid; }
}
'@

function Start-IPhone {
    # Less than the tool's own 8 GB in iOS: enough for one web page, and it fits a PC in use. The settings' environment (for example
    # a smaller store for translated code) holds only for this start.
    $before = @{}
    if ($settings -and $settings.environment) { foreach ($value in $settings.environment.PSObject.Properties) { $before[$value.Name] = [Environment]::GetEnvironmentVariable($value.Name); [Environment]::SetEnvironmentVariable($value.Name, "$($value.Value)") } }
    try {
        $line = "`"$powershell`" -NoProfile -ExecutionPolicy Bypass -File `"$Launcher`" -VM `"$Phone`" -Mem 6G" + $(if ($Visible) { '' } else { ' -NoBar' })
        [void][EmberDeckTestDesktop]::Run($(if ($Visible) { $null } else { "EmberDeckIPhone$PID" }), $line, (Split-Path $Launcher -Parent))
    } finally { foreach ($name in $before.Keys) { [Environment]::SetEnvironmentVariable($name, $before[$name]) } }
    for ($i = 0; $i -lt 120; $i++) { $running = Get-RunningIPhone; if ($running) { return $running }; Start-Sleep -Seconds 1 }
    throw "The virtual iPhone did not start ($(Join-Path $Phone 'qemu.err.log'))."
}

function Stop-IPhone($running) {
    # iOS shuts down by itself; only an emulator that does not end in time is stopped, and only the one started here.
    try { & $powershell -NoProfile -ExecutionPolicy Bypass -File $Launcher -Stop -VM $Phone | Out-Null } catch { Write-Warning "$_" }
    for ($i = 0; $i -lt 60 -and (Get-Process -Id $running.id -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Seconds 1 }
    $left = Get-Process -Id $running.id -ErrorAction SilentlyContinue
    if ($left -and $left.ProcessName -eq 'qemu-system-aarch64') { Write-Warning 'The virtual iPhone did not shut down and was stopped.'; Stop-Process -Id $running.id -Force }
}

if (-not $SkipBuild) {
    npm run build --prefix (Join-Path $root 'src/ui')
    if ($LASTEXITCODE) { throw 'UI build failed' }
}
$running = Get-RunningIPhone
$started = $false
$code = 1
try {
    if ($running) { Write-Host "Using the virtual iPhone that already runs (port $($running.port)); it stays on." }
    else {
        if (-not (Wait-TestRoom 'iphone' $WaitMinutes)) { Write-Host 'NOT RUN: not enough free memory for the virtual iPhone. Close programs or run it later.' -ForegroundColor Yellow; exit 3 }
        Write-Host 'Starting the virtual iPhone (about a minute) ...'
        $running = Start-IPhone
        $started = $true
    }
    $env:EMBERDECK_E2E_IPHONE = "$($running.port)"
    Push-Location -LiteralPath (Join-Path $root 'src/ui')
    $tests = @('playwright', 'test', 'e2e/iphone.spec.ts', '--reporter=list')
    if ($Only) { $tests += @('-g', $Only) }
    try { npx @tests; $code = $LASTEXITCODE } finally { Pop-Location }
} finally {
    Remove-Item Env:EMBERDECK_E2E_IPHONE -ErrorAction SilentlyContinue
    if ($started -and -not $KeepRunning) { Stop-IPhone $running }
}
if ($code) { Write-Host 'FAIL: the phone page on iOS (pictures: artifacts/iphone)' -ForegroundColor Red; exit 1 }
if ($env:EMBERDECK_IPHONE_DIST -or $Only) { Write-Host 'Only a part, or another build than this working copy, was tested (-Only, EMBERDECK_IPHONE_DIST): not recorded.' -ForegroundColor Yellow }
else { & (Join-Path (Split-Path $PSScriptRoot -Parent) 'release/TestRecord.ps1') -Kind iphone -Write }
Write-Host 'PASS: the phone page on iOS (pictures: artifacts/iphone)' -ForegroundColor Green
exit 0
