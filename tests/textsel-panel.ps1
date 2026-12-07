# Text selection mode — "blocked panel" fixture for textseltest.js.
#
# A small dark panel in the style of an app's model picker: the text is baked
# into ONE IMAGE and the window is a plain WinForms picture box — there is no
# selectable text anywhere, no copy, no menu. Exactly the kind of UI the
# selection mode has to force: the OCR path must read it off the screen.
#
# The form is borderless, topmost and click-safe: every synthesized mouse
# event first verifies with WindowFromPoint that the panel is really under the
# pointer — if not, the event is refused instead of clicking at whatever the
# user has there.
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File tests/textsel-panel.ps1 -CmdFile <path>
#
# Prints ONE JSON line on stdout when the panel is up:
#   {"ready":true,"x":120,"y":140,"w":360,"h":330,
#    "targets":{"claude":{"x":..,"y":..},"mimo":{..},"kimi":{..},"gemini":{..}}}
# (targets are ABSOLUTE physical screen pixels — the centre of each word)
#
# Then polls <CmdFile> for commands, one per line:
#   click <x> <y> <count>    mouse click(s) at absolute physical pixels
#   drag <x1> <y1> <x2> <y2> press, move in steps, release
#   quit                     close the panel
# Each command answers with {"done":"<cmd>"} or {"error":"..."}.
# The panel self-destructs after 180 seconds as a safety net.

param([string]$CmdFile = "$env:TEMP\textsel-panel-cmds.txt")

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'

# ── Physical pixels: the panel's coordinates must match GetCursorPos, which
#    src/main/textsel.js reads from a DPI-aware process. ──
try {
  Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);' -Name 'Dpi' -Namespace 'TextSelPanel' -UsingNamespace System.Runtime.InteropServices | Out-Null
  [TextSelPanel.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
} catch {}
try {
  Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();' -Name 'Dpi2' -Namespace 'TextSelPanel' -UsingNamespace System.Runtime.InteropServices | Out-Null
  [TextSelPanel.Dpi2]::SetProcessDPIAware() | Out-Null
} catch {}

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, System.UIntPtr dwExtraInfo);
[DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint gaFlags);
[DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int index);
[DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int ht, uint flags);
[System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
public struct POINT { public int x; public int y; }
'@ -Name 'Panel' -Namespace 'TextSelPanel'

function Emit([string]$line) {
  [Console]::Out.WriteLine($line)
  [Console]::Out.Flush()
}

# ── The panel image: a model-picker look-alike, text in the bitmap ──
$W = 360
$H = 330
$bmp = New-Object System.Drawing.Bitmap $W, $H
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.ColorTranslator]::FromHtml('#14332b'))
$fontHead = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Bold)
$fontRow = New-Object System.Drawing.Font('Segoe UI', 9)
$fontSub = New-Object System.Drawing.Font('Segoe UI', 7)
$brushMain = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#f3f1e7'))
$brushSub = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#9db8ad'))
$brushAccent = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#f2b544'))

$rows = @(
  @{ key = 'claude'; text = 'Claude Haiku 5.5';  sub = 'DeepAI request';  y = 60 },
  @{ key = 'mimo';   text = 'MiMo 2.6 Pro';      sub = 'DeepAI request';  y = 112 },
  @{ key = 'kimi';   text = 'Kimi K3.1 Pro';     sub = '~10 Theos/request'; y = 164 },
  @{ key = 'gemini'; text = 'Gemini 4 Carbon';   sub = '~15 Theos/request'; y = 216 },
  @{ key = 'opus';   text = 'Claude Opus 5.5';   sub = '~15 Theos/request'; y = 268 }
)

# Drawing lives in a function: the `shift` command redraws the page scrolled,
# which is how the highlight-follows-scrolling test moves text under a LIVE
# highlight without touching the mouse.
$script:shiftY = 0
$targets = @{}
function Redraw([int]$dy) {
  $script:shiftY += $dy
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.ColorTranslator]::FromHtml('#14332b'))
  $g.DrawString('Select model', $fontHead, $brushAccent, 18, 16 + $script:shiftY)
  $measure = ($targets.Count -eq 0)   # measure the aim points once, at the unshifted position
  foreach ($row in $rows) {
    $g.DrawString($row.text, $fontRow, $brushMain, 24, $row.y + $script:shiftY)
    $g.DrawString($row.sub, $fontSub, $brushSub, 24, $row.y + 19 + $script:shiftY)
    if ($measure) {
      # Aim the double-click at the FIRST WORD of the row - the centre of the
      # whole string would land between words and OCR would pick the wrong one.
      $first = ($row.text -split ' ')[0]
      $size = $g.MeasureString($first, $fontRow)
      $targets[$row.key] = @{
        x = [int](24 + $size.Width / 2)
        y = [int]($row.y + $size.Height / 2)
      }
    }
  }
  $g.Dispose()
  if ($script:pic) { $script:pic.Invalidate() }
}
Redraw 0

# ── Borderless topmost panel at a physical position no pinned (topmost)
#    window sits on: a TopMost form only wins the Z-order over regular
#    windows, so an always-on-top browser would silently swallow the input.
function Test-Free([int]$x, [int]$y) {
  $p = New-Object TextSelPanel.Panel+POINT
  $p.x = $x
  $p.y = $y
  $h = [TextSelPanel.Panel]::WindowFromPoint($p)
  if ($h -eq [IntPtr]::Zero) { return $true }
  $root = [TextSelPanel.Panel]::GetAncestor($h, 2)
  foreach ($w in @($h, $root)) {
    # WS_EX_TOPMOST = 0x8 (NOT 0x80000 which is WS_EX_LAYERED); a topmost
    # popup owned by a regular window blocks us just the same
    $ex = [TextSelPanel.Panel]::GetWindowLong($w, -20)   # GWL_EXSTYLE
    if (($ex -band 0x00000008) -ne 0) { return $false }
  }
  return $true
}
function Pick-Origin([int]$w, [int]$h) {
  $vx = [TextSelPanel.Panel]::GetSystemMetrics(76)
  $vy = [TextSelPanel.Panel]::GetSystemMetrics(77)
  $vw = [TextSelPanel.Panel]::GetSystemMetrics(78)
  $vh = [TextSelPanel.Panel]::GetSystemMetrics(79)
  for ($y = $vy + 40; $y + $h -lt $vy + $vh - 20; $y += 140) {
    for ($x = $vx + 40; $x + $w -lt $vx + $vw - 20; $x += 140) {
      $pts = @(@(($x+4), ($y+4)), @(($x+$w-4), ($y+4)), @(($x+4), ($y+$h-4)), @(($x+$w-4), ($y+$h-4)), @(([int]($x+$w/2)), ([int]($y+$h/2))))
      $ok = $true
      foreach ($pt in $pts) { if (-not (Test-Free $pt[0] $pt[1])) { $ok = $false; break } }
      if ($ok) { return @{ x = $x; y = $y } }
    }
  }
  return @{ x = 120; y = 140 }
}
$origin = Pick-Origin $W $H
$form = New-Object System.Windows.Forms.Form
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
$form.Location = New-Object System.Drawing.Point($origin.x, $origin.y)
$form.ClientSize = New-Object System.Drawing.Size($W, $H)
$form.AutoScaleMode = [System.Windows.Forms.AutoScaleMode]::None
# NOTE: $form.TopMost = $true is deliberately NOT set - under PowerShell it
# poisons the WS_EX_TOPMOST state (verified: SetWindowPos alone gives
# exstyle 0x50108 with the 0x8 topmost bit; with the property set the bit
# never appears). Topmost is asserted via SetWindowPos after Show() below.
$form.ShowInTaskbar = $false
$form.Text = 'TextSel panel fixture'

$pic = New-Object System.Windows.Forms.PictureBox
$pic.Dock = [System.Windows.Forms.DockStyle]::Fill
$pic.Image = $bmp
$pic.SizeMode = [System.Windows.Forms.PictureBoxSizeMode]::Normal
$pic.Cursor = [System.Windows.Forms.Cursors]::Default
$form.Controls.Add($pic)

# ── Safe mouse synthesis ──
function Test-Point([int]$x, [int]$y) {
  $p = New-Object TextSelPanel.Panel+POINT
  $p.x = $x
  $p.y = $y
  $h = [TextSelPanel.Panel]::WindowFromPoint($p)
  if ($h -eq [IntPtr]::Zero) { return $false }
  $root = [TextSelPanel.Panel]::GetAncestor($h, 2)   # GA_ROOT
  return ($h -eq $form.Handle -or $root -eq $form.Handle)
}

function Over-Panel([int]$x, [int]$y) {
  if (Test-Point $x $y) { return $true }
  # topmost windows shuffle within the topmost band when one is activated
  # (a browser or another app can slide over the fixture); re-assert and retry
  [TextSelPanel.Panel]::SetWindowPos($form.Handle, [IntPtr](-1), 0, 0, 0, 0, 0x0013) | Out-Null  # HWND_TOPMOST, NOSIZE|NOMOVE|NOACTIVATE
  Start-Sleep -Milliseconds 150
  return (Test-Point $x $y)
}

function Covering([int]$x, [int]$y) {
  $p = New-Object TextSelPanel.Panel+POINT
  $p.x = $x
  $p.y = $y
  $h = [TextSelPanel.Panel]::WindowFromPoint($p)
  if ($h -eq [IntPtr]::Zero) { return "nothing" }
  $sb = New-Object System.Text.StringBuilder 256
  [TextSelPanel.Panel]::GetWindowText($h, $sb, 256) | Out-Null
  return "'$sb' (hwnd $h, root $([TextSelPanel.Panel]::GetAncestor($h, 2)))"
}

function Click([int]$x, [int]$y, [int]$count) {
  for ($i = 0; $i -lt $count; $i++) {
    if (-not (Over-Panel $x $y)) { throw "panel is not under ($x, $y) - $(Covering $x $y) covers it - refusing to click" }
    if ($i -gt 0) { Start-Sleep -Milliseconds 60 }
    [TextSelPanel.Panel]::SetCursorPos($x, $y) | Out-Null
    Start-Sleep -Milliseconds 80
    [TextSelPanel.Panel]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)   # LEFTDOWN
    Start-Sleep -Milliseconds 70
    [TextSelPanel.Panel]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)   # LEFTUP
    Start-Sleep -Milliseconds 60
  }
}

function Drag([int]$x1, [int]$y1, [int]$x2, [int]$y2) {
  foreach ($p in @(@($x1, $y1), @($x2, $y2))) {
    if (-not (Over-Panel $p[0] $p[1])) { throw "panel is not under ($($p[0]), $($p[1])) - $(Covering $p[0] $p[1]) covers it - refusing to drag" }
  }
  [TextSelPanel.Panel]::SetCursorPos($x1, $y1) | Out-Null
  Start-Sleep -Milliseconds 80
  [TextSelPanel.Panel]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 80
  $steps = 8
  for ($i = 1; $i -le $steps; $i++) {
    $x = [int]($x1 + ($x2 - $x1) * $i / $steps)
    $y = [int]($y1 + ($y2 - $y1) * $i / $steps)
    [TextSelPanel.Panel]::SetCursorPos($x, $y) | Out-Null
    Start-Sleep -Milliseconds 45
  }
  [TextSelPanel.Panel]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
}

# ── Ready: absolute physical target coordinates ──
if (Test-Path $CmdFile) { Remove-Item $CmdFile -Force }
$form.Show()
# Assert the WS_EX_TOPMOST band explicitly (HWND_TOPMOST = -1, flags
# NOSIZE|NOMOVE|NOACTIVATE = 0x13): a topmost form is above maximized
# browsers and every other regular window at the click target
[TextSelPanel.Panel]::SetWindowPos($form.Handle, [IntPtr](-1), 0, 0, 0, 0, 0x0013) | Out-Null
$form.Refresh()
$absTargets = @{}
foreach ($key in $targets.Keys) {
  $absTargets[$key] = @{
    x = $origin.x + $targets[$key].x
    y = $origin.y + $targets[$key].y
  }
}
Emit ('{"ready":true,"hwnd":' + [long]$form.Handle + ',"x":' + $origin.x + ',"y":' + $origin.y + ',"w":' + $W + ',"h":' + $H + ',"targets":' + ($absTargets | ConvertTo-Json -Compress -Depth 5) + '}')

# ── Command loop: file-driven so the WinForms message pump keeps running ──
$deadline = [DateTime]::UtcNow.AddSeconds(180)
# NB: $script: scope on purpose - a tick handler runs in its own scope, so a
# plain $offset would be re-initialised every tick and every command would be
# re-executed over and over (verified: that silently re-clicks old targets).
$script:offset = 0L
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 100
$timer.Add_Tick({
  try {
    if ([DateTime]::UtcNow -gt $deadline) { Emit '{"error":"panel timed out"}'; $form.Close(); return }
    if (-not (Test-Path $CmdFile)) { return }
    $fs = [System.IO.File]::Open($CmdFile, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    try {
      if ($fs.Length -le $script:offset) { return }
      $fs.Seek($script:offset, [System.IO.SeekOrigin]::Begin) | Out-Null
      $reader = New-Object System.IO.StreamReader($fs)
      $chunk = $reader.ReadToEnd()
      $script:offset = $fs.Position
    } finally { $fs.Dispose() }

    foreach ($line in ($chunk -split "`n")) {
      $cmd = $line.Trim()
      if (-not $cmd) { continue }
      try {
        if ($cmd -eq 'quit') {
          Emit '{"done":"quit"}'
          $form.Close()
          return
        }
        $parts = $cmd -split '\s+'
        if ($parts[0] -eq 'click' -and $parts.Count -ge 3) {
          $count = if ($parts.Count -ge 4) { [int]$parts[3] } else { 1 }
          Click ([int]$parts[1]) ([int]$parts[2]) $count
          Emit ('{"done":"' + $cmd + '"}')
        } elseif ($parts[0] -eq 'drag' -and $parts.Count -ge 5) {
          Drag ([int]$parts[1]) ([int]$parts[2]) ([int]$parts[3]) ([int]$parts[4])
          Emit ('{"done":"' + $cmd + '"}')
        } elseif ($parts[0] -eq 'shift' -and $parts.Count -ge 2) {
          # "Scroll": redraw the content moved by dy px (the targets move with
          # it). The highlight-tracking test follows the text across this.
          Redraw ([int]$parts[1])
          $moved = @{}
          foreach ($key in $targets.Keys) {
            $moved[$key] = @{
              x = $origin.x + $targets[$key].x
              y = $origin.y + $targets[$key].y + $script:shiftY
            }
          }
          Emit ('{"done":"' + $cmd + '","targets":' + ($moved | ConvertTo-Json -Compress -Depth 5) + '}')
        } else {
          Emit ('{"error":"unknown command: ' + $cmd + '"}')
        }
      } catch {
        Emit ('{"error":"' + ([string]$_.Exception.Message -replace '["\\]', '') + '"}')
      }
    }
  } catch {
    Emit ('{"error":"' + ([string]$_.Exception.Message -replace '["\\]', '') + '"}')
  }
})
$timer.Start()

[System.Windows.Forms.Application]::Run($form)
$timer.Stop()
$bmp.Dispose()
