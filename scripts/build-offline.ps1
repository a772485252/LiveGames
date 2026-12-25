$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$webDir = Join-Path $root 'web'
$outFile = Join-Path $root 'live-demo.html'

$utf8 = New-Object System.Text.UTF8Encoding($false)
$html = [System.IO.File]::ReadAllText((Join-Path $webDir 'index.html'), $utf8)

# 内联 CSS
$html = [regex]::Replace($html, '<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>', {
  param($m)
  $cssPath = Join-Path $webDir $m.Groups[1].Value
  $css = [System.IO.File]::ReadAllText($cssPath, $utf8)
  "<style>`n$css`n</style>"
})

# 内联 JS
$html = [regex]::Replace($html, '<script\s+src="([^"]+)"></script>', {
  param($m)
  $jsPath = Join-Path $webDir $m.Groups[1].Value
  $js = [System.IO.File]::ReadAllText($jsPath, $utf8)
  $js = [regex]::Replace($js, 'assets/(sprites|gifts)/[a-zA-Z0-9_-]+\.(png|webp)', {
    param($asset)
    $bytes = [System.IO.File]::ReadAllBytes((Join-Path $webDir $asset.Value))
    'data:image/' + $asset.Groups[2].Value + ';base64,' + [Convert]::ToBase64String($bytes)
  })
  $js = $js -replace '</script>', '<\/script>'
  "<script>`n$js`n</script>"
})

[System.IO.File]::WriteAllText($outFile, $html, $utf8)
$sizeKb = [math]::Round((Get-Item $outFile).Length / 1KB, 1)
Write-Output "Generated: $outFile ($sizeKb KB)"
