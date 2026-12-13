# Turns the raw showcase captures into the files that go into docs/media, with ffmpeg only:
#   shots/<name>.png          -> docs/media/<name>.webp   (at most 1920 px wide, WebP quality 90, no metadata)
#   frames/<clip>/frames.txt  -> docs/media/<clip>.mp4    (H.264, 1280x720, real frame timing, no metadata)
#                             -> docs/media/<clip>.webp   (animated, 960 px, 12 fps; for the README; far smaller than GIF)
#                             -> docs/media/<clip>-poster.webp
# -Check only verifies files in docs/media and docs/assets: no EXIF/XMP/ICC/text chunks in images, no comment in GIFs,
# no metadata tags in MP4 except the encoder name. Used by the release gate (scripts/release/Prepare-Release.ps1) as well.
param(
    [string]$Raw = (Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'artifacts/showcase'),
    [string]$Out = (Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'docs/media'),
    [ValidateSet('all', 'media', 'brand')][string]$Part = 'all',
    [switch]$Check
)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$ffmpeg = Join-Path $root '.tools/ffmpeg/bin/ffmpeg.exe'
$ffprobe = Join-Path $root '.tools/ffmpeg/bin/ffprobe.exe'

function Test-MediaFile([string]$Path) {
    # Returns a list of problems for one file (empty = clean).
    $bytes = [IO.File]::ReadAllBytes($Path)
    $ascii = [Text.Encoding]::ASCII.GetString($bytes)
    $ext = [IO.Path]::GetExtension($Path).ToLowerInvariant()
    $problems = @()
    switch ($ext) {
        '.png' {
            $i = 8
            while ($i + 8 -le $bytes.Length) {
                $len = [BitConverter]::ToUInt32([byte[]]($bytes[($i + 3)..$i]), 0)
                $type = $ascii.Substring($i + 4, 4)
                if ($type -in 'tEXt', 'iTXt', 'zTXt', 'eXIf', 'iCCP', 'tIME') { $problems += "PNG chunk $type" }
                if ($type -eq 'IEND') { break }
                $i += 12 + $len
            }
        }
        '.webp' {
            $i = 12
            while ($i + 8 -le $bytes.Length) {
                $type = $ascii.Substring($i, 4)
                $len = [BitConverter]::ToUInt32($bytes, $i + 4)
                if ($type -in 'EXIF', 'XMP ', 'ICCP') { $problems += "WebP chunk $type" }
                $i += 8 + $len + ($len % 2)
            }
        }
        '.gif' { if ($ascii.Contains([string][char]0x21 + [char]0xFE)) { $problems += 'GIF comment extension' } }
        '.mp4' {
            $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
            $tags = & $ffprobe -v error -show_entries 'format_tags:stream_tags' -of default=nw=1 $Path 2>$null |
                Where-Object { $_ -and $_ -notmatch '^TAG:(language|handler_name|vendor_id|major_brand|minor_version|compatible_brands)=' -and $_ -notmatch '^TAG:encoder=Lav[cf]' }
            $ErrorActionPreference = $previous
            if ($tags) { $problems += "MP4 tags: $($tags -join ', ')" }
        }
        '.svg' { if ($ascii -match '<metadata|sodipodi|inkscape:|C:\\Users') { $problems += 'SVG editor metadata or local path' } }
    }
    $problems
}

if ($Check) {
    $dirs = @($Out, (Join-Path $root 'docs/assets')) | Where-Object { Test-Path $_ }
    $failed = 0
    foreach ($file in Get-ChildItem $dirs -Recurse -File -Include *.png, *.webp, *.gif, *.mp4, *.svg, *.jpg) {
        $p = @(Test-MediaFile $file.FullName)
        if ($p.Count) { $failed++; Write-Host "FAIL  $($file.Name): $($p -join '; ')" -ForegroundColor Red }
    }
    if ($failed) { exit 1 }
    Write-Host 'PASS  media metadata: no EXIF/XMP/ICC/text chunks or tags' -ForegroundColor Green
    exit 0
}

if (-not (Test-Path $ffmpeg)) { throw 'ffmpeg missing: run scripts/release/Install-ReleaseTools.ps1' }
New-Item -ItemType Directory -Force $Out | Out-Null
$common = @('-hide_banner', '-loglevel', 'error', '-y')
$noMeta = @('-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact')

if ($Part -ne 'brand') {
foreach ($shot in Get-ChildItem (Join-Path $Raw 'shots') -Filter *.png -ErrorAction SilentlyContinue) {
    $target = Join-Path $Out ($shot.BaseName + '.webp')
    # At most 1920 px wide, never enlarged (single-element shots such as the drawn phone are narrower).
    & $ffmpeg @common -i $shot.FullName -vf "scale='min(1920,iw)':-2:flags=lanczos" -c:v libwebp -quality 90 -compression_level 6 @noMeta $target
    if ($LASTEXITCODE) { throw "ffmpeg failed for $($shot.Name)" }
    Write-Host ("{0,-34} {1,7:N0} KB" -f ($shot.BaseName + '.webp'), ((Get-Item $target).Length / 1KB))
}

foreach ($clip in Get-ChildItem (Join-Path $Raw 'frames') -Directory -ErrorAction SilentlyContinue) {
    $list = Join-Path $clip.FullName 'frames.txt'
    if (-not (Test-Path $list)) { continue }
    $mp4 = Join-Path $Out ($clip.Name + '.mp4')
    $anim = Join-Path $Out ($clip.Name + '.webp')
    $poster = Join-Path $Out ($clip.Name + '-poster.webp')
    Push-Location $clip.FullName
    try {
        & $ffmpeg @common -f concat -safe 0 -i frames.txt -vf 'fps=30,scale=1280:-2:flags=lanczos,format=yuv420p' -c:v libx264 -preset slow -crf 22 -movflags +faststart -an @noMeta $mp4
        if ($LASTEXITCODE) { throw "MP4 failed for $($clip.Name)" }
        & $ffmpeg @common -f concat -safe 0 -i frames.txt -vf 'fps=12,scale=960:-2:flags=lanczos' -c:v libwebp_anim -lossless 0 -quality 72 -compression_level 6 -loop 0 @noMeta $anim
        if ($LASTEXITCODE) { throw "Animated WebP failed for $($clip.Name)" }
        $first = (Get-ChildItem -Filter *.jpg | Sort-Object Name | Select-Object -First 1).FullName
        & $ffmpeg @common -i $first -vf 'scale=1280:-2:flags=lanczos' -c:v libwebp -quality 88 @noMeta $poster
        if ($LASTEXITCODE) { throw "Poster failed for $($clip.Name)" }
    } finally { Pop-Location }
    Write-Host ("{0,-34} mp4 {1,6:N0} KB  webp {2,6:N0} KB" -f $clip.Name, ((Get-Item $mp4).Length / 1KB), ((Get-Item $anim).Length / 1KB))
}
}

# Brand images (brand.showcase.ts): README banners as WebP with alpha, social preview and logo as clean PNG.
$assets = Join-Path $root 'docs/assets'
if ($Part -ne 'media') {
foreach ($img in Get-ChildItem (Join-Path $Raw 'brand') -Filter *.png -ErrorAction SilentlyContinue) {
    if ($img.BaseName -like 'banner-*') {
        $target = Join-Path $assets ($img.BaseName + '.webp')
        & $ffmpeg @common -i $img.FullName -c:v libwebp -quality 92 -compression_level 6 @noMeta $target
    } else {
        $target = Join-Path $assets ($img.BaseName + '.png')
        & $ffmpeg @common -i $img.FullName -c:v png -compression_level 9 -pred mixed @noMeta $target
    }
    if ($LASTEXITCODE) { throw "ffmpeg failed for $($img.Name)" }
    Write-Host ("{0,-34} {1,7:N0} KB" -f (Split-Path $target -Leaf), ((Get-Item $target).Length / 1KB))
}
}
$social = Join-Path $assets 'social-preview.png'
if ((Test-Path $social) -and (Get-Item $social).Length -ge 1MB) { throw 'social-preview.png must stay below 1 MB (GitHub limit).' }

& $PSCommandPath -Out $Out -Check
exit $LASTEXITCODE
