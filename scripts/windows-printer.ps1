param([ValidateSet('list','print')][string]$Action)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
if ($Action -eq 'list') {
  $printers = @(Get-CimInstance Win32_Printer | ForEach-Object { @{ name=$_.Name; driver=$_.DriverName; port=$_.PortName; offline=[bool]$_.WorkOffline; isDefault=[bool]$_.Default } })
  ConvertTo-Json -InputObject $printers -Compress
  exit 0
}
$payload = [Console]::In.ReadToEnd() | ConvertFrom-Json
Add-Type -AssemblyName System.Drawing
$document = [System.Drawing.Printing.PrintDocument]::new()
$fontSize = if ($payload.width -eq 58) { 7.5 } else { 8.5 }
$font = [System.Drawing.Font]::new('Consolas', [single]$fontSize, [System.Drawing.FontStyle]::Bold)
$heading = [System.Drawing.Font]::new('Consolas', [single]($fontSize * 1.45), [System.Drawing.FontStyle]::Bold)
$divider = [System.Drawing.Pen]::new([System.Drawing.Color]::Black, 1.25)
$logo = $null
$pix = $null
$pixStream = $null
try {
  $document.PrinterSettings.PrinterName = [string]$payload.printer
  if (-not $document.PrinterSettings.IsValid) { throw 'A impressora selecionada não está instalada.' }
  $document.DocumentName = 'Castelinho - Cupom'
  $document.PrintController = [System.Drawing.Printing.StandardPrintController]::new()
  $document.DefaultPageSettings.Margins = [System.Drawing.Printing.Margins]::new(0,0,0,0)
  $document.DefaultPageSettings.Color = $false
  if ($payload.logo -and (Test-Path -LiteralPath $payload.logo)) {
    $logo = [System.Drawing.Image]::FromFile($payload.logo)
  }
  if ($payload.pixImage) {
    $pixStream = [System.IO.MemoryStream]::new([Convert]::FromBase64String($payload.pixImage))
    $pix = [System.Drawing.Image]::FromStream($pixStream)
  }

  $paperWidth = [int][Math]::Round([int]$payload.width / 25.4 * 100)
  $logoWidth = 142
  $logoHeight = if ($logo) { $logoWidth * $logo.Height / $logo.Width + 8 } else { 0 }
  $textHeight = 0
  foreach ($line in $payload.lines) {
    $textHeight += $(if ($line.style -in 'heading','pizza-size') { 24 } elseif ($line.style -eq 'rule') { 12 } else { 17 })
  }
  $paperHeight = [int][Math]::Ceiling(24 + $logoHeight + $textHeight + $(if ($pix) { 102 } else { 0 }))
  $document.DefaultPageSettings.PaperSize = [System.Drawing.Printing.PaperSize]::new('Cupom Castelinho', $paperWidth, $paperHeight)
  $document.add_PrintPage({
    param($sender,$page)
    $graphics = $page.Graphics
    $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::SingleBitPerPixelGridFit
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
    $width = [Math]::Min($paperWidth, $page.PageSettings.PrintableArea.Width)
    if ($page.PageSettings.PrintableArea.Height -lt ($paperHeight - 12)) {
      throw 'Confira a largura e o tamanho da bobina configurados no driver do Windows.'
    }
    $y = 5
    if ($logo) {
      $graphics.DrawImage($logo, [single](($width - $logoWidth) / 2), [single]$y, [single]$logoWidth, [single]($logoHeight - 8))
      $y += $logoHeight
    }
    foreach ($line in $payload.lines) {
      if ($line.style -eq 'rule') {
        $graphics.DrawLine($divider, [single]8, [single]($y + 5), [single]($width - 8), [single]($y + 5))
        $y += 12
        continue
      }
      $large = $line.style -in 'heading','pizza-size'
      $lineFont = if ($large) { $heading } else { $font }
      $size = $graphics.MeasureString([string]$line.text, $lineFont)
      $fitted = $null
      if ($size.Width -gt ($width - 16)) {
        $fitted = [System.Drawing.Font]::new($lineFont.FontFamily, [single]($lineFont.Size * ($width - 16) / $size.Width), $lineFont.Style)
        $lineFont = $fitted
        $size = $graphics.MeasureString([string]$line.text, $lineFont)
      }
      try {
        $x = if ($large -or $line.style -eq 'center') { [Math]::Max(8, ($width - $size.Width) / 2) } else { 8 }
        $graphics.DrawString([string]$line.text, $lineFont, [System.Drawing.Brushes]::Black, [single]$x, [single]$y)
      } finally { if ($fitted) { $fitted.Dispose() } }
      $y += $(if ($large) { 24 } else { 17 })
    }
    if ($pix) {
      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
      $graphics.DrawImage($pix, [single](($width - 92) / 2), [single]($y + 4), [single]92, [single]92)
    }
    $page.HasMorePages = $false
  })
  $document.Print()
  ConvertTo-Json -InputObject @{ queued=$true } -Compress
} finally {
  $document.Dispose()
  $font.Dispose()
  $heading.Dispose()
  $divider.Dispose()
  if ($logo) { $logo.Dispose() }
  if ($pix) { $pix.Dispose() }
  if ($pixStream) { $pixStream.Dispose() }
}
