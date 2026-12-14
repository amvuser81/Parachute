$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class PaWin {
  [DllImport("user32.dll", SetLastError = true)] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  public static void Move(int x, int y) { SetCursorPos(x, y); }
  public static void LeftDown() { mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero); }
  public static void LeftUp() { mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero); }
  public static void RightDown() { mouse_event(0x0008, 0, 0, 0, UIntPtr.Zero); }
  public static void RightUp() { mouse_event(0x0010, 0, 0, 0, UIntPtr.Zero); }
  public static void Wheel(int delta) { mouse_event(0x0800, 0, 0, delta, UIntPtr.Zero); }
  public static void WinKey(byte vk) {
    keybd_event(0x5B, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 2, UIntPtr.Zero);
    keybd_event(0x5B, 0, 2, UIntPtr.Zero);
  }
  public static string Cursor() { POINT p; GetCursorPos(out p); return p.X + "," + p.Y; }
}
"@

function Emit($obj) {
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 6))
  [Console]::Out.Flush()
}

function Glide([int]$tx, [int]$ty) {
  $parts = [PaWin]::Cursor().Split(',')
  $fx = [int]$parts[0]; $fy = [int]$parts[1]
  $dx = $tx - $fx; $dy = $ty - $fy
  $dist = [Math]::Sqrt($dx * $dx + $dy * $dy)
  $steps = [Math]::Max(6, [Math]::Min(26, [int]($dist / 28)))
  for ($i = 1; $i -le $steps; $i++) {
    $t = $i / $steps
    $e = 1 - [Math]::Pow(1 - $t, 3)
    [PaWin]::Move([int]($fx + $dx * $e), [int]($fy + $dy * $e)) | Out-Null
    Start-Sleep -Milliseconds 7
  }
  [PaWin]::Move($tx, $ty) | Out-Null
  Start-Sleep -Milliseconds 35
}

$apps = @{
  'notepad' = 'notepad.exe'; 'notes' = 'notepad.exe'; 'calculator' = 'calc.exe'; 'calc' = 'calc.exe';
  'paint' = 'mspaint.exe'; 'explorer' = 'explorer.exe'; 'file explorer' = 'explorer.exe'; 'files' = 'explorer.exe';
  'edge' = 'msedge.exe'; 'microsoft edge' = 'msedge.exe'; 'chrome' = 'chrome.exe'; 'browser' = 'msedge.exe';
  'firefox' = 'firefox.exe'; 'settings' = 'ms-settings:'; 'terminal' = 'wt.exe'; 'powershell' = 'powershell.exe';
  'cmd' = 'cmd.exe'; 'command prompt' = 'cmd.exe'; 'task manager' = 'taskmgr.exe'; 'snipping tool' = 'snippingtool.exe';
  'store' = 'ms-windows-store:'; 'camera' = 'microsoft.windows.camera:'; 'photos' = 'ms-photos:';
  'clock' = 'ms-clock:'; 'calendar' = 'outlookcal:'; 'mail' = 'outlookmail:'; 'spotify' = 'spotify:'; 'whatsapp' = 'whatsapp:'
}

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line.Trim().Length -eq 0) { continue }
  $id = 0
  try {
    $cmd = $line | ConvertFrom-Json
    $id = $cmd.id
    $op = [string]$cmd.op
    switch ($op) {
      'ping' { Emit @{ id = $id; ok = $true } }
      'cursor' {
        $c = [PaWin]::Cursor().Split(',')
        Emit @{ id = $id; ok = $true; x = [int]$c[0]; y = [int]$c[1] }
      }
      'move' { Glide ([int]$cmd.x) ([int]$cmd.y); Emit @{ id = $id; ok = $true } }
      'click' {
        if ($null -ne $cmd.x -and $null -ne $cmd.y) { Glide ([int]$cmd.x) ([int]$cmd.y) }
        $btn = 'left'; if ($null -ne $cmd.button) { $btn = [string]$cmd.button }
        if ($btn -eq 'right') { [PaWin]::RightDown(); Start-Sleep -Milliseconds 40; [PaWin]::RightUp() }
        else { [PaWin]::LeftDown(); Start-Sleep -Milliseconds 40; [PaWin]::LeftUp() }
        if ($cmd.double -eq $true) { Start-Sleep -Milliseconds 90; [PaWin]::LeftDown(); Start-Sleep -Milliseconds 40; [PaWin]::LeftUp() }
        Emit @{ id = $id; ok = $true }
      }
      'scroll' {
        $n = 3; if ($null -ne $cmd.amount) { $n = [Math]::Abs([int]$cmd.amount) }
        $delta = 120; if ($null -ne $cmd.delta) { $delta = [int]$cmd.delta }
        for ($i = 0; $i -lt $n; $i++) { [PaWin]::Wheel($delta); Start-Sleep -Milliseconds 45 }
        Emit @{ id = $id; ok = $true }
      }
      'type' {
        Set-Clipboard -Value ([string]$cmd.text)
        Start-Sleep -Milliseconds 80
        [System.Windows.Forms.SendKeys]::SendWait('^v')
        Emit @{ id = $id; ok = $true }
      }
      'keys' {
        [System.Windows.Forms.SendKeys]::SendWait([string]$cmd.keys)
        Emit @{ id = $id; ok = $true }
      }
      'showdesktop' { [PaWin]::WinKey(0x44); Emit @{ id = $id; ok = $true } }
      'launch' {
        $t = ([string]$cmd.target).Trim().ToLower()
        if ($apps.ContainsKey($t)) { $t = $apps[$t] }
        if ($t -match '^https?://' -or $t -match '^(ms-settings|ms-windows-store|ms-photos|ms-clock|outlookcal|outlookmail|spotify|whatsapp):') {
          Start-Process $t
        } elseif ($t -match '^[a-z0-9 ./_\\:-]+$') {
          $done = $false
          try { Start-Process $t -ErrorAction Stop; $done = $true } catch { $done = $false }
          if (-not $done) {
            try { Start-Process 'explorer.exe' ('shell:AppsFolder\' + $t) -ErrorAction Stop; $done = $true } catch { $done = $false }
          }
          if (-not $done) { throw "Could not open $t" }
        } else { throw 'Unsupported target' }
        Emit @{ id = $id; ok = $true; target = $t }
      }
      'screenshot' {
        $dir = Join-Path ([Environment]::GetFolderPath('MyPictures')) 'Parachute'
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        $file = Join-Path $dir ('parachute-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.png')
        $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
        $bmp = New-Object System.Drawing.Bitmap $vs.Width, $vs.Height
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.CopyFromScreen($vs.Left, $vs.Top, 0, 0, $bmp.Size)
        $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
        $g.Dispose(); $bmp.Dispose()
        Emit @{ id = $id; ok = $true; path = $file }
      }
      default { Emit @{ id = $id; ok = $false; error = "Unknown op: $op" } }
    }
  } catch {
    Emit @{ id = $id; ok = $false; error = $_.Exception.Message }
  }
}
