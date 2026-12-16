param(
  [ValidateSet('focus', 'guard', 'click', 'info')]
  [string]$Mode = 'info',
  [int]$ExpectedPid = 0,
  [string]$Op = 'click',
  [int]$X = -99999,
  [int]$Y = -99999,
  [ValidateSet('left', 'right')]
  [string]$Button = 'left',
  [switch]$Double
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Collections.Generic;
using System.Text;
using System.Runtime.InteropServices;
public class PaTestWinInfo {
  public IntPtr hwnd;
  public int pid;
  public string title;
  public int x, y, w, h;
}
public static class PaTestWin {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public static List<PaTestWinInfo> Windows() {
    var list = new List<PaTestWinInfo>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || IsIconic(h)) return true;
      RECT r;
      if (!GetWindowRect(h, out r)) return true;
      int w = r.Right - r.Left, ht = r.Bottom - r.Top;
      if (w < 200 || ht < 150) return true;
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, sb.Capacity);
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      list.Add(new PaTestWinInfo { hwnd = h, pid = (int)pid, title = sb.ToString(), x = r.Left, y = r.Top, w = w, h = ht });
      return true;
    }, IntPtr.Zero);
    return list;
  }
  public static bool FocusWindow(IntPtr h) {
    ShowWindow(h, 3);
    keybd_event(0x12, 0, 0, UIntPtr.Zero);
    keybd_event(0x12, 0, 2, UIntPtr.Zero);
    IntPtr fg = GetForegroundWindow();
    uint fgPid;
    uint fgThread = GetWindowThreadProcessId(fg, out fgPid);
    uint curThread = GetCurrentThreadId();
    AttachThreadInput(curThread, fgThread, true);
    BringWindowToTop(h);
    ShowWindow(h, 3);
    SetForegroundWindow(h);
    AttachThreadInput(curThread, fgThread, false);
    System.Threading.Thread.Sleep(120);
    return GetForegroundWindow() == h;
  }
}
"@
[PaTestWin]::SetProcessDPIAware() | Out-Null
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds

function Emit($obj) {
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject $obj -Compress -Depth 5))
  [Console]::Out.Flush()
}

if ($ExpectedPid -le 0) {
  Emit @{ ok = $false; reason = 'ExpectedPid is required'; mode = $Mode }
  exit 0
}

# Find all processes in the test Chrome process tree. Other Chrome windows (the user's
# own browser) never belong to this tree, so they can never pass the guard.
$tree = New-Object 'System.Collections.Generic.HashSet[int]'
[void]$tree.Add($ExpectedPid)
try {
  $procs = @(Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name)
  $changed = $true
  while ($changed) {
    $changed = $false
    foreach ($p in $procs) {
      if ($tree.Contains([int]$p.ParentProcessId) -and -not $tree.Contains([int]$p.ProcessId)) {
        [void]$tree.Add([int]$p.ProcessId)
        $changed = $true
      }
    }
  }
} catch { }

function Get-TestWindows {
  $found = @()
  foreach ($w in ([PaTestWin]::Windows())) {
    if ($tree.Contains([int]$w.pid)) { $found += $w }
  }
  return $found
}

function Get-TestMainWindow {
  $wins = @(Get-TestWindows)
  if ($wins.Count -eq 0) { return $null }
  $best = $wins[0]
  foreach ($w in $wins) {
    if (([int]$w.w * [int]$w.h) -gt ([int]$best.w * [int]$best.h)) { $best = $w }
  }
  return $best
}

function Get-ForegroundInfo {
  $fg = [PaTestWin]::GetForegroundWindow()
  [uint32]$fgPid = 0
  [void][PaTestWin]::GetWindowThreadProcessId($fg, [ref]$fgPid)
  $title = ''
  $rect = $null
  $wins = @(Get-TestWindows)
  foreach ($w in $wins) {
    if ($w.hwnd -eq $fg) {
      $title = $w.title
      $rect = @{ x = [int]$w.x; y = [int]$w.y; w = [int]$w.w; h = [int]$w.h }
      break
    }
  }
  return @{ hwnd = [long]$fg; pid = [int]$fgPid; inTree = $tree.Contains([int]$fgPid); title = $title; rect = $rect }
}

if ($Mode -eq 'info') {
  $wins = @(Get-TestWindows)
  $main = Get-TestMainWindow
  $fg = Get-ForegroundInfo
  $list = @()
  foreach ($w in $wins) { $list += @{ pid = [int]$w.pid; title = $w.title; x = [int]$w.x; y = [int]$w.y; w = [int]$w.w; h = [int]$w.h } }
  Emit @{ ok = $true; mode = 'info'; expectedPid = $ExpectedPid; treeCount = $tree.Count; windows = $list; foreground = $fg; screen = @{ w = [int]$screen.Width; h = [int]$screen.Height } }
  exit 0
}

if ($Mode -eq 'focus') {
  $main = Get-TestMainWindow
  if ($null -eq $main) {
    Emit @{ ok = $false; mode = 'focus'; reason = 'No visible window belongs to the test Chrome process tree'; expectedPid = $ExpectedPid; treeCount = $tree.Count }
    exit 0
  }
  $focused = $false
  for ($try = 0; $try -lt 4 -and -not $focused; $try++) {
    $focused = [PaTestWin]::FocusWindow([IntPtr]$main.hwnd)
    if (-not $focused) { Start-Sleep -Milliseconds 180 }
  }
  $fg = Get-ForegroundInfo
  $ok = $focused -and $fg.inTree
  Emit @{ ok = $ok; mode = 'focus'; reason = $(if ($ok) { 'focused' } else { 'Could not bring the test Chrome window to the front' }); foreground = $fg; target = @{ pid = [int]$main.pid; title = $main.title; x = [int]$main.x; y = [int]$main.y; w = [int]$main.w; h = [int]$main.h }; screen = @{ w = [int]$screen.Width; h = [int]$screen.Height } }
  exit 0
}

# Guard: only let a click or key action through when the test Chrome window is in front,
# fills most of the primary screen, and contains the requested point.
$fg = Get-ForegroundInfo
if (-not $fg.inTree -or $null -eq $fg.rect) {
  Emit @{ ok = $false; mode = 'guard'; reason = 'Foreground window is not the test Chrome window'; foregroundPid = $fg.pid; foregroundTitle = $fg.title; expectedPid = $ExpectedPid }
  exit 0
}
$r = $fg.rect
$sw = [int]$screen.Width; $sh = [int]$screen.Height
$covers = ([int]$r.w -ge [Math]::Floor($sw * 0.8)) -and ([int]$r.h -ge [Math]::Floor($sh * 0.75))
if (-not $covers) {
  Emit @{ ok = $false; mode = 'guard'; reason = 'Foreground Chrome window does not cover enough of the screen'; rect = $r; screen = @{ w = $sw; h = $sh } }
  exit 0
}
$pointOps = @('click', 'move')
if ($pointOps -contains $Op.ToLower()) {
  if ($X -le -90000 -or $Y -le -90000) {
    Emit @{ ok = $false; mode = 'guard'; reason = 'Click has no verified screen point'; op = $Op }
    exit 0
  }
  $inside = ($X -ge ([int]$r.x + 3)) -and ($X -le ([int]$r.x + [int]$r.w - 3)) -and ($Y -ge ([int]$r.y + 3)) -and ($Y -le ([int]$r.y + [int]$r.h - 3))
  if (-not $inside) {
    Emit @{ ok = $false; mode = 'guard'; reason = 'Requested point is outside the foreground test Chrome window'; point = @{ x = $X; y = $Y }; rect = $r }
    exit 0
  }
}
if ($Mode -eq 'click') {
  # Re-check right before the click, then click in this same process so no other
  # window can take the foreground between the check and the mouse event.
  $again = Get-ForegroundInfo
  if (-not $again.inTree -or $null -eq $again.rect -or [long]$again.hwnd -ne [long]$fg.hwnd) {
    Emit @{ ok = $false; mode = 'click'; reason = 'Foreground window changed before click'; foregroundPid = $again.pid; foregroundTitle = $again.title; expectedPid = $ExpectedPid }
    exit 0
  }
  $r2 = $again.rect
  $inside2 = ($X -ge ([int]$r2.x + 3)) -and ($X -le ([int]$r2.x + [int]$r2.w - 3)) -and ($Y -ge ([int]$r2.y + 3)) -and ($Y -le ([int]$r2.y + [int]$r2.h - 3))
  if (-not $inside2) {
    Emit @{ ok = $false; mode = 'click'; reason = 'Requested point is outside the foreground test Chrome window'; point = @{ x = $X; y = $Y }; rect = $r2 }
    exit 0
  }
  [PaTestWin]::SetCursorPos($X, $Y) | Out-Null
  $down = if ($Button -eq 'right') { [uint32]0x0008 } else { [uint32]0x0002 }
  $up = if ($Button -eq 'right') { [uint32]0x0010 } else { [uint32]0x0004 }
  [PaTestWin]::mouse_event($down, [uint32]0, [uint32]0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 45
  [PaTestWin]::mouse_event($up, [uint32]0, [uint32]0, 0, [UIntPtr]::Zero)
  if ($Double) {
    Start-Sleep -Milliseconds 90
    [PaTestWin]::mouse_event($down, [uint32]0, [uint32]0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 45
    [PaTestWin]::mouse_event($up, [uint32]0, [uint32]0, 0, [UIntPtr]::Zero)
  }
  Emit @{ ok = $true; mode = 'click'; op = 'click'; button = $Button; double = [bool]$Double; point = @{ x = $X; y = $Y }; rect = $r2; screen = @{ w = $sw; h = $sh }; foregroundPid = $fg.pid; foregroundTitle = $fg.title }
  exit 0
}
Emit @{ ok = $true; mode = 'guard'; op = $Op; point = @{ x = $X; y = $Y }; rect = $r; screen = @{ w = $sw; h = $sh }; foregroundPid = $fg.pid; foregroundTitle = $fg.title }
exit 0
