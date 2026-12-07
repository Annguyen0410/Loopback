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

    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $png = $ms.ToArray()
    $bmp.Dispose()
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
          x    = [int][Math]::Round($r.X / $factor + $x)
          y    = [int][Math]::Round($r.Y / $factor + $y)
          w    = [int][Math]::Round($r.Width / $factor)
          h    = [int][Math]::Round($r.Height / $factor)
        }
      }
    }
    $wordsJson = ($words | ConvertTo-Json -Compress -Depth 5)
    if (-not $wordsJson) { $wordsJson = '[]' }
    # ConvertTo-Json serialises a single object without the array brackets.
    if ($words.Count -eq 1 -and $wordsJson.StartsWith('{')) { $wordsJson = '[' + $wordsJson + ']' }
    Emit ('{"id":' + $id + ',"ok":true,"words":' + $wordsJson + '}')
  } catch {
    $msg = [string]($_.Exception.Message) -replace '["\\]', ''
    Emit ('{"id":' + $id + ',"ok":false,"error":"' + $msg + '"}')
  }
}
