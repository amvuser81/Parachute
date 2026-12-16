$ErrorActionPreference = 'Stop'
# A read is a short burst of work. Higher priority keeps it fast while other
# apps are busy.
try { [System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = [System.Diagnostics.ProcessPriorityClass]::High } catch { }
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$script:uiaAvailable = $true
$script:browserWarmedPids = @{}
try {
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes
} catch {
  $script:uiaAvailable = $false
}
# Parachute passes its main process id; its own windows are never accessibility targets.
$script:ownPid = 0
try { $script:ownPid = [int]$env:PA_OWN_PID } catch { $script:ownPid = 0 }
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class PaScreen {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hWnd, int attr, out int val, int size);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public class WinInfo { public string title; public string app; public int x, y, w, h; public bool front; }
  public static List<WinInfo> Windows(int exL, int exT, int exW, int exH) {
    var list = new List<WinInfo>();
    int exR = exL + exW, exB = exT + exH;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || IsIconic(h)) return true;
      int cloaked = 0;
      try { if (DwmGetWindowAttribute(h, 14, out cloaked, 4) != 0) cloaked = 0; } catch { cloaked = 0; }
      if (cloaked != 0) return true;
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, sb.Capacity);
      string title = sb.ToString().Trim();
      if (title.Length == 0) return true;
      var cb = new StringBuilder(256);
      GetClassName(h, cb, cb.Capacity);
      string cls = cb.ToString();
      if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd") return true;
      RECT r;
      if (!GetWindowRect(h, out r)) return true;
      int w = r.Right - r.Left, ht = r.Bottom - r.Top;
      if (w < 120 || ht < 60) return true;
      if (exW > 0 && exH > 0 && w > 0 && ht > 0 && r.Left >= exL && r.Top >= exT && r.Right <= exR && r.Bottom <= exB) return true;
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      string app = "";
      try { app = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { }
      list.Add(new WinInfo { title = title, app = app, x = r.Left, y = r.Top, w = w, h = ht });
      return true;
    }, IntPtr.Zero);
    if (list.Count > 0) list[0].front = true;
    return list;
  }
  public class WinTarget { public IntPtr h; public string title; public string app; public int pid; }
  public static WinTarget TargetWindow(int exL, int exT, int exW, int exH, int excludePid) {
    WinTarget found = null;
    int exR = exL + exW, exB = exT + exH;
    bool hasEx = exW > 0 && exH > 0;
    EnumWindows((h, l) => {
      if (found != null) return false;
      if (!IsWindowVisible(h) || IsIconic(h)) return true;
      int cloaked = 0;
      try { if (DwmGetWindowAttribute(h, 14, out cloaked, 4) != 0) cloaked = 0; } catch { cloaked = 0; }
      if (cloaked != 0) return true;
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, sb.Capacity);
      string title = sb.ToString().Trim();
      if (title.Length == 0) return true;
      var cb = new StringBuilder(256);
      GetClassName(h, cb, cb.Capacity);
      string cls = cb.ToString();
      if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd" || cls == "IME" || cls == "MSCTFIME UI" || cls == "Xaml_WindowedPopupClass") return true;
      RECT r;
      if (!GetWindowRect(h, out r)) return true;
      int w = r.Right - r.Left, ht = r.Bottom - r.Top;
      if (w < 160 || ht < 80) return true;
      // Skip the Parachute popup itself (and any other window that matches the masked area).
      if (hasEx && r.Left >= exL - 4 && r.Top >= exT - 4 && r.Right <= exR + 4 && r.Bottom <= exB + 4) return true;
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      // Never target Parachute's own popup, overlay or teach window.
      if (excludePid > 0 && (int)pid == excludePid) return true;
      string app = "";
      try { app = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { }
      found = new WinTarget { h = h, title = title, app = app, pid = unchecked((int)pid) };
      return false;
    }, IntPtr.Zero);
    return found;
  }
}
"@
[PaScreen]::SetProcessDPIAware() | Out-Null

$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataWriter, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}

function Emit($obj) {
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject $obj -Compress -Depth 6))
  [Console]::Out.Flush()
}

function Invoke-OcrBytes([byte[]]$bytes) {
  $ras = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
  $writer = New-Object Windows.Storage.Streams.DataWriter($ras.GetOutputStreamAt(0))
  $writer.WriteBytes($bytes)
  $null = Await ($writer.StoreAsync()) ([uint32])
  $null = Await ($writer.FlushAsync()) ([bool])
  $writer.DetachStream() | Out-Null
  $ras.Seek(0)
  $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $soft = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $res = Await ($engine.RecognizeAsync($soft)) ([Windows.Media.Ocr.OcrResult])
  $soft.Dispose()
  $ras.Dispose()
  return $res
}

$engine = $null
try { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() } catch { $engine = $null }
if ($null -eq $engine) {
  try {
    $langs = @([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages)
    if ($langs.Count -gt 0) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($langs[0]) }
  } catch { $engine = $null }
}
if ($null -eq $engine) {
  Emit @{ type = 'error'; message = 'Windows OCR has no language pack. Add one in Settings > Time & language > Language.' }
  exit 1
}

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$maskBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 16, 20, 28))

function Read-Screen([int]$exL, [int]$exT, [int]$exW, [int]$exH, [bool]$withWords) {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $W = $bounds.Width; $H = $bounds.Height
  $mx = 0; $my = 0; $mr = 0; $mb = 0
  if ($exW -gt 0 -and $exH -gt 0) {
    $mx = [Math]::Max(0, $exL); $my = [Math]::Max(0, $exT)
    $mr = [Math]::Min($W, $exL + $exW); $mb = [Math]::Min($H, $exT + $exH)
  }
  $hasEx = ($mr -gt $mx -and $mb -gt $my)

  # Work out which rectangles of the screen are visible. When the Parachute
  # window is docked against one side, OCR the strip beside it plus any small
  # bands above or below it (for example the taskbar). Otherwise OCR the whole
  # screen with the Parachute window masked out.
  $regions = New-Object System.Collections.ArrayList
  if (-not $hasEx) {
    [void]$regions.Add(@{ x = 0; y = 0; w = $W; h = $H; mask = $false })
  } else {
    $tol = 60; $edge = 2; $min = 8
    $docked = $false
    $rx0 = 0; $ry0 = 0; $rw0 = $W; $rh0 = $H
    $extra = New-Object System.Collections.ArrayList
    if ($mr -ge ($W - $edge) -and $my -le $tol -and $mb -ge ($H - $tol) -and $mx -gt 0) {
      # Docked at the right edge: read the left strip, plus bands above/below.
      $docked = $true; $rw0 = $mx; $rh0 = $H
      if ($my -ge $min) { [void]$extra.Add(@{ x = $mx; y = 0; w = $W - $mx; h = $my; mask = $false }) }
      if (($H - $mb) -ge $min) { [void]$extra.Add(@{ x = $mx; y = $mb; w = $W - $mx; h = $H - $mb; mask = $false }) }
    } elseif ($mx -le $edge -and $my -le $tol -and $mb -ge ($H - $tol) -and $mr -lt $W) {
      # Docked at the left edge: read the right strip, plus bands above/below.
      $docked = $true; $rx0 = $mr; $rw0 = $W - $mr; $rh0 = $H
      if ($my -ge $min) { [void]$extra.Add(@{ x = 0; y = 0; w = $mr; h = $my; mask = $false }) }
      if (($H - $mb) -ge $min) { [void]$extra.Add(@{ x = 0; y = $mb; w = $mr; h = $H - $mb; mask = $false }) }
    } elseif ($my -le $edge -and $mx -le $tol -and $mr -ge ($W - $tol) -and $mb -lt $H) {
      # Docked at the top edge: read the bottom strip, plus side bands.
      $docked = $true; $ry0 = $mb; $rh0 = $H - $mb; $rw0 = $W
      if ($mx -ge $min) { [void]$extra.Add(@{ x = 0; y = 0; w = $mx; h = $mb; mask = $false }) }
      if (($W - $mr) -ge $min) { [void]$extra.Add(@{ x = $mr; y = 0; w = $W - $mr; h = $mb; mask = $false }) }
    } elseif ($mb -ge ($H - $edge) -and $mx -le $tol -and $mr -ge ($W - $tol) -and $my -gt 0) {
      # Docked at the bottom edge: read the top strip, plus side bands.
      $docked = $true; $rh0 = $my; $rw0 = $W
      if ($mx -ge $min) { [void]$extra.Add(@{ x = 0; y = $my; w = $mx; h = $H - $my; mask = $false }) }
      if (($W - $mr) -ge $min) { [void]$extra.Add(@{ x = $mr; y = $my; w = $W - $mr; h = $H - $my; mask = $false }) }
    }
    if ($docked) {
      [void]$regions.Add(@{ x = $rx0; y = $ry0; w = $rw0; h = $rh0; mask = $false })
      foreach ($e in $extra) { [void]$regions.Add($e) }
    } else {
      [void]$regions.Add(@{ x = 0; y = 0; w = $W; h = $H; mask = $true })
    }
  }

  $outLines = New-Object System.Collections.ArrayList
  $capMs = 0; $ocrMs = 0
  foreach ($reg in $regions) {
    $rx = [int]$reg.x; $ry = [int]$reg.y; $rw = [int]$reg.w; $rh = [int]$reg.h
    $t0 = $sw.ElapsedMilliseconds
    $rbmp = New-Object System.Drawing.Bitmap $rw, $rh
    $rg = [System.Drawing.Graphics]::FromImage($rbmp)
    $rg.CopyFromScreen($bounds.X + $rx, $bounds.Y + $ry, 0, 0, (New-Object System.Drawing.Size($rw, $rh)))
    if ($reg.mask -and $hasEx) {
      $lx = [Math]::Max(0, $mx - $rx); $ly = [Math]::Max(0, $my - $ry)
      $lr = [Math]::Min($rw, $mr - $rx); $lb = [Math]::Min($rh, $mb - $ry)
      if ($lr -gt $lx -and $lb -gt $ly) { $rg.FillRectangle($maskBrush, $lx, $ly, $lr - $lx, $lb - $ly) }
    }
    $rg.Dispose()
    $ms = New-Object System.IO.MemoryStream
    $rbmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Bmp)
    $rbmp.Dispose()
    $bytes = $ms.ToArray()
    $ms.Dispose()
    $capMs += [int]($sw.ElapsedMilliseconds - $t0)

    $o0 = $sw.ElapsedMilliseconds
    $res = Invoke-OcrBytes $bytes
    $ocrMs += [int]($sw.ElapsedMilliseconds - $o0)

    $offX = $rx; $offY = $ry
    foreach ($ln in $res.Lines) {
      $words = New-Object System.Collections.ArrayList
      $minX = 1.0e9; $minY = 1.0e9; $maxX = -1.0; $maxY = -1.0
      foreach ($word in $ln.Words) {
        $r = $word.BoundingRect
        $wx = [int][Math]::Round($r.X) + $offX; $wy = [int][Math]::Round($r.Y) + $offY
        $ww = [int][Math]::Round($r.Width); $wh = [int][Math]::Round($r.Height)
        if ($ww -lt 2 -or $wh -lt 4) { continue }
        if ($withWords) { [void]$words.Add(@{ text = [string]$word.Text; x = $wx; y = $wy; w = $ww; h = $wh }) }
        if ($wx -lt $minX) { $minX = $wx }
        if ($wy -lt $minY) { $minY = $wy }
        if (($wx + $ww) -gt $maxX) { $maxX = $wx + $ww }
        if (($wy + $wh) -gt $maxY) { $maxY = $wy + $wh }
      }
      if ($maxX -lt 0) { continue }
      $cx = ($minX + $maxX) / 2; $cy = ($minY + $maxY) / 2
      if ($hasEx -and $cx -ge $exL -and $cx -le ($exL + $exW) -and $cy -ge $exT -and $cy -le ($exT + $exH)) { continue }
      $entry = @{
        text = [string]$ln.Text
        x = [int]$minX; y = [int]$minY
        w = [int]($maxX - $minX); h = [int]($maxY - $minY)
      }
      if ($withWords) { $entry.words = $words }
      [void]$outLines.Add($entry)
    }
  }

  $wins = [PaScreen]::Windows($exL, $exT, $exW, $exH)
  $total = [int]$sw.ElapsedMilliseconds
  return @{
    ok = $true
    width = $W; height = $H
    ms = $total; captureMs = $capMs; ocrMs = $ocrMs
    lines = $outLines; windows = $wins
  }
}

$maxImageDim = 2600
try {
  $engineMax = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension
  if ($engineMax -gt 0) { $maxImageDim = [int]$engineMax }
} catch { }

# Secondary OCR check: capture the target area again, upscale it, flatten it to
# high-contrast grayscale, flip dark themes to dark-on-light, and run OCR a
# second time. The app compares both readings before it clicks or verifies text.
function Verify-Region([int]$vx, [int]$vy, [int]$vw, [int]$vh, [int]$exL, [int]$exT, [int]$exW, [int]$exH) {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  # Screen bounds need their own names: $w and $h below are the crop size, and
  # PowerShell variable names are case-insensitive.
  $scrW = [int]$bounds.Width; $scrH = [int]$bounds.Height
  $padX = 10; $padY = 8
  $x0 = [Math]::Max(0, $vx - $padX); $y0 = [Math]::Max(0, $vy - $padY)
  $x1 = [Math]::Min($scrW, $vx + $vw + $padX); $y1 = [Math]::Min($scrH, $vy + $vh + $padY)
  if (($x1 - $x0) -lt 4 -or ($y1 - $y0) -lt 4) {
    return @{ ok = $false; error = 'The OCR check region is empty.' }
  }
  # Keep the whole target in the crop. The screen bounds already limit its size,
  # and the scale below fits the result to the OCR engine's image limit.
  $w = $x1 - $x0; $h = $y1 - $y0

  $src = New-Object System.Drawing.Bitmap $w, $h
  $sg = [System.Drawing.Graphics]::FromImage($src)
  $sg.CopyFromScreen($bounds.X + $x0, $bounds.Y + $y0, 0, 0, (New-Object System.Drawing.Size($w, $h)))
  $sg.Dispose()

  # Check polarity before masking the popup so a dark mask cannot flip a light label.
  $stepX = [Math]::Max(1, [int]($w / 28)); $stepY = [Math]::Max(1, [int]($h / 16))
  $lumSum = 0.0; $lumN = 0
  for ($py = 0; $py -lt $h; $py += $stepY) {
    for ($px = 0; $px -lt $w; $px += $stepX) {
      $c = $src.GetPixel($px, $py)
      $lumSum += (0.299 * $c.R + 0.587 * $c.G + 0.114 * $c.B); $lumN++
    }
  }
  $avg = if ($lumN -gt 0) { $lumSum / $lumN } else { 0 }
  $invert = ($avg -lt 118)

  if ($exW -gt 0 -and $exH -gt 0) {
    $mx = [Math]::Max(0, $exL); $my = [Math]::Max(0, $exT)
    $mr = [Math]::Min($scrW, $exL + $exW); $mb = [Math]::Min($scrH, $exT + $exH)
    $cutL = [Math]::Max(0, $mx - $x0); $cutT = [Math]::Max(0, $my - $y0)
    $cutR = [Math]::Min($w, $mr - $x0); $cutB = [Math]::Min($h, $mb - $y0)
    if ($cutR -gt $cutL -and $cutB -gt $cutT) {
      $mg = [System.Drawing.Graphics]::FromImage($src)
      $mg.FillRectangle($maskBrush, $cutL, $cutT, $cutR - $cutL, $cutB - $cutT)
      $mg.Dispose()
    }
  }
  $capMs = [int]$sw.ElapsedMilliseconds

  $maxSide = [Math]::Max($w, $h)
  $scale = 3.0
  # Keep the scaled image plus its border inside the OCR engine's size limit.
  if (($maxSide + 20) * $scale -gt ($maxImageDim - 8)) { $scale = ($maxImageDim - 8) / ($maxSide + 20) }
  if ($scale -lt 1.0) { $scale = 1.0 }
  if (($maxSide + 20) * $scale -gt $maxImageDim) { $scale = [Math]::Max(0.1, $maxImageDim / ($maxSide + 20)) }
  $dw = [int][Math]::Round($w * $scale); $dh = [int][Math]::Round($h * $scale)
  $border = [int][Math]::Round(10 * $scale)
  $ow = $dw + 2 * $border; $oh = $dh + 2 * $border
  $dst = New-Object System.Drawing.Bitmap $ow, $oh
  $dg = [System.Drawing.Graphics]::FromImage($dst)
  $bgColor = if ($invert) { [System.Drawing.Color]::White } else { [System.Drawing.Color]::Black }
  $dg.Clear($bgColor)
  $dg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $dg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $dg.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $contrast = 1.7
  $sign = if ($invert) { -1.0 } else { 1.0 }
  $offset = if ($invert) { 0.5 + 0.5 * $contrast } else { 0.5 - 0.5 * $contrast }
  $cm = New-Object System.Drawing.Imaging.ColorMatrix
  # Flatten to real grayscale. GDI+ indexes the matrix as [input channel, output
  # channel], so each output row gets the same 0.299 / 0.587 / 0.114 weights.
  $kr = 0.299 * $sign * $contrast; $kg = 0.587 * $sign * $contrast; $kb = 0.114 * $sign * $contrast
  $cm.Matrix00 = $kr; $cm.Matrix10 = $kg; $cm.Matrix20 = $kb
  $cm.Matrix01 = $kr; $cm.Matrix11 = $kg; $cm.Matrix21 = $kb
  $cm.Matrix02 = $kr; $cm.Matrix12 = $kg; $cm.Matrix22 = $kb
  $cm.Matrix40 = $offset; $cm.Matrix41 = $offset; $cm.Matrix42 = $offset
  $cm.Matrix33 = 1.0; $cm.Matrix44 = 1.0
  $ia = New-Object System.Drawing.Imaging.ImageAttributes
  $ia.SetColorMatrix($cm)
  $destRect = [System.Drawing.Rectangle]::FromLTRB($border, $border, $border + $dw, $border + $dh)
  $dg.DrawImage($src, $destRect, 0, 0, $w, $h, [System.Drawing.GraphicsUnit]::Pixel, $ia)
  $dg.Dispose(); $src.Dispose(); $ia.Dispose()

  $ms = New-Object System.IO.MemoryStream
  $dst.Save($ms, [System.Drawing.Imaging.ImageFormat]::Bmp)
  $dst.Dispose()
  $bytes = $ms.ToArray()
  $ms.Dispose()
  $o0 = $sw.ElapsedMilliseconds
  $res = Invoke-OcrBytes $bytes
  $ocrMs = [int]($sw.ElapsedMilliseconds - $o0)

  $outLines = New-Object System.Collections.ArrayList
  $parts = New-Object System.Collections.ArrayList
  foreach ($ln in $res.Lines) {
    $words = New-Object System.Collections.ArrayList
    $minX = 1.0e9; $minY = 1.0e9; $maxX = -1.0; $maxY = -1.0
    foreach ($word in $ln.Words) {
      $r = $word.BoundingRect
      $wx = [int][Math]::Round((($r.X - $border) / $scale) + $x0)
      $wy = [int][Math]::Round((($r.Y - $border) / $scale) + $y0)
      $ww = [int][Math]::Max(1, [Math]::Round($r.Width / $scale))
      $wh = [int][Math]::Max(1, [Math]::Round($r.Height / $scale))
      $cx = $wx + $ww / 2; $cy = $wy + $wh / 2
      if ($cx -lt ($x0 - 3) -or $cx -gt ($x0 + $w + 3) -or $cy -lt ($y0 - 3) -or $cy -gt ($y0 + $h + 3)) { continue }
      $wt = ([string]$word.Text).Trim()
      if ($wt.Length -eq 0) { continue }
      [void]$words.Add(@{ text = $wt; x = $wx; y = $wy; w = $ww; h = $wh })
      if ($wx -lt $minX) { $minX = $wx }
      if ($wy -lt $minY) { $minY = $wy }
      if (($wx + $ww) -gt $maxX) { $maxX = $wx + $ww }
      if (($wy + $wh) -gt $maxY) { $maxY = $wy + $wh }
    }
    if ($maxX -lt 0) { continue }
    $lineText = ''
    foreach ($lw in $words) {
      if ($lineText.Length -gt 0) { $lineText += ' ' }
      $lineText += [string]$lw.text
    }
    $entry = @{
      text = $lineText
      x = [int]$minX; y = [int]$minY
      w = [int]($maxX - $minX); h = [int]($maxY - $minY)
      words = $words
    }
    [void]$outLines.Add($entry)
    [void]$parts.Add($lineText)
  }
  $checkText = ''
  if ($parts.Count -gt 0) { $checkText = ($parts.ToArray()) -join ' ' }
  $total = [int]$sw.ElapsedMilliseconds
  return @{
    ok = $true
    text = $checkText; lines = $outLines
    x = $x0; y = $y0; w = $w; h = $h
    ms = $total; captureMs = $capMs; ocrMs = $ocrMs; verifyMs = $total
    scale = [Math]::Round($scale, 2); inverted = $invert
    width = $ow; height = $oh
  }
}

# Read accessible controls (buttons, links, tabs, fields) of the topmost other window.
# OCR and this tree are combined by the app before clicking so duplicate or tiny labels
# are matched to the right control.
function Read-Uia([int]$exL, [int]$exT, [int]$exW, [int]$exH) {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  if (-not $script:uiaAvailable) {
    return @{ ok = $false; error = 'Windows UI Automation is not available.'; ms = [int]$sw.ElapsedMilliseconds }
  }
  $target = [PaScreen]::TargetWindow($exL, $exT, $exW, $exH, $script:ownPid)
  if ($null -eq $target) {
    return @{ ok = $true; elements = @(); window = $null; ms = [int]$sw.ElapsedMilliseconds }
  }
  try {
    $el = [System.Windows.Automation.AutomationElement]::FromHandle($target.h)
  } catch {
    return @{ ok = $false; error = $_.Exception.Message; ms = [int]$sw.ElapsedMilliseconds }
  }
  if ($null -eq $el) {
    return @{ ok = $false; error = 'Could not read accessibility controls.'; ms = [int]$sw.ElapsedMilliseconds }
  }
  $app = ([string]$target.app).ToLowerInvariant()
  $isBrowser = $app -match '^(chrome|msedge|brave|opera|vivaldi)$'
  $ct = [System.Windows.Automation.ControlType]
  $doc = $null
  $enabledNow = $false
  $attempt = 0
  # Chrome and Edge start with accessibility off and switch the web-content tree on
  # after the first UI Automation query arrives. On that first read the document node
  # can take a moment to appear, and it fills in shortly after. Wait for it, then give
  # the tree a short moment to settle before collecting controls.
  if ($isBrowser) {
    $targetPid = [int]$target.pid
    $warmed = $script:browserWarmedPids.ContainsKey($targetPid)
    $browserDeadline = [DateTime]::UtcNow.AddMilliseconds(5000)
    $docCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $ct::Document)
    while ($true) {
      try { $doc = $el.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $docCond) } catch { $doc = $null }
      if ($null -ne $doc) {
        if ($attempt -gt 0) { $enabledNow = $true }
        break
      }
      if ([DateTime]::UtcNow -ge $browserDeadline) { break }
      $attempt++
      Start-Sleep -Milliseconds 250
    }
    if ($enabledNow) { Start-Sleep -Milliseconds 450 }
    # The document node can appear before Chrome has filled the web-content tree.
    # On a cold browser (per browser process), wait for the first usable hyperlink,
    # then let the rest fill in. Without this, a click can miss the real link and
    # fall back to an OCR word from page text (for example a commit message that
    # also says "wiki").
    $linkCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $ct::Hyperlink)
    $remainingMs = if ($warmed) { 600 } else { [Math]::Max(0, ($browserDeadline - [DateTime]::UtcNow).TotalMilliseconds) }
    $linkDeadline = [DateTime]::UtcNow.AddMilliseconds($remainingMs)
    $linksSeen = $false
    while ($true) {
      $links = $null
      try { $links = $el.FindAll([System.Windows.Automation.TreeScope]::Descendants, $linkCond) } catch { $links = $null }
      if ($null -ne $links) {
        foreach ($ln in $links) {
          try {
            $curLn = $ln.Current
            if ($curLn.IsOffscreen) { continue }
            if (([string]$curLn.Name).Trim().Length -lt 1) { continue }
            $rr = $curLn.BoundingRectangle
            if (-not $rr.IsEmpty -and $rr.Width -ge 4 -and $rr.Height -ge 4) { $linksSeen = $true; break }
          } catch { }
        }
      }
      if ($linksSeen) { break }
      if ([DateTime]::UtcNow -ge $linkDeadline) { break }
      Start-Sleep -Milliseconds 250
    }
    if ($linksSeen -and -not $warmed) { Start-Sleep -Milliseconds 350 }
    # Mark this browser process warmed even when no link appeared, so a page with
    # no links (blank tab, settings) does not pay the full cold wait on every call.
    $script:browserWarmedPids[$targetPid] = $true
  }
  $typeList = @($ct::Button, $ct::Hyperlink, $ct::TabItem, $ct::MenuItem, $ct::TreeItem, $ct::CheckBox, $ct::RadioButton, $ct::ComboBox, $ct::Edit, $ct::SplitButton)
  $conds = New-Object System.Collections.ArrayList
  foreach ($t in $typeList) {
    [void]$conds.Add((New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $t)))
  }
  $or = New-Object System.Windows.Automation.OrCondition(($conds.ToArray()))
  $found = $null
  try { $found = $el.FindAll([System.Windows.Automation.TreeScope]::Descendants, $or) } catch { $found = $null }
  $elements = New-Object System.Collections.ArrayList
  $seen = @{}
  # Do not use $w or $h for screen size here: PowerShell names are case-insensitive,
  # and the control rect loop below assigns $w and $h for each element.
  $scrW = [int]$bounds.Width; $scrH = [int]$bounds.Height
  if ($null -ne $found) {
    foreach ($node in $found) {
      if ($elements.Count -ge 260) { break }
      try {
        $cur = $node.Current
        $name = ([string]$cur.Name).Trim()
        if ($name.Length -lt 1 -or $name.Length -gt 180) { continue }
        if ($cur.IsOffscreen) { continue }
        $r = $cur.BoundingRectangle
        if ($r.IsEmpty) { continue }
        $x = [int][Math]::Round($r.X); $y = [int][Math]::Round($r.Y)
        $w = [int][Math]::Round($r.Width); $h = [int][Math]::Round($r.Height)
        if ($w -lt 4 -or $h -lt 4) { continue }
        if (($x + $w) -le 0 -or ($y + $h) -le 0 -or $x -ge $scrW -or $y -ge $scrH) { continue }
        $cx = $x + $w / 2; $cy = $y + $h / 2
        if ($exW -gt 0 -and $exH -gt 0 -and $cx -ge $exL -and $cx -le ($exL + $exW) -and $cy -ge $exT -and $cy -le ($exT + $exH)) { continue }
        $role = ($cur.ControlType.ProgrammaticName -replace '^ControlType\.', '').ToLowerInvariant()
        if ($role -eq 'hyperlink') { $role = 'link' }
        elseif ($role -eq 'tabitem') { $role = 'tab' }
        elseif ($role -eq 'menuitem') { $role = 'menu' }
        elseif ($role -eq 'treeitem') { $role = 'tree' }
        elseif ($role -eq 'radiobutton') { $role = 'radio' }
        elseif ($role -eq 'combobox') { $role = 'combo' }
        $key = "$role|$name|$x|$y|$w|$h"
        if ($seen.ContainsKey($key)) { continue }
        $seen[$key] = $true
        $entry = @{ name = $name; role = $role; x = $x; y = $y; w = $w; h = $h; enabled = [bool]$cur.IsEnabled; offscreen = [bool]$cur.IsOffscreen }
        $aid = ([string]$cur.AutomationId).Trim()
        if ($aid.Length -gt 0 -and $aid.Length -le 80) { $entry.automationId = $aid }
        [void]$elements.Add($entry)
      } catch { }
    }
  }
  return @{ ok = $true; elements = $elements; window = @{ title = $target.title; app = $target.app }; ms = [int]$sw.ElapsedMilliseconds }
}

# Warm up once so the first real request is fast.
$warm = [System.Diagnostics.Stopwatch]::StartNew()
try { $null = Read-Screen 0 0 0 0 $false } catch { }
Emit @{ type = 'ready'; ms = [int]$warm.ElapsedMilliseconds; width = $bounds.Width; height = $bounds.Height; engine = [string]$engine.RecognizerLanguage.LanguageTag }

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line.Trim().Length -eq 0) { continue }
  $id = 0
  try {
    $cmd = $line | ConvertFrom-Json
    $id = $cmd.id
    $op = [string]$cmd.op
    if ($op -eq 'read') {
      $exL = 0; $exT = 0; $exW = 0; $exH = 0
      if ($null -ne $cmd.exclude) {
        $exL = [int]$cmd.exclude.x; $exT = [int]$cmd.exclude.y
        $exW = [int]$cmd.exclude.w; $exH = [int]$cmd.exclude.h
      }
      $withWords = $true
      if ($null -ne $cmd.words) { $withWords = [bool]$cmd.words }
      $r = Read-Screen $exL $exT $exW $exH $withWords
      $r.id = $id
      Emit $r
    } elseif ($op -eq 'verify') {
      if ($null -eq $cmd.rect) { throw 'verify needs a rect' }
      $exL = 0; $exT = 0; $exW = 0; $exH = 0
      if ($null -ne $cmd.exclude) {
        $exL = [int]$cmd.exclude.x; $exT = [int]$cmd.exclude.y
        $exW = [int]$cmd.exclude.w; $exH = [int]$cmd.exclude.h
      }
      $r = Verify-Region ([int]$cmd.rect.x) ([int]$cmd.rect.y) ([int]$cmd.rect.w) ([int]$cmd.rect.h) $exL $exT $exW $exH
      $r.id = $id
      Emit $r
    } elseif ($op -eq 'uia') {
      $exL = 0; $exT = 0; $exW = 0; $exH = 0
      if ($null -ne $cmd.exclude) {
        $exL = [int]$cmd.exclude.x; $exT = [int]$cmd.exclude.y
        $exW = [int]$cmd.exclude.w; $exH = [int]$cmd.exclude.h
      }
      $r = Read-Uia $exL $exT $exW $exH
      $r.id = $id
      Emit $r
    } elseif ($op -eq 'ping') {
      Emit @{ id = $id; ok = $true }
    } else {
      Emit @{ id = $id; ok = $false; error = "Unknown op: $op" }
    }
  } catch {
    Emit @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
}
