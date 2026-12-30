# Text selection mode — screen OCR helper.
#
# One long-lived PowerShell process, spoken to over stdin/stdout as JSON lines:
#
#   → {"id":1,"x":100,"y":200,"w":800,"h":120}      region in PHYSICAL screen px
#   ← {"id":1,"ok":true,"words":[{"text":"Hello","x":104,"y":210,"w":42,"h":16}]}
#   ← {"id":1,"ok":false,"error":"..."}
#
# It starts with one line {"ready":true,"lang":"en",...} once OCR is up.
# The bundled RapidOCR/PP-OCR model is the default recognizer (English text,
# digits and punctuation, with Chinese glyphs in its dictionary). Windows OCR
# stays as an English-first fallback when the native bundle cannot load.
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

# ── Engine: English first by default — Windows' English recognizer is the most
#    accurate one for mixed UI text, code, digits and punctuation. Vietnamese
#    and the user's profile languages remain fallbacks, and LOOPBACK_OCR_LANG
#    can put a specific installed language first. ──
$engine = $null
$preferredTags = @('en-US', 'en-GB', 'vi-VN')
if ($env:LOOPBACK_OCR_LANG) { $preferredTags = @($env:LOOPBACK_OCR_LANG) + $preferredTags }
foreach ($tag in $preferredTags) {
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

# ── Native recognizer (RapidOCR / PP-OCR on NCNN) ──
# Windows OCR's built-in recognizer is fast but systematically misreads small
# UI text: "~" becomes "-"/"•", "10" becomes "IO", "DeepAI" becomes "DeepAl",
# "Qwen" becomes "Qvæn". The bundled RapidOCR NCNN runtime (loaded through its
# small JSON C ABI, no external service or Python needed) is markedly more
# accurate on 10-14px screen text. WinRT remains the fallback if the native
# runtime cannot be loaded for any reason.
$script:nativeRoot = Join-Path $PSScriptRoot 'textsel-ocr'
if ($env:LOOPBACK_OCR_ROOT) { $script:nativeRoot = $env:LOOPBACK_OCR_ROOT }
$script:nativeReady = $false
$script:nativeHandle = [UInt64]0
$script:nativeError = ''

$nativeCs = @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class RapidOcrNative {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr LoadLibraryW(string path);
  [DllImport("kernel32.dll", CharSet = CharSet.Ansi, SetLastError = true)]
  static extern IntPtr GetProcAddress(IntPtr mod, string name);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
  delegate UIntPtr JsonFn(IntPtr input, UIntPtr inputLen, IntPtr output, UIntPtr outputCap);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
  delegate int IntFn();

  static JsonFn createFn, loadFn, inferFn, destroyFn;
  static IntPtr mainMod;

  public static string Init(string nativeDir) {
    Environment.SetEnvironmentVariable("ZIMAOS_NCNN_NATIVE_LIBRARY_PATH", System.IO.Path.Combine(nativeDir, "ncnn.dll"));
    IntPtr ncnn = LoadLibraryW(System.IO.Path.Combine(nativeDir, "ncnn.dll"));
    if (ncnn == IntPtr.Zero) return "ncnn.dll load failed: " + Marshal.GetLastWin32Error();
    mainMod = LoadLibraryW(System.IO.Path.Combine(nativeDir, "zima_ncnn_runtime_v7.dll"));
    if (mainMod == IntPtr.Zero) return "OCR runtime load failed: " + Marshal.GetLastWin32Error();
    IntPtr p = GetProcAddress(mainMod, "filens_ocr_memory_input_v1");
    if (p == IntPtr.Zero) return "missing memory input export";
    IntFn memory = (IntFn)Marshal.GetDelegateForFunctionPointer(p, typeof(IntFn));
    if (memory() != 1) return "unsupported OCR memory input ABI";
    IntPtr pc = GetProcAddress(mainMod, "zima_ncnn_create_json_v2");
    IntPtr pl = GetProcAddress(mainMod, "zima_ncnn_load_json_v2");
    IntPtr pi = GetProcAddress(mainMod, "zima_ncnn_infer_json_v2");
    IntPtr pd = GetProcAddress(mainMod, "zima_ncnn_destroy_json_v2");
    if (pc == IntPtr.Zero || pl == IntPtr.Zero || pi == IntPtr.Zero || pd == IntPtr.Zero) return "missing OCR runtime export";
    createFn = (JsonFn)Marshal.GetDelegateForFunctionPointer(pc, typeof(JsonFn));
    loadFn = (JsonFn)Marshal.GetDelegateForFunctionPointer(pl, typeof(JsonFn));
    inferFn = (JsonFn)Marshal.GetDelegateForFunctionPointer(pi, typeof(JsonFn));
    destroyFn = (JsonFn)Marshal.GetDelegateForFunctionPointer(pd, typeof(JsonFn));
    return "";
  }

  static string Call(JsonFn fn, string request) {
    byte[] input = Encoding.UTF8.GetBytes(request);
    byte[] output = new byte[4 << 20];
    IntPtr pin = Marshal.AllocHGlobal(input.Length + 1);
    IntPtr pout = Marshal.AllocHGlobal(output.Length);
    try {
      Marshal.Copy(input, 0, pin, input.Length);
      Marshal.WriteByte(pin, input.Length, 0);
      ulong size = (ulong)fn(pin, (UIntPtr)(ulong)input.Length, pout, (UIntPtr)(ulong)output.Length);
      if (size == 0 || size > (ulong)output.Length) return "{\"error\":\"invalid OCR response size " + size + "\"}";
      byte[] res = new byte[(int)size];
      Marshal.Copy(pout, res, 0, (int)size);
      return Encoding.UTF8.GetString(res).TrimEnd('\0');
    } finally {
      Marshal.FreeHGlobal(pin);
      Marshal.FreeHGlobal(pout);
    }
  }

  public static string Create() {
    return Call(createFn, "{}");
  }

  public static string Load(ulong handle, string modelDir) {
    string esc = modelDir.Replace("\\", "\\\\").Replace("\"", "\\\"");
    return Call(loadFn,
      "{\"handle_id\":" + handle +
      ",\"model_class\":\"ocr\",\"bundle_id\":\"rapidocr-ncnn\",\"bundle_path\":\"" + esc +
      "\",\"backend_candidates\":[\"cpu\"],\"allow_cpu_fallback\":true,\"thread_limit\":1}");
  }

  public static string Infer(ulong handle, string base64, int maxSideLen) {
    long deadline = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds + 30000;
    StringBuilder sb = new StringBuilder(base64.Length + 320);
    sb.Append("{\"handle_id\":").Append(handle)
      .Append(",\"model_class\":\"ocr\",\"bundle_id\":\"rapidocr-ncnn\",\"task\":\"ocr\",\"thread_limit\":1,\"deadline_unix_milli\":")
      .Append(deadline)
      .Append(",\"input\":{\"image_base64\":\"").Append(base64)
      .Append("\",\"params\":{\"padding\":50,\"max_side_len\":").Append(maxSideLen)
      .Append(",\"box_score_thresh\":0.3,\"box_thresh\":0.3,\"unclip_ratio\":1.6,\"run_det\":true,\"run_cls\":true,\"run_rec\":true,\"do_angle\":true,\"most_angle\":false}}}");
    return Call(inferFn, sb.ToString());
  }

  public static string Destroy(ulong handle) {
    return Call(destroyFn, "{\"handle_id\":" + handle + "}");
  }
}
'@

try {
  $nativeDir = Join-Path $script:nativeRoot 'native'
  $modelDir = Join-Path $script:nativeRoot 'models\rapidocr-ncnn'
  if ((Test-Path (Join-Path $nativeDir 'ncnn.dll')) -and
      (Test-Path (Join-Path $nativeDir 'zima_ncnn_runtime_v7.dll')) -and
      (Test-Path (Join-Path $modelDir 'det\PP-OCRv6_small_det.bin'))) {
    Add-Type -TypeDefinition $nativeCs -Language CSharp
    $nativeErr = [RapidOcrNative]::Init($nativeDir)
    if ($nativeErr) { throw $nativeErr }
    $created = [RapidOcrNative]::Create() | ConvertFrom-Json
    $handle = [UInt64]$created.handle_id
    if (-not $handle) { throw 'native OCR returned no handle' }
    $loaded = [RapidOcrNative]::Load($handle, $modelDir) | ConvertFrom-Json
    if ($loaded.backend_effective -ne 'cpu' -or -not $loaded.ocr_detection_outcome) {
      throw ('native OCR unavailable: ' + [string]$loaded.degrade_reason)
    }
    $script:nativeHandle = $handle
    $script:nativeReady = $true
  } else {
    $script:nativeError = 'native OCR bundle not found'
  }
} catch {
  $script:nativeError = [string]$_.Exception.Message
  [Console]::Error.WriteLine('[TextSel] native OCR unavailable, using WinRT: ' + $script:nativeError)
}

if ($script:nativeReady) {
  Emit '{"ready":true,"lang":"en","engine":"rapid"}'
} else {
  Emit ('{"ready":true,"lang":"' + $engine.RecognizerLanguage.LanguageTag + '","engine":"winrt"}')
}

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

# ── Upscale a capture for OCR (HighQualityBicubic keeps thin glyph joins;
#    the word boxes are divided by the same factor afterwards). ──
function Resize-Bitmap {
  param([System.Drawing.Bitmap]$Src, [int]$Factor)
  if ($Factor -le 1) { return $Src }
  $dst = New-Object System.Drawing.Bitmap ([int]($Src.Width * $Factor)), ([int]($Src.Height * $Factor))
  $g = [System.Drawing.Graphics]::FromImage($dst)
  try {
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.DrawImage($Src, 0, 0, $dst.Width, $dst.Height)
  } finally {
    $g.Dispose()
  }
  return $dst
}

# ── Mean brightness of a capture (32x32 thumbnail, cheap). Decides whether
#    white-on-dark glyphs should be inverted before recognition. ──
function Get-MeanLuma {
  param([System.Drawing.Bitmap]$src)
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
  return $sum / [Math]::Max(1, $n)
}

# ── The same pixels as pure luminance — optionally INVERTED and with a
#    contrast boost around mid-grey. Windows OCR treats white-on-dark glyphs
#    worse than dark-on-white ones, and pushing washed-out UI text away from
#    the background helps small glyphs, digits and punctuation. The ColorMatrix
#    does luma + invert + contrast in one draw. ──
function To-Luminance {
  param([System.Drawing.Bitmap]$src, [bool]$invert = $false, [double]$contrast = 1.3)

  $dst = New-Object System.Drawing.Bitmap $src.Width, $src.Height
  $gg = [System.Drawing.Graphics]::FromImage($dst)
  $ia = $null
  try {
    # ColorMatrix rows are source channels, columns destinations (row-vector
    # multiply); row 4 is the additive offset in 0..1 units.
    $cm = New-Object System.Drawing.Imaging.ColorMatrix
    $k = [Math]::Max(1.0, [Math]::Min(2.5, $contrast))
    $s = if ($invert) { -$k } else { $k }
    $o = if ($invert) { 0.5 * (1.0 + $k) } else { 0.5 * (1.0 - $k) }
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

function Get-AlnumCount([string]$text) {
  return ([regex]::Matches([string]$text, '[\p{L}\p{N}]')).Count
}

# ── Multi-pass merge. Every pass reads the same region independently; tokens
#    whose boxes overlap (>= 50% of the smaller box) are the SAME visual token,
#    and a token that one pass split in two ("API" + "KEY") is bridged into one
#    component by another pass's single "API_KEY". ──
function Test-WordOverlap($a, $b) {
  $ix = [Math]::Min(($a.x + $a.w), ($b.x + $b.w)) - [Math]::Max($a.x, $b.x)
  $iy = [Math]::Min(($a.y + $a.h), ($b.y + $b.h)) - [Math]::Max($a.y, $b.y)
  if ($ix -le 0 -or $iy -le 0) { return $false }
  $area = $ix * $iy
  $minArea = [Math]::Min(($a.w * $a.h), ($b.w * $b.h))
  return ($minArea -gt 0 -and $area -ge 0.5 * $minArea)
}

# Symbols OCR tends to drop when it misreads a token; LLM/UI text often needs
# them (API_KEY, user@host, 100%, $19.99, brackets, operators). Periods, commas,
# quotes and apostrophes are excluded: they are punctuation that OCR also adds
# by mistake between letters, and a strong symbol must never be invented.
function Get-StrongSymbolCount([string]$text) {
  return ([regex]::Matches([string]$text, '[_@#$%&+=\\/|~^<>\[\]{}()*!?;:\-]')).Count
}

function Merge-PassWords {
  param($passSets)

  $components = New-Object System.Collections.ArrayList
  for ($p = 0; $p -lt $passSets.Count; $p++) {
    $list = @($passSets[$p])
    foreach ($w in $list) {
      if ($null -eq $w -or -not $w.text) { continue }
      $hits = @()
      for ($c = 0; $c -lt $components.Count; $c++) {
        foreach ($tok in $components[$c].tokens) {
          if (Test-WordOverlap $tok.word $w) { $hits += $c; break }
        }
      }
      $tokens = New-Object System.Collections.ArrayList
      if ($hits.Count -gt 0) {
        $unique = $hits | Sort-Object -Unique -Descending
        foreach ($idx in $unique) {
          foreach ($tok in $components[$idx].tokens) { [void]$tokens.Add($tok) }
        }
        foreach ($idx in $unique) { $components.RemoveAt($idx) }
      }
      [void]$tokens.Add([pscustomobject]@{ pass = $p; word = $w })
      [void]$components.Add([pscustomobject]@{ tokens = $tokens })
    }
  }

  $out = New-Object System.Collections.ArrayList
  foreach ($comp in $components) {
    $byPass = @{}
    foreach ($tok in $comp.tokens) {
      if (-not $byPass.ContainsKey($tok.pass)) { $byPass[$tok.pass] = New-Object System.Collections.ArrayList }
      [void]$byPass[$tok.pass].Add($tok.word)
    }
    $readings = @()
    foreach ($pk in $byPass.Keys) {
      $ws = @($byPass[$pk] | Sort-Object x)
      $text = ''
      foreach ($w in $ws) { $text += [string]$w.text }
      $minX = ($ws | ForEach-Object { $_.x } | Measure-Object -Minimum).Minimum
      $minY = ($ws | ForEach-Object { $_.y } | Measure-Object -Minimum).Minimum
      $maxX = ($ws | ForEach-Object { $_.x + $_.w } | Measure-Object -Maximum).Maximum
      $maxY = ($ws | ForEach-Object { $_.y + $_.h } | Measure-Object -Maximum).Maximum
      $readings += [pscustomobject]@{
        pass = [int]$pk
        text = $text
        alnum = (Get-AlnumCount $text)
        strong = (Get-StrongSymbolCount $text)
        len = $text.Length
        x = [int]$minX
        y = [int]$minY
        w = [int]($maxX - $minX)
        h = [int]($maxY - $minY)
      }
    }

    # Reading quality = real letters/digits + a bonus for meaningful symbols.
    # More real characters beat truncations and "Deep.Al"; the symbol bonus
    # keeps `API_KEY`, `user@host`, `100%`, `$19.99` over readings that dropped
    # them; equal quality keeps the earlier/plainer pass (`MiMo` over `MiM0`,
    # `100%` over `10096` — the unprocessed pixels are the best tie-breaker).
    $winner = $readings |
      Sort-Object @{Expression={ $_.alnum + 2 * $_.strong }; Descending=$true},
                  @{Expression={ $_.pass }; Descending=$false},
                  @{Expression={ $_.len }; Descending=$true} |
      Select-Object -First 1
    [void]$out.Add([pscustomobject]@{
      text = $winner.text
      x = $winner.x
      y = $winner.y
      w = $winner.w
      h = $winner.h
    })
  }
  return $out.ToArray()
}

# ── Native path: capture bitmap → 2× grayscale/contrast (quality) or 1×
#    (fast tracking) → RapidOCR NCNN → line boxes mapped back to physical
#    screen pixels. Word splitting and OCR text cleanup happen in JS
#    (src/main/textsel-ocr-post.js) so they can be unit tested. ──
function Invoke-NativeOcr {
  param([System.Drawing.Bitmap]$capture, [int]$offX, [int]$offY, [int]$passes)

  $factor = 2
  if ($passes -lt 2) { $factor = 1 }
  $scaled = $capture
  $luma = $null
  try {
    if ($factor -gt 1) { $scaled = Resize-Bitmap $capture $factor }
    # Grayscale + contrast around mid-grey (no inversion: tested best for the
    # NCNN PP-OCR models on light-on-dark UI text; keeps "~", "10" and model
    # names intact at 2×).
    $luma = To-Luminance $scaled $false 1.25
    $ms = New-Object System.IO.MemoryStream
    try {
      $luma.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
      $b64 = [Convert]::ToBase64String($ms.ToArray())
    } finally {
      $ms.Dispose()
    }

    $rawResp = [RapidOcrNative]::Infer($script:nativeHandle, $b64, 1600)
    $resp = $rawResp | ConvertFrom-Json
    if ($resp.error) { throw ([string]$resp.error) }
    if (-not $resp.output -or -not $resp.output.ok) {
      throw ('native OCR failed: ' + [string]$resp.output.error)
    }
    $raw = [string]$resp.output.raw_output
    $W = $luma.Width
    $H = $luma.Height
    $pad = 50
    $lines = New-Object System.Collections.ArrayList
    $box = $null
    foreach ($rawLine in ($raw -split "`n")) {
      $s = $rawLine.TrimEnd("`r")
      if (-not $s) { continue }
      if ($s.StartsWith('TextBox[')) {
        $pts = [regex]::Matches($s, '\[x: (-?\d+), y: (-?\d+)\]')
        if ($pts.Count -ge 4) {
          $minX = [int]::MaxValue; $minY = [int]::MaxValue
          $maxX = [int]::MinValue; $maxY = [int]::MinValue
          for ($i = 0; $i -lt 4; $i++) {
            $px = [int]$pts[$i].Groups[1].Value
            $py = [int]$pts[$i].Groups[2].Value
            if ($px -lt $minX) { $minX = $px }
            if ($px -gt $maxX) { $maxX = $px }
            if ($py -lt $minY) { $minY = $py }
            if ($py -gt $maxY) { $maxY = $py }
          }
          $box = @{ minX = $minX - $pad; minY = $minY - $pad; maxX = $maxX - $pad; maxY = $maxY - $pad }
        }
      } elseif ($s.StartsWith('textLine[') -and $null -ne $box) {
        $m = [regex]::Match($s, '^textLine\[\d+\]\((.*)\)$')
        if ($m.Success) {
          $text = $m.Groups[1].Value
          if ($text -and $text.Trim()) {
            $x0 = [Math]::Max(0.0, [double]$box.minX)
            $y0 = [Math]::Max(0.0, [double]$box.minY)
            $x1 = [Math]::Min([double]$W, [double]$box.maxX)
            $y1 = [Math]::Min([double]$H, [double]$box.maxY)
            if ($x1 -gt $x0 -and $y1 -gt $y0) {
              $sx = [int][Math]::Round($x0 / $factor + $offX)
              $sy = [int][Math]::Round($y0 / $factor + $offY)
              $sw = [int][Math]::Max(1, [Math]::Round(($x1 - $x0) / $factor))
              $sh = [int][Math]::Max(1, [Math]::Round(($y1 - $y0) / $factor))
              [void]$lines.Add([pscustomobject]@{
                text = $text.Trim()
                x = $sx
                y = $sy
                w = $sw
                h = $sh
              })
            }
          }
        }
        $box = $null
      }
    }
    return $lines.ToArray()
  } finally {
    if ($null -ne $luma) { $luma.Dispose() }
    if ($null -ne $scaled -and -not [object]::ReferenceEquals($scaled, $capture)) { $scaled.Dispose() }
  }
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

    $capture = New-Object System.Drawing.Bitmap $w, $h
    $scaledCache = @{}
    $g = [System.Drawing.Graphics]::FromImage($capture)
    try {
      $g.CopyFromScreen($x, $y, 0, 0, (New-Object System.Drawing.Size($w, $h)))
    } finally {
      $g.Dispose()
    }

    if ($script:nativeReady) {
      try {
        $nativePasses = 1
        if ($null -ne $req.passes) {
          $nativePasses = [int][Math]::Max(1, [Math]::Min(4, [double]$req.passes))
        }
        $nativeLines = @(Invoke-NativeOcr $capture $x $y $nativePasses)
        $capture.Dispose()
        $capture = $null
        $linesJson = ($nativeLines | ConvertTo-Json -Compress -Depth 5)
        if (-not $linesJson) { $linesJson = '[]' }
        if ($nativeLines.Count -eq 1 -and $linesJson.StartsWith('{')) { $linesJson = '[' + $linesJson + ']' }
        Emit ('{"id":' + $id + ',"ok":true,"lines":' + $linesJson + ',"engine":"rapid"}')
        continue
      } catch {
        $script:nativeError = [string]$_.Exception.Message
        [Console]::Error.WriteLine('[TextSel] native OCR failed, using WinRT: ' + $script:nativeError)
      }
    }

    # ── Small text needs big glyphs. UI panels (toolbars, lists, captions —
    #    selectable or not) render 10-14px type that Windows OCR reads poorly
    #    at 1:1, so small captures are scaled up before recognition and the
    #    word boxes are mapped back down afterwards. Use the engine's real
    #    maximum image dimension; keep a smaller factor available too because
    #    line segmentation and underscores sometimes read better at 2×/3× than
    #    at the largest factor. ──
    $maxDim = 4096
    try {
      $engineMax = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension
      if ($engineMax -gt 0) { $maxDim = [int]$engineMax }
    } catch {}
    $maxFactor = [int][Math]::Max(1, [Math]::Floor($maxDim / [double][Math]::Max($w, $h)))
    $hi = [int][Math]::Min(3, $maxFactor)
    $lo = [int][Math]::Min(2, $hi)
    $passes = 1
    if ($null -ne $req.passes) {
      $passes = [int][Math]::Max(1, [Math]::Min(4, [double]$req.passes))
    }

    # Up to four recognition passes merged:
    #   1. the upscaled pixels as drawn (best baseline for clean UI text)
    #   2. contrast-boosted luminance at the high factor, inverted on dark
    #      panels so light glyphs become dark-on-white (colour noise gone)
    #   3. the same luminance treatment at the lower factor — line
    #      segmentation, paths, emails, underscores and symbol-heavy UI text
    #      frequently read better at 2× than at 3×
    #   4. the opposite luminance treatment at the high factor (light-on-dark
    #      text inside a mostly light panel and mixed dark/light widgets)
    # Tracking starts with 1 pass (it only needs the OFFSET of already-known
    # words, not perfect text) and asks for 3 when a scroll tick misses.
    $dark = (Get-MeanLuma $capture) -lt 128
    $passList = @()
    $passList += @{ factor = $hi; mode = 'plain'; contrast = 1.0 }
    if ($passes -ge 2) { $passList += @{ factor = $hi; mode = 'auto'; contrast = 1.35 } }
    if ($passes -ge 3) {
      if ($lo -ne $hi) { $passList += @{ factor = $lo; mode = 'auto'; contrast = 1.35 } }
      else { $passList += @{ factor = $hi; mode = 'opposite'; contrast = 1.2 } }
    }
    if ($passes -ge 4) {
      if ($lo -ne $hi) { $passList += @{ factor = $hi; mode = 'opposite'; contrast = 1.2 } }
      else {
        $lower = [int][Math]::Max(1, $hi - 1)
        $passList += @{ factor = $lower; mode = 'plain'; contrast = 1.0 }
      }
    }

    $passSets = New-Object System.Collections.ArrayList
    foreach ($p in $passList) {
      $f = [int]$p.factor
      if (-not $scaledCache.ContainsKey($f)) { $scaledCache[$f] = Resize-Bitmap $capture $f }
      $srcBmp = $scaledCache[$f]
      $passBmp = $srcBmp
      $temporary = $null
      try {
        if ($p.mode -eq 'auto') {
          $temporary = To-Luminance $srcBmp $dark ([double]$p.contrast)
          $passBmp = $temporary
        } elseif ($p.mode -eq 'opposite') {
          $temporary = To-Luminance $srcBmp (-not $dark) ([double]$p.contrast)
          $passBmp = $temporary
        }
        $found = Recognize-Bmp $passBmp $f $x $y
        [void]$passSets.Add(@($found))
      } finally {
        if ($null -ne $temporary) { $temporary.Dispose() }
      }
    }
    $words = @(Merge-PassWords $passSets)

    foreach ($val in $scaledCache.Values) {
      if (-not [object]::ReferenceEquals($val, $capture)) { $val.Dispose() }
    }
    $scaledCache.Clear()
    $capture.Dispose()
    $capture = $null

    $wordsJson = ($words | ConvertTo-Json -Compress -Depth 5)
    if (-not $wordsJson) { $wordsJson = '[]' }
    # ConvertTo-Json serialises a single object without the array brackets.
    if ($words.Count -eq 1 -and $wordsJson.StartsWith('{')) { $wordsJson = '[' + $wordsJson + ']' }
    Emit ('{"id":' + $id + ',"ok":true,"words":' + $wordsJson + '}')
  } catch {
    if ($null -ne $scaledCache) {
      foreach ($val in $scaledCache.Values) {
        try { if ($null -ne $val -and -not [object]::ReferenceEquals($val, $capture)) { $val.Dispose() } } catch {}
      }
      $scaledCache = $null
    }
    if ($capture -is [System.Drawing.Bitmap]) { $capture.Dispose() }
    $capture = $null
    $msg = [string]($_.Exception.Message) -replace '["\\]', ''
    Emit ('{"id":' + $id + ',"ok":false,"error":"' + $msg + '"}')
  }
}
