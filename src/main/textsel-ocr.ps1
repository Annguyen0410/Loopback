# Text selection mode — screen OCR helper.
#
# One long-lived PowerShell process, spoken to over stdin/stdout as JSON lines:
#
#   → {"id":1,"x":100,"y":200,"w":800,"h":120}      region in PHYSICAL screen px
#   ← {"id":1,"ok":true,"words":[{"text":"Hello","x":104,"y":210,"w":42,"h":16}]}
#   ← {"id":1,"ok":false,"error":"..."}
#
# It starts with one line {"ready":true,"lang":"vi-VN"} once WinRT OCR is up.
# Word boxes are physical screen pixels (the region's origin is added back), the
# same space GetCursorPos speaks — the process marks itself DPI-aware FIRST so
# Windows never rescales its coordinates on a >100% desktop.
#
# Why PowerShell: Windows.Media.Ocr ships with Windows 10/11, needs no extra
# dependency and reads text from anywhere — including pages and apps where
# selection is blocked, and text baked into images.

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'

# ── Physical pixels, never virtualised coordinates ──
try {
  Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);' -Name 'Dpi' -Namespace 'TextSel' -UsingNamespace System.Runtime.InteropServices | Out-Null
  [TextSel.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
} catch {}
try {
  Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();' -Name 'Dpi2' -Namespace 'TextSel' -UsingNamespace System.Runtime.InteropServices | Out-Null
  [TextSel.Dpi2]::SetProcessDPIAware() | Out-Null
} catch {}

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Runtime.WindowsRuntime

$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataWriter, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]

# WinRT async → blocking. Generic AsTask(IAsyncOperation<T>) via reflection.
function Await($WinRtTask, $ResultType) {
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() |
    Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  $netTask = $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}

# ── Engine: Vietnamese first (the app's users read Vietnamese pages), then the
#    user profile languages, then whatever recognizer Windows has. ──
$engine = $null
foreach ($tag in @('vi-VN', 'en-US')) {
  try {
    $lang = [Windows.Globalization.Language]::new($tag)
    if ([Windows.Media.Ocr.OcrEngine]::IsLanguageSupported($lang)) {
      $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
      if ($engine) { break }
    }
  } catch {}
}
if (-not $engine) {
  try { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() } catch {}
}
if (-not $engine) {
  try {
    $available = @([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages)
    if ($available.Count -gt 0) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($available[0]) }
  } catch {}
}
if (-not $engine) {
  Write-Output ('{"ready":false,"error":"no OCR language pack"}')
  exit 1
}

function Emit([string]$line) {
  [Console]::Out.WriteLine($line)
  [Console]::Out.Flush()
}

Emit ('{"ready":true,"lang":"' + $engine.RecognizerLanguage.LanguageTag + '"}')

$screen = [System.Windows.Forms.SystemInformation]::VirtualScreen

# ── One recognition pass over a prepared bitmap → word boxes in the screen's
#    physical pixels ($offX/$offY is where the capture came from). ──
function Recognize-Bmp {
  param([System.Drawing.Bitmap]$src, [int]$factor, [int]$offX, [int]$offY)

  $ms = New-Object System.IO.MemoryStream
  $src.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $png = $ms.ToArray()
  $ms.Dispose()

  $stream = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
  $writer = [Windows.Storage.Streams.DataWriter]::new($stream.GetOutputStreamAt(0))
  $writer.WriteBytes($png)
  $null = Await ($writer.StoreAsync()) ([uint32])
  $null = $writer.DetachStream()
  $stream.Seek(0) | Out-Null

  $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])

  $words = @()
  foreach ($ocrLine in $result.Lines) {
    foreach ($word in $ocrLine.Words) {
      $r = $word.BoundingRect
      $words += [pscustomobject]@{
        text = [string]$word.Text
        x    = [int][Math]::Round($r.X / $factor + $offX)
        y    = [int][Math]::Round($r.Y / $factor + $offY)
        w    = [int][Math]::Round($r.Width / $factor)
        h    = [int][Math]::Round($r.Height / $factor)
      }
    }
  }
  return ,$words
}

# ── The same pixels as pure luminance — INVERTED for dark panels. Windows OCR
#    treats white-on-dark glyphs worse than dark-on-white ones, and dropping
#    colour noise helps coloured text; measured 27/35 → 29/35 on 8-12px mixed
#    panels. The ColorMatrix does luma + optional invert in one draw (a
#    per-pixel loop here would cost seconds at this size). ──
function To-Luminance {
  param([System.Drawing.Bitmap]$src)

  # 32x32 thumbnail → mean luminance decides dark/light treatment.
  $thumb = New-Object System.Drawing.Bitmap 32, 32
  $tg = [System.Drawing.Graphics]::FromImage($thumb)
  try {
    $tg.DrawImage($src, 0, 0, 32, 32)
  } finally {
    $tg.Dispose()
  }
  $sum = 0.0
  $n = 0
  for ($ty = 0; $ty -lt 32; $ty++) {
    for ($tx = 0; $tx -lt 32; $tx++) {
      $c = $thumb.GetPixel($tx, $ty)
      $sum += 0.299 * $c.R + 0.587 * $c.G + 0.114 * $c.B
      $n++
    }
  }
  $thumb.Dispose()
  $dark = ($sum / [Math]::Max(1, $n)) -lt 128

  $dst = New-Object System.Drawing.Bitmap $src.Width, $src.Height
  $gg = [System.Drawing.Graphics]::FromImage($dst)
  $ia = $null
  try {
    # ColorMatrix rows are source channels, columns destinations (row-vector
    # multiply); row 4 is the additive offset in 0..1 units.
    $cm = New-Object System.Drawing.Imaging.ColorMatrix
    $s = 1.0
    $o = 0.0
    if ($dark) { $s = -1.0; $o = 1.0 }
    $cm.Matrix00 = 0.299 * $s; $cm.Matrix01 = 0.299 * $s; $cm.Matrix02 = 0.299 * $s
    $cm.Matrix10 = 0.587 * $s; $cm.Matrix11 = 0.587 * $s; $cm.Matrix12 = 0.587 * $s
    $cm.Matrix20 = 0.114 * $s; $cm.Matrix21 = 0.114 * $s; $cm.Matrix22 = 0.114 * $s
    $cm.Matrix33 = 1
    $cm.Matrix40 = $o; $cm.Matrix41 = $o; $cm.Matrix42 = $o
    $ia = New-Object System.Drawing.Imaging.ImageAttributes
    $ia.SetColorMatrix($cm)
    $rect = New-Object System.Drawing.Rectangle 0, 0, $src.Width, $src.Height
    $gg.DrawImage($src, $rect, 0, 0, $src.Width, $src.Height, [System.Drawing.GraphicsUnit]::Pixel, $ia)
  } finally {
    $gg.Dispose()
    if ($null -ne $ia) { $ia.Dispose() }
  }
  return $dst
}

# ── Union of two word lists: the same word seen by both passes collapses to
#    ONE box (keeping the longer text — OCR truncates more than it invents),
#    words only one pass found are kept. ──
function Merge-Words {
  param($base, $extra)

  $out = New-Object System.Collections.ArrayList
  foreach ($w in @($base)) {
    if ($null -ne $w) { [void]$out.Add($w) }
  }
  foreach ($w in @($extra)) {
    if ($null -eq $w) { continue }
    $dup = $false
    for ($i = 0; $i -lt $out.Count; $i++) {
      $o = $out[$i]
      $ix = [Math]::Min(($o.x + $o.w), ($w.x + $w.w)) - [Math]::Max($o.x, $w.x)
      $iy = [Math]::Min(($o.y + $o.h), ($w.y + $w.h)) - [Math]::Max($o.y, $w.y)
      if ($ix -le 0 -or $iy -le 0) { continue }
      $area = $ix * $iy
      $minArea = [Math]::Min(($o.w * $o.h), ($w.w * $w.h))
      if ($minArea -gt 0 -and $area -ge 0.5 * $minArea) {
        $dup = $true
        # When the passes disagree, prefer the reading with MORE real
        # characters (letters/digits) - not the longer string: "DeepAI" must
        # beat "Deep.Al", and truncations still lose. Ties keep pass 1.
        $alnumNew = ([regex]::Matches($w.text, '[A-Za-z0-9]')).Count
        $alnumOld = ([regex]::Matches($o.text, '[A-Za-z0-9]')).Count
        if ($alnumNew -gt $alnumOld) { $out[$i] = $w }
        break
      }
    }
    if (-not $dup) { [void]$out.Add($w) }
  }
  return ,$out.ToArray()
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $line = $line.Trim()
  if (-not $line) { continue }
  $id = 0
  try {
    $req = $line | ConvertFrom-Json
    $id = [int]$req.id

    $x = [Math]::Max($screen.X, [int][Math]::Floor([double]$req.x))
    $y = [Math]::Max($screen.Y, [int][Math]::Floor([double]$req.y))
    $w = [int][Math]::Ceiling([double]$req.w)
    $h = [int][Math]::Ceiling([double]$req.h)
    $w = [Math]::Min($w, $screen.X + $screen.Width - $x)
    $h = [Math]::Min($h, $screen.Y + $screen.Height - $y)
    if ($w -le 0 -or $h -le 0) {
      Emit ('{"id":' + $id + ',"ok":true,"words":[]}')
      continue
    }

    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
      $g.CopyFromScreen($x, $y, 0, 0, (New-Object System.Drawing.Size($w, $h)))
    } finally {
      $g.Dispose()
    }

    # ── Small text needs big glyphs. UI panels (toolbars, lists, captions —
    #    selectable or not) render 10-14px type that Windows OCR reads poorly
    #    at 1:1, so small captures are scaled up before recognition and the
    #    word boxes are mapped back down afterwards. ──
    $factor = [int][Math]::Min(3, [Math]::Max(1, [Math]::Floor(4096.0 / [Math]::Max($w, $h))))
    if ($factor -gt 1) {
      $scaled = New-Object System.Drawing.Bitmap ([int]($w * $factor)), ([int]($h * $factor))
      $sg = [System.Drawing.Graphics]::FromImage($scaled)
      try {
        $sg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $sg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $sg.DrawImage($bmp, 0, 0, $scaled.Width, $scaled.Height)
      } finally {
        $sg.Dispose()
      }
      $bmp.Dispose()
      $bmp = $scaled
    }

    # ── Two recognition passes merged: the upscaled pixels as drawn, then the
    #    same pixels as luminance (inverted for dark panels). The passes
    #    disagree exactly where recognition is weak (tiny glyphs, coloured
    #    text), so the merged list reads better than either alone — measured
    #    85/100 → 87/100 on 9-16px UI text. Tracking asks for one pass: it
    #    only needs the OFFSET of already-known words, not perfect text. ──
    $words = Recognize-Bmp $bmp $factor $x $y
    $passes = 1
    if ($null -ne $req.passes) {
      $passes = [int][Math]::Max(1, [Math]::Min(2, [double]$req.passes))
    }
    if ($passes -ge 2) {
      $gray = To-Luminance $bmp
      try {
        $words = Merge-Words $words (Recognize-Bmp $gray $factor $x $y)
      } finally {
        $gray.Dispose()
      }
    }
    $bmp.Dispose()
    $bmp = $null

    $wordsJson = ($words | ConvertTo-Json -Compress -Depth 5)
    if (-not $wordsJson) { $wordsJson = '[]' }
    # ConvertTo-Json serialises a single object without the array brackets.
    if ($words.Count -eq 1 -and $wordsJson.StartsWith('{')) { $wordsJson = '[' + $wordsJson + ']' }
    Emit ('{"id":' + $id + ',"ok":true,"words":' + $wordsJson + '}')
  } catch {
    if ($bmp -is [System.Drawing.Bitmap]) { $bmp.Dispose() }
    $bmp = $null
    $msg = [string]($_.Exception.Message) -replace '["\\]', ''
    Emit ('{"id":' + $id + ',"ok":false,"error":"' + $msg + '"}')
  }
}
