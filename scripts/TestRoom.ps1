# Room for the test runs that start a whole phone (dot-sourced by scripts/iphone/Test-IPhone.ps1 and
# scripts/release/Prepare-Release.ps1; tested by tests/EmberDeck.Tests/TestRoomTests.cs): how much memory each needs, whether
# two may run at the same time, and waiting until there is enough. A phone that does not fit makes Windows swap; then every
# program on the PC crawls and tests fail that are fine.

# Measured on the release PC: the virtual iPhone (6 GB in iOS, 2 GB for translated code, the rest for graphics), the Android
# emulator (AVD with 4 GB) together with the test's own host. cores: what each keeps busy.
$TestRoomNeeds = @{ iphone = @{ memoryGb = 11.5; cores = 6 }; android = @{ memoryGb = 6; cores = 4 } }
# Stays free for Windows and for whoever works on this PC meanwhile.
$TestRoomReserveGb = 2.5

# What Windows can still give out, in GB: the smaller one of free memory and what is left before the page file is full.
function Get-FreeTestMemory {
    $os = Get-CimInstance Win32_OperatingSystem
    [Math]::Round([Math]::Min($os.FreePhysicalMemory, $os.FreeVirtualMemory) / 1MB, 1)
}

# 'together' when all of $Runs fit at the same time, 'apart' when the largest one fits alone, else 'wait'. $Cores: the
# processor's threads; together they must leave a quarter of them.
function Get-TestPlan([string[]]$Runs, [double]$FreeGb, [int]$Cores) {
    $needs = @($Runs | ForEach-Object { if (-not $TestRoomNeeds[$_]) { throw "Unknown test run: $_" }; $TestRoomNeeds[$_] })
    $all = ($needs | ForEach-Object { $_.memoryGb } | Measure-Object -Sum).Sum + $TestRoomReserveGb
    $largest = ($needs | ForEach-Object { $_.memoryGb } | Measure-Object -Maximum).Maximum + $TestRoomReserveGb
    $busy = ($needs | ForEach-Object { $_.cores } | Measure-Object -Sum).Sum
    $names = $Runs -join ' and '
    $format = { param($gb) ([double]$gb).ToString('0.#', [Globalization.CultureInfo]::InvariantCulture) }
    $has = "$(& $format $FreeGb) GB free"
    if ($Runs.Count -gt 1 -and $FreeGb -ge $all -and $busy -le $Cores * .75) { return [pscustomobject]@{ plan = 'together'; needGb = $all; message = "$names run at the same time ($has, $(& $format $all) GB needed)" } }
    if ($FreeGb -ge $largest) {
        $why = if ($Runs.Count -lt 2) { "$has, $(& $format $largest) GB needed" } elseif ($FreeGb -lt $all) { "$has, $(& $format $all) GB needed for both" } else { "$Cores threads are too few for both" }
        return [pscustomobject]@{ plan = 'apart'; needGb = $largest; message = $(if ($Runs.Count -lt 2) { "$names fits ($why)" } else { "$names run one after the other ($why)" }) }
    }
    [pscustomobject]@{ plan = 'wait'; needGb = $largest; message = "not enough memory for $names ($has, $(& $format $largest) GB needed)" }
}

# Waits until $Run fits, at most $Minutes; $true when it does. $Measure and $EverySeconds: for the tests.
function Wait-TestRoom([string]$Run, [double]$Minutes, [scriptblock]$Measure = { Get-FreeTestMemory }, [double]$EverySeconds = 15) {
    $end = (Get-Date).AddMinutes($Minutes); $said = $false
    while ($true) {
        $plan = Get-TestPlan @($Run) (& $Measure) ([Environment]::ProcessorCount)
        if ($plan.plan -ne 'wait') { Write-Host "Memory: $($plan.message)"; return $true }
        if ((Get-Date) -ge $end) { Write-Host "Memory: $($plan.message)" -ForegroundColor Yellow; return $false }
        if (-not $said) { Write-Host "Waiting up to $Minutes minutes for memory: $($plan.message)" -ForegroundColor Yellow; $said = $true }
        Start-Sleep -Seconds $EverySeconds
    }
}
