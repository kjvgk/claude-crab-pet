# Reports where the prompt box of the Claude desktop app is, while it can be seen. Reads window positions and the one
# text field's rectangle, never any text. Started by perch.js; ends with the widget.
param([int]$Parent, [string]$App = 'claude')
Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

public static class Perch {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  delegate bool EnumProc(IntPtr hwnd, IntPtr param);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc proc, IntPtr param);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int size);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out int value, int size);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out Rect value, int size);

  static AutomationElement field;
  static IntPtr fieldOwner;
  static DateTime searched = DateTime.MinValue;
  static readonly Dictionary<uint, string> names = new Dictionary<uint, string>();

  static string NameOf(uint pid) {
    string name;
    if (names.TryGetValue(pid, out name)) return name;
    try { using (Process p = Process.GetProcessById((int)pid)) name = p.ProcessName; } catch { name = ""; }
    if (names.Count > 500) names.Clear();
    names[pid] = name;
    return name;
  }

  static bool Usable(System.Windows.Rect r, Rect win) {
    return !r.IsEmpty && r.Width >= 200 && r.Height >= 10 && r.Top > win.Top && r.Bottom <= win.Bottom + 4
      && r.Left >= win.Left - 4 && r.Right <= win.Right + 4;
  }

  // The lowest wide text field in the window. It is kept, so the window is only searched when it goes away.
  static System.Windows.Rect Field(IntPtr hwnd, Rect win) {
    if (field != null && fieldOwner == hwnd) {
      try {
        System.Windows.Rect r = field.Current.BoundingRectangle;
        if (Usable(r, win)) return r;
      } catch { }
      field = null;
    }
    if ((DateTime.UtcNow - searched).TotalMilliseconds < 2000) return System.Windows.Rect.Empty;
    System.Windows.Rect best = System.Windows.Rect.Empty;
    try {
      Condition edits = new AndCondition(new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Edit),
        new PropertyCondition(AutomationElement.IsOffscreenProperty, false));
      foreach (AutomationElement e in AutomationElement.FromHandle(hwnd).FindAll(TreeScope.Descendants, edits)) {
        System.Windows.Rect r = e.Current.BoundingRectangle;
        if (Usable(r, win) && (best.IsEmpty || r.Bottom > best.Bottom)) { best = r; field = e; fieldOwner = hwnd; }
      }
    } catch { }
    searched = DateTime.UtcNow;
    return best;
  }

  static string Look(int parent, string app) {
    List<Rect> above = new List<Rect>();
    IntPtr claude = IntPtr.Zero;
    Rect win = new Rect();
    EnumWindows(delegate(IntPtr hwnd, IntPtr p) { // front to back
      if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) return true;
      uint pid;
      GetWindowThreadProcessId(hwnd, out pid);
      if (pid == parent) return true;
      int cloaked;
      if (DwmGetWindowAttribute(hwnd, 14, out cloaked, 4) == 0 && cloaked != 0) return true; // another desktop
      if ((GetWindowLong(hwnd, -20) & 0x20) != 0) return true; // see-through overlays
      Rect r;
      if (DwmGetWindowAttribute(hwnd, 9, out r, 16) != 0 && !GetWindowRect(hwnd, out r)) return true;
      if (r.Right - r.Left < 2 || r.Bottom - r.Top < 2) return true;
      if (string.Equals(NameOf(pid), app, StringComparison.OrdinalIgnoreCase) && r.Right - r.Left >= 480 && r.Bottom - r.Top >= 360) {
        StringBuilder kind = new StringBuilder(64);
        GetClassName(hwnd, kind, 64);
        if (kind.ToString().StartsWith("Chrome_WidgetWin")) { claude = hwnd; win = r; return false; }
      }
      above.Add(r);
      return true;
    }, IntPtr.Zero);
    if (claude == IntPtr.Zero) return "{}";
    System.Windows.Rect box = Field(claude, win);
    string text = "{\"window\":[" + win.Left + "," + win.Top + "," + (win.Right - win.Left) + "," + (win.Bottom - win.Top) + "]";
    if (!box.IsEmpty) text += ",\"field\":[" + (int)box.Left + "," + (int)box.Top + "," + (int)box.Width + "," + (int)box.Height + "]";
    text += ",\"above\":[";
    for (int i = 0; i < above.Count && i < 60; i++) {
      Rect r = above[i];
      text += (i > 0 ? "," : "") + "[" + r.Left + "," + r.Top + "," + (r.Right - r.Left) + "," + (r.Bottom - r.Top) + "]";
    }
    return text + "]}";
  }

  public static void Run(int parent, string app) {
    try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { } // real pixels on every screen
    string last = null;
    for (int tick = 0; ; tick++) {
      if (tick % 20 == 0) { try { Process.GetProcessById(parent).Dispose(); } catch { return; } }
      string now;
      try { now = Look(parent, app); } catch { now = "{}"; }
      if (now != last) { Console.Out.WriteLine(now); Console.Out.Flush(); last = now; }
      Thread.Sleep(200);
    }
  }
}
'@
[Perch]::Run($Parent, $App)
