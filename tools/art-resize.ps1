# Shrinks the raw illustrations in art/raw to game-sized JPEGs in art/. Usage: powershell -File tools/art-resize.ps1
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$raw = Join-Path $root 'art\raw'
$out = Join-Path $root 'art'
$sizes = @{ p = 384; t = 512; s = 720 }   # longest side for squares, width for scenes
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
function Save-Small($src, $dst, $w) {
  $img = [System.Drawing.Image]::FromFile($src)
  $h = [int]($img.Height * $w / $img.Width)
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'HighQuality'; $g.PixelOffsetMode = 'HighQuality'
  $g.DrawImage($img, 0, 0, $w, $h)
  $p = New-Object System.Drawing.Imaging.EncoderParameters 1
  $p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 82L
  New-Item -ItemType Directory -Force (Split-Path -Parent $dst) | Out-Null
  $bmp.Save($dst, $enc, $p)
  $g.Dispose(); $bmp.Dispose(); $img.Dispose()
}
foreach ($k in $sizes.Keys) {
  $dir = Join-Path $raw $k
  if (Test-Path $dir) { Get-ChildItem $dir -Filter *.jpg | ForEach-Object { Save-Small $_.FullName (Join-Path $out "$k\$($_.Name)") $sizes[$k] } }
}
if (Test-Path (Join-Path $raw 'title.jpg')) { Save-Small (Join-Path $raw 'title.jpg') (Join-Path $out 'title.jpg') 720 }
Get-ChildItem $out -Recurse -Filter *.jpg | Where-Object { $_.FullName -notmatch '\\(raw|drafts)\\' } | Measure-Object Length -Sum | ForEach-Object { "{0} files, {1:N0} KB" -f $_.Count, ($_.Sum / 1KB) }
