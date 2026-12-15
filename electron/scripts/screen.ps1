$ErrorActionPreference = 'Stop'
# A read is a short burst of work. Higher priority keeps it fast while other
# apps are busy.
try { [System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = [System.Diagnostics.ProcessPriorityClass]::High } catch { }
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Runtime.WindowsRuntime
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

    $ras = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    $writer = New-Object Windows.Storage.Streams.DataWriter($ras.GetOutputStreamAt(0))
    $writer.WriteBytes($bytes)
    $null = Await ($writer.StoreAsync()) ([uint32])
    $null = Await ($writer.FlushAsync()) ([bool])
    $writer.DetachStream() | Out-Null
    $ras.Seek(0)
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $soft = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $o0 = $sw.ElapsedMilliseconds
    $res = Await ($engine.RecognizeAsync($soft)) ([Windows.Media.Ocr.OcrResult])
    $ocrMs += [int]($sw.ElapsedMilliseconds - $o0)
    $soft.Dispose(); $ras.Dispose()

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
    } elseif ($op -eq 'ping') {
      Emit @{ id = $id; ok = $true }
    } else {
      Emit @{ id = $id; ok = $false; error = "Unknown op: $op" }
    }
  } catch {
    Emit @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
}
