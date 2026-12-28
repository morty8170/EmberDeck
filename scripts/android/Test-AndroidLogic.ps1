<#
.SYNOPSIS
  Unit tests of the Android app's pure Java logic (android/test, *Test.java) on the PC, without a device and without
  JUnit: javac --release 17 + android/test/TestRunner.java (finds test* methods by reflection).

.DESCRIPTION
  Compiles the app sources that use no Android classes (no "import android." line, e.g. Connection.java, Profile.java)
  together with the tests into android/out/test and runs them. Prints one line per test and "n passed, m failed";
  exit code 0 only when all passed. Needs only a JDK 17+ (scripts/android/AndroidTools.ps1 Find-Jdk; on GitHub's runners
  JAVA_HOME_17_X64/JAVA_HOME_21_X64).
#>
param([string]$Sdk, [string]$Jdk)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AndroidTools.ps1')
if (-not $Jdk) { $Jdk = Find-Jdk (Find-AndroidSdk $Sdk) }
if (-not $Jdk) { $Jdk = Find-Jdk (Find-AndroidSdkRoot $Sdk) }
if (-not $Jdk) { throw 'Kein JDK 17+ gefunden: scripts/android/Install-AndroidToolchain.ps1 ausführen oder JAVA_HOME setzen.' }
$app = Join-Path $AndroidRepo 'android'
$out = Join-Path $app 'out\test'
if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $out 'classes') | Out-Null

$pure = @(Get-ChildItem -LiteralPath (Join-Path $app 'src') -Recurse -Filter *.java | Where-Object { [IO.File]::ReadAllText($_.FullName) -notmatch '(?m)^\s*import\s+android\.' })
# android/test/probe is an Android test app of Test-AndroidApp.ps1 (emulator only), not a PC test.
$tests = @(Get-ChildItem -LiteralPath (Join-Path $app 'test') -Recurse -Filter *.java | Where-Object { $_.FullName -notlike (Join-Path $app 'test\probe\*') })
$classes = @($tests | Where-Object Name -like '*Test.java' | ForEach-Object {
        $relative = $_.FullName.Substring((Join-Path $app 'test').Length + 1)
        $relative.Substring(0, $relative.Length - 5).Replace('\', '.')
    })
if (-not $classes.Count) { throw 'Keine Testklassen (*Test.java) unter android/test.' }
$list = Join-Path $out 'sources.txt'
[IO.File]::WriteAllLines($list, @(($pure + $tests) | ForEach-Object { '"' + $_.FullName.Replace('\', '/') + '"' }), (New-Object Text.UTF8Encoding($false)))
Write-Host "[java-test] javac ($($pure.Count) App-Dateien ohne Android-Klassen, $($tests.Count) Testdateien)"
Invoke-Tool (Join-Path $Jdk 'bin\javac.exe') @('--release', '17', '-encoding', 'UTF-8', '-Xlint:all,-options', '-d', (Join-Path $out 'classes'), "@$list") | Out-Null

$ErrorActionPreference = 'Continue'
# The app sets Origin itself (Android lets it); a desktop JDK drops that header unless it is told not to.
& (Join-Path $Jdk 'bin\java.exe') "-Dsun.net.http.allowRestrictedHeaders=true" "-Demberdeck.fixtures=$(Join-Path $AndroidRepo 'tests\EmberDeck.Tests\Fixtures')" -cp (Join-Path $out 'classes') TestRunner @classes 2>&1 | ForEach-Object { "$_" } | ForEach-Object {
    $color = if ($_ -like 'FAIL*') { 'Red' } elseif ($_ -match '^\d+ passed, 0 failed$') { 'Green' } elseif ($_ -match '^\d+ passed') { 'Red' } else { 'Gray' }
    Write-Host $_ -ForegroundColor $color
}
exit $LASTEXITCODE
