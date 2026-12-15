$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class PaWin {
  [DllImport("user32.dll", SetLastError = true)] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, int dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern bool LockWorkStation();
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] static extern bool SwitchToThisWindow(IntPtr hWnd, bool fAltTab);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hWnd, uint gaFlags);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hWnd, StringBuilder text, int count);
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }
  public static void Move(int x, int y) { SetCursorPos(x, y); }
  public static void LeftDown() { mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero); }
  public static void LeftUp() { mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero); }
  public static void RightDown() { mouse_event(0x0008, 0, 0, 0, UIntPtr.Zero); }
  public static void RightUp() { mouse_event(0x0010, 0, 0, 0, UIntPtr.Zero); }
  public static void Wheel(int delta) { mouse_event(0x0800, 0, 0, delta, UIntPtr.Zero); }
  public static void HWheel(int delta) { mouse_event(0x01000, 0, 0, delta, UIntPtr.Zero); }
  public static void Tap(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); keybd_event(vk, 0, 2, UIntPtr.Zero); }
  public static void WinKey(byte vk) {
    keybd_event(0x5B, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 2, UIntPtr.Zero);
    keybd_event(0x5B, 0, 2, UIntPtr.Zero);
  }
  public static string Cursor() { POINT p; GetCursorPos(out p); return p.X + "," + p.Y; }
  public static bool Lock() { return LockWorkStation(); }
  static IntPtr lastMin = IntPtr.Zero;
  public static string WinState(string action) {
    IntPtr h = GetForegroundWindow();
    if (action == "rest" && lastMin != IntPtr.Zero && IsWindowVisible(lastMin) && IsIconic(lastMin)) {
      ShowWindow(lastMin, 9);
      SetForegroundWindow(lastMin);
      System.Threading.Thread.Sleep(140);
      IntPtr fg = GetForegroundWindow();
      lastMin = IntPtr.Zero;
      return "ok:" + Title(fg != IntPtr.Zero ? fg : lastMin);
    }
    if (h == IntPtr.Zero) return "err:There is no app window in front";
    string cn = ClassOf(h);
    if (cn == "Progman" || cn == "Shell_TrayWnd" || cn == "WorkerW") return "err:There is no app window in front";
    if (action == "min") { ShowWindow(h, 6); lastMin = h; }
    else if (action == "max") { ShowWindow(h, 3); }
    else if (action == "rest") { ShowWindow(h, 9); }
    else return "err:Unknown window action";
    System.Threading.Thread.Sleep(140);
    return "ok:" + Title(h);
  }
  static string Title(IntPtr h) {
    int n = GetWindowTextLength(h);
    if (n <= 0) return "";
    StringBuilder sb = new StringBuilder(n + 1);
    GetWindowText(h, sb, sb.Capacity);
    return sb.ToString();
  }
  static string ClassOf(IntPtr h) {
    StringBuilder sb = new StringBuilder(256);
    GetClassName(h, sb, 256);
    return sb.ToString();
  }
  static bool Usable(IntPtr h) {
    RECT r;
    if (!GetWindowRect(h, out r)) return false;
    return (r.R - r.L) >= 120 && (r.B - r.T) >= 80;
  }
  public static IntPtr FindWindow(string q) {
    q = (q ?? "").Trim().ToLowerInvariant();
    if (q.Length == 0) return IntPtr.Zero;
    IntPtr best = IntPtr.Zero;
    int bestScore = 0;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h)) return true;
      string title = Title(h);
      if (title.Length == 0) return true;
      string cn = ClassOf(h);
      if (cn == "Xaml_WindowedPopupClass" || cn == "IME" || cn == "MSCTFIME UI" || cn == "Progman" || cn == "Shell_TrayWnd" || cn == "WorkerW") return true;
      if (!Usable(h)) return true;
      string tl = title.ToLowerInvariant();
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      string pn = "";
      try { pn = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch {}
      int score = 0;
      if (tl == q) score = 100;
      else if (pn == q) score = 95;
      else if (tl.IndexOf(q) >= 0) score = 70;
      else if (pn.IndexOf(q) >= 0) score = 50;
      if (score > bestScore) { bestScore = score; best = h; }
      return true;
    }, IntPtr.Zero);
    return best;
  }
  public static bool Gone(IntPtr h) {
    return h == IntPtr.Zero || !IsWindow(h) || !IsWindowVisible(h);
  }
  static void BringFront(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    SetForegroundWindow(h);
    if (!IsFront(h)) {
      SwitchToThisWindow(h, true);
      System.Threading.Thread.Sleep(120);
    }
    if (!IsFront(h)) {
      IntPtr fg = GetForegroundWindow();
      uint fgPid;
      uint fgThread = GetWindowThreadProcessId(fg, out fgPid);
      uint me = GetCurrentThreadId();
      AttachThreadInput(me, fgThread, true);
      SetForegroundWindow(h);
      BringWindowToTop(h);
      AttachThreadInput(me, fgThread, false);
      System.Threading.Thread.Sleep(120);
    }
    if (!IsFront(h)) {
      keybd_event(0x12, 0, 0, UIntPtr.Zero);
      SetForegroundWindow(h);
      keybd_event(0x12, 0, 2, UIntPtr.Zero);
      System.Threading.Thread.Sleep(90);
    }
  }
  public static string Focus(string q) {
    IntPtr best = FindWindow(q);
    if (best == IntPtr.Zero) return "";
    BringFront(best);
    return IsFront(best) ? ("ok:" + Title(best)) : ("err:" + Title(best));
  }
  public static IntPtr[] VisibleSnapshot() {
    // Include minimized windows too: a launch can restore an old window, and that
    // old window must never be mistaken for the newly launched app window.
    var list = new System.Collections.Generic.List<IntPtr>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h)) return true;
      string title = Title(h);
      if (title.Length == 0) return true;
      string cn = ClassOf(h);
      if (cn == "Progman" || cn == "WorkerW" || cn == "Shell_TrayWnd" || cn == "Shell_SecondaryTrayWnd" || cn == "Xaml_WindowedPopupClass") return true;
      RECT r;
      if (!GetWindowRect(h, out r)) return true;
      if ((r.R - r.L) < 120 || (r.B - r.T) < 80) return true;
      list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list.ToArray();
  }
  static string ProcName(IntPtr h) {
    uint pid;
    GetWindowThreadProcessId(h, out pid);
    try { return System.Diagnostics.Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant(); } catch { return ""; }
  }
  // Wait for the window of a newly launched app, then bring it to the front.
  // This avoids typing into the old window while the new app is still opening.
  public static string WaitNewWindow(IntPtr[] before, string query, int timeoutMs) {
    string q = (query ?? "").Trim().ToLowerInvariant();
    var sw = System.Diagnostics.Stopwatch.StartNew();
    IntPtr candidate = IntPtr.Zero;
    while (sw.ElapsedMilliseconds < timeoutMs) {
      if (candidate == IntPtr.Zero || Gone(candidate)) {
        candidate = IntPtr.Zero;
        IntPtr found = IntPtr.Zero;
        EnumWindows(delegate(IntPtr h, IntPtr l) {
          if (!IsWindowVisible(h) || IsIconic(h)) return true;
          if (Array.IndexOf(before, h) >= 0) return true;
          string title = Title(h);
          if (title.Length == 0) return true;
          string cn = ClassOf(h);
          if (cn == "Progman" || cn == "WorkerW" || cn == "Shell_TrayWnd" || cn == "Shell_SecondaryTrayWnd" || cn == "Xaml_WindowedPopupClass" || cn == "Windows.UI.Core.CoreWindow" || cn == "IME" || cn == "MSCTFIME UI") return true;
          RECT r;
          if (!GetWindowRect(h, out r)) return true;
          if ((r.R - r.L) < 160 || (r.B - r.T) < 100) return true;
          if (q.Length == 0) return true;
          string pn = ProcName(h);
          string tl = title.ToLowerInvariant();
          bool match = pn == q || pn.IndexOf(q) >= 0 || tl.IndexOf(q) >= 0;
          if (q == "calc" && (pn.IndexOf("calculator") >= 0 || tl.IndexOf("calculator") >= 0)) match = true;
          if (match) { found = h; return false; }
          return true;
        }, IntPtr.Zero);
        candidate = found;
      }
      if (candidate != IntPtr.Zero) {
        // A new window can be visible before Windows lets it take the foreground.
        // Keep checking until it is really in front twice in a row before we type.
        BringFront(candidate);
        System.Threading.Thread.Sleep(140);
        if (IsFront(candidate)) {
          System.Threading.Thread.Sleep(160);
          if (IsFront(candidate)) return "ok:" + Title(candidate);
        }
        System.Threading.Thread.Sleep(40);
      } else {
        System.Threading.Thread.Sleep(55);
      }
    }
    // Never fall back to an old window that merely matches the app name.
    // A chain must stop instead of typing into the wrong window.
    return "";
  }
  static bool IsFront(IntPtr h) {
    IntPtr fg = GetForegroundWindow();
    if (fg == h) return true;
    if (fg == IntPtr.Zero) return false;
    return GetAncestor(fg, 2) == h;
  }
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
  'edge' = 'msedge.exe'; 'microsoft edge' = 'msedge.exe'; 'chrome' = 'chrome.exe'; 'google chrome' = 'chrome.exe'; 'browser' = 'msedge.exe';
  'firefox' = 'firefox.exe'; 'settings' = 'ms-settings:'; 'terminal' = 'wt.exe'; 'powershell' = 'powershell.exe';
  'cmd' = 'cmd.exe'; 'command prompt' = 'cmd.exe'; 'task manager' = 'taskmgr.exe'; 'snipping tool' = 'snippingtool.exe';
  'store' = 'ms-windows-store:'; 'microsoft store' = 'ms-windows-store:'; 'camera' = 'microsoft.windows.camera:'; 'photos' = 'ms-photos:';
  'clock' = 'ms-clock:'; 'calendar' = 'outlookcal:'; 'mail' = 'outlookmail:'; 'spotify' = 'spotify:'; 'whatsapp' = 'whatsapp:';
  'word' = 'winword.exe'; 'excel' = 'excel.exe'; 'powerpoint' = 'powerpnt.exe'; 'outlook' = 'outlook.exe'; 'onenote' = 'onenote.exe';
  'discord' = 'discord:'; 'steam' = 'steam://open/main'; 'teams' = 'msteams:'; 'xbox' = 'xbox:'; 'control panel' = 'control.exe';
  'device manager' = 'devmgmt.msc'; 'visual studio code' = 'code.cmd'; 'vscode' = 'code.cmd'; 'registry editor' = 'regedt32.exe'
}

$sites = @{
  'youtube' = 'https://www.youtube.com'; 'google' = 'https://www.google.com'; 'gmail' = 'https://mail.google.com';
  'github' = 'https://github.com'; 'reddit' = 'https://www.reddit.com'; 'netflix' = 'https://www.netflix.com';
  'amazon' = 'https://www.amazon.com'; 'wikipedia' = 'https://www.wikipedia.org'; 'twitter' = 'https://x.com';
  'x' = 'https://x.com'; 'facebook' = 'https://www.facebook.com'; 'instagram' = 'https://www.instagram.com';
  'maps' = 'https://www.google.com/maps'; 'google maps' = 'https://www.google.com/maps'; 'linkedin' = 'https://www.linkedin.com';
  'twitch' = 'https://www.twitch.tv'; 'weather' = 'https://www.google.com/search?q=weather'
}

$folders = @{
  'downloads' = 'shell:Downloads'; 'documents' = 'shell:Documents'; 'desktop' = 'shell:Desktop';
  'pictures' = 'shell:Pictures'; 'music' = 'shell:My Music'; 'videos' = 'shell:My Video';
  'home' = 'shell:Profile'; 'user folder' = 'shell:Profile'; 'recycle bin' = 'shell:RecycleBinFolder'; 'recycle' = 'shell:RecycleBinFolder'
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
        for ($i = 0; $i -lt $n; $i++) {
          if ($cmd.horizontal -eq $true) { [PaWin]::HWheel($delta) } else { [PaWin]::Wheel($delta) }
          Start-Sleep -Milliseconds 45
        }
        Emit @{ id = $id; ok = $true }
      }
      'type' {
        $text = [string]$cmd.text
        if ($text.Length -gt 0) {
          $set = $false
          for ($try = 0; $try -lt 4 -and -not $set; $try++) {
            try { Set-Clipboard -Value $text -ErrorAction Stop; $set = $true } catch { Start-Sleep -Milliseconds 90 }
          }
          if (-not $set) { Emit @{ id = $id; ok = $false; error = 'The clipboard is busy. Try again.' }; continue }
          Start-Sleep -Milliseconds 110
          [System.Windows.Forms.SendKeys]::SendWait('^v')
          Start-Sleep -Milliseconds 50
        }
        Emit @{ id = $id; ok = $true }
      }
      'keys' {
        [System.Windows.Forms.SendKeys]::SendWait([string]$cmd.keys)
        Emit @{ id = $id; ok = $true }
      }
      'win' {
        $k = ([string]$cmd.key).ToLower()
        $vk = switch ($k) {
          'd' { 0x44 } 'e' { 0x45 } 'l' { 0x4C }
          'up' { 0x26 } 'down' { 0x28 } 'left' { 0x25 } 'right' { 0x27 }
          default { throw "Unknown Windows key: $k" }
        }
        [PaWin]::WinKey([byte]$vk)
        Emit @{ id = $id; ok = $true }
      }
      'showdesktop' { [PaWin]::WinKey(0x44); Emit @{ id = $id; ok = $true } }
      'volume' {
        $dir = ([string]$cmd.direction).ToLower()
        if ($dir -eq 'up') { 1..5 | ForEach-Object { [PaWin]::Tap(0xAF); Start-Sleep -Milliseconds 35 } }
        elseif ($dir -eq 'down') { 1..5 | ForEach-Object { [PaWin]::Tap(0xAE); Start-Sleep -Milliseconds 35 } }
        elseif ($dir -eq 'mute') { [PaWin]::Tap(0xAD) }
        else { throw "Unknown volume direction: $dir" }
        Emit @{ id = $id; ok = $true }
      }
      'media' {
        $act = ([string]$cmd.action).ToLower()
        $vk = switch ($act) {
          'playpause' { 0xB3 } 'next' { 0xB0 } 'prev' { 0xB1 } 'stop' { 0xB2 }
          default { throw "Unknown media action: $act" }
        }
        [PaWin]::Tap([byte]$vk)
        Emit @{ id = $id; ok = $true }
      }
      'lock' { [PaWin]::Lock() | Out-Null; Emit @{ id = $id; ok = $true } }
      'winstate' {
        $act = ([string]$cmd.action).ToLower()
        $r = [PaWin]::WinState($act)
        if ($r.StartsWith('ok:')) { Emit @{ id = $id; ok = $true; title = $r.Substring(3) } }
        else { Emit @{ id = $id; ok = $false; error = $r.Substring(4) } }
      }
      'focus' {
        $r = [PaWin]::Focus([string]$cmd.target)
        if ($r.StartsWith('ok:')) { Emit @{ id = $id; ok = $true; title = $r.Substring(3) } }
        elseif ($r.StartsWith('err:')) { Emit @{ id = $id; ok = $false; error = "Found `"$($r.Substring(4))`" but could not bring it to the front" } }
        else { Emit @{ id = $id; ok = $false; error = "No open window matched `"$($cmd.target)`"" } }
      }
      'closeapp' {
        $targetName = [string]$cmd.target
        $r = [PaWin]::Focus($targetName)
        if ($r.StartsWith('err:')) { throw "Could not bring '$($r.Substring(4))' to the front, so nothing was closed" }
        if (-not $r.StartsWith('ok:')) { throw "No open window matched '$($cmd.target)'" }
        $h = [PaWin]::FindWindow($targetName)
        Start-Sleep -Milliseconds 180
        [System.Windows.Forms.SendKeys]::SendWait('%{F4}')
        $waited = 0
        while (-not [PaWin]::Gone($h) -and $waited -lt 1500) { Start-Sleep -Milliseconds 80; $waited += 80 }
        Emit @{ id = $id; ok = $true; title = $r.Substring(3) }
      }
      'clipread' {
        $t = ''
        try { $t = Get-Clipboard -Raw -ErrorAction Stop } catch { $t = '' }
        if ($null -eq $t) { $t = '' }
        $t = ([string]$t).Trim()
        if ($t.Length -gt 400) { $t = $t.Substring(0, 400) + [char]0x2026 }
        Emit @{ id = $id; ok = $true; text = $t }
      }
      'launch' {
        $t = ([string]$cmd.target).Trim().ToLower()
        if ($folders.ContainsKey($t)) {
          Start-Process 'explorer.exe' $folders[$t]
          Emit @{ id = $id; ok = $true; target = $t; kind = 'folder' }
          continue
        }
        $before = $null
        $query = ''
        if ($sites.ContainsKey($t)) {
          $t = $sites[$t]
        } elseif ($apps.ContainsKey($t)) {
          $before = [PaWin]::VisibleSnapshot()
          $query = $t
          $t = $apps[$t]
        } elseif ($t -notmatch '^https?://' -and $t -notmatch '^(ms-settings|ms-windows-store|ms-photos|ms-clock|outlookcal|outlookmail|spotify|whatsapp|discord|msteams|xbox|steam):') {
          $before = [PaWin]::VisibleSnapshot()
          $query = [System.IO.Path]::GetFileNameWithoutExtension($t).ToLower()
          if ($query -eq 'calc') { $query = 'calc' }
        }
        if ($t -match '^https?://' -or $t -match '^(ms-settings|ms-windows-store|ms-photos|ms-clock|outlookcal|outlookmail|spotify|whatsapp|discord|msteams|xbox|steam):') {
          Start-Process $t
        } elseif ($t -match '^[a-z0-9 ./_\\:-]+$') {
          try { Start-Process $t -ErrorAction Stop } catch { throw "Could not open $t" }
        } else { throw "Could not open $t" }
        if ($null -ne $before -and $query.Length -gt 0) {
          $r = [PaWin]::WaitNewWindow($before, $query, 5000)
          if ($r.StartsWith('ok:')) {
            Emit @{ id = $id; ok = $true; target = $t; title = $r.Substring(3); waited = $true }
          } else {
            Emit @{ id = $id; ok = $false; target = $t; waited = $false; error = "I opened $t, but I could not confirm that its window came to the front. No keys or text were sent. Check the screen and try again." }
          }
        } else {
          Emit @{ id = $id; ok = $true; target = $t }
        }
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
