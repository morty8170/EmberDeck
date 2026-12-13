# Checks for Prepare-Release.ps1 that only look at git numbers and file texts (dot-sourced; tested by
# tests/EmberDeck.Tests/ReleaseChecksTests.cs).

# A visible interface change: stylesheets, components and the dock, grid, layout and preset code of the interface.
# Not translations, "what's new", the what's-new tour itself or tests.
$ReleaseLayoutPattern = '^src/ui/src/(?!locales/|onboarding/(whatsNew|newsTour)\.ts$).*(\.css|\.tsx|(dock|grid|layout|preset)[^/]*\.ts)$'

# Files and changed lines of the interface layout in "git diff --numstat" lines (added<TAB>removed<TAB>path).
function Get-LayoutChange([string[]]$NumStat) {
    $files = 0; $lines = 0
    foreach ($row in $NumStat) {
        if (-not $row) { continue }
        $added, $removed, $path = $row -split "`t", 3
        if ($path -notmatch $ReleaseLayoutPattern -or $path -match '\.test\.tsx?$') { continue }
        $files++; $lines += [int]("0$added" -replace '\D') + [int]("0$removed" -replace '\D')
    }
    [pscustomobject]@{ files = $files; lines = $lines; visible = ($lines -ge 100 -or $files -ge 8) }
}

# The versions that have a what's-new tour in src/ui/src/onboarding/newsTour.ts: entries '"x.y.z": [' of the tours
# table and later assignments 'tours["x.y.z"] = ...' (a fix release that shows its feature release's tour).
function Get-TourVersions([string]$Source) {
    $found = @([regex]::Matches($Source, '(?m)^\s*"(\d+\.\d+\.\d+)"\s*:\s*\[') | ForEach-Object { $_.Groups[1].Value }) +
        @([regex]::Matches($Source, 'tours\[\s*"(\d+\.\d+\.\d+)"\s*\]\s*=') | ForEach-Object { $_.Groups[1].Value })
    @($found | Select-Object -Unique)
}

# The tour a version shows, like hasNewsTour() in newsTour.ts: the newest tour of the same minor version up to this
# version (0.25.2 shows the 0.25 tour). $null when the minor version has none.
function Find-TourForVersion([string[]]$Tours, [string]$Version) {
    $minor = ($Version -split '\.')[0..1] -join '.'
    @($Tours | Where-Object { (($_ -split '\.')[0..1] -join '.') -eq $minor -and [version]$_ -le [version]$Version } |
        Sort-Object { [version]$_ }) | Select-Object -Last 1
}

# A release whose interface changed visibly since the last tag needs a what's-new tour for its minor version, unless
# the maintainer says why not (-NoTour "<reason>"). Patch versions may reuse the tour of their minor version.
function Test-ReleaseTour([string]$Version, $Change, [string[]]$Tours, [string]$NoTour, [string]$Since) {
    $tour = Find-TourForVersion $Tours $Version
    $minor = (($Version -split '\.')[0..1] -join '.')
    $what = "$($Change.files) layout files, $($Change.lines) lines since $Since"
    if (-not $Change.visible) { return [pscustomobject]@{ ok = $true; needed = $false; tour = $tour; message = "no visible interface change that needs a tour ($what)" } }
    if ($tour) { return [pscustomobject]@{ ok = $true; needed = $true; tour = $tour; message = "what's-new tour $tour covers $Version ($what)" } }
    if ($NoTour) { return [pscustomobject]@{ ok = $true; needed = $true; tour = $null; message = "no what's-new tour for $minor on purpose ($what): $NoTour" } }
    [pscustomobject]@{ ok = $false; needed = $true; tour = $null; message = "The interface changed visibly ($what), but $minor has no what's-new tour. Add one to src/ui/src/onboarding/newsTour.ts (tours[`"$Version`"], German texts with msg() and their English entries), or run again with -NoTour `"<reason>`" if this release deliberately has none." }
}
