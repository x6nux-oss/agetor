# Native Windows GUI smoke. Run in the disposable runner's desktop session.
param([Parameter(Mandatory=$true)][string] $AppRoot)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase,System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class AgetorSmokeWin32 {
  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
  [DllImport("user32.dll", SetLastError=true, CharSet=CharSet.Unicode)] public static extern bool GetUserObjectInformation(IntPtr handle, int index, StringBuilder data, uint bytes, out uint needed);
  [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr handle);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr handle);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr handle);
}
'@
$session = [System.Diagnostics.Process]::GetCurrentProcess().SessionId
if ($session -eq 0 -or ![Environment]::UserInteractive) { throw "No interactive Windows desktop (session $session); cannot verify GUI." }
$desktop = [AgetorSmokeWin32]::OpenInputDesktop(0,$false,1)
if ($desktop -eq [IntPtr]::Zero) { throw 'No accessible Windows input desktop; cannot verify GUI.' }
try {
  $name = New-Object System.Text.StringBuilder 256
  [uint32] $needed = 0
  if (![AgetorSmokeWin32]::GetUserObjectInformation($desktop,2,$name,512,[ref]$needed) -or $name.ToString() -ne 'Default') { throw 'Windows input desktop is locked or unavailable; cannot verify GUI.' }
} finally { $null = [AgetorSmokeWin32]::CloseDesktop($desktop) }
$prefix = (Resolve-Path -LiteralPath $AppRoot).Path.TrimEnd('\') + '\'
$screen = [System.Windows.Forms.SystemInformation]::VirtualScreen
$settingsNames = @('Settings', (-join ([char[]]@(0x8bbe,0x7f6e))))
$sectionNames = @('Settings sections', (-join ([char[]]@(0x8bbe,0x7f6e,0x5206,0x7c7b))))
$generalNames = @('General', (-join ([char[]]@(0x901a,0x7528))))
$welcomeNames = @('Get started', (-join ([char[]]@(0x5f00,0x59cb,0x4f7f,0x7528))))

function Find-AgetorWindow {
  foreach ($p in (Get-Process | Where-Object { $_.MainWindowTitle -like '*Agetor*' })) {
    try {
      if ($p.SessionId -ne $session -or !$p.Path -or !$p.Path.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) { continue }
      $hwnd = $p.MainWindowHandle
      if ($hwnd -eq [IntPtr]::Zero -or ![AgetorSmokeWin32]::IsWindowVisible($hwnd) -or [AgetorSmokeWin32]::IsIconic($hwnd)) { continue }
      $w = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
      $r = $w.Current.BoundingRectangle
      if (!$w.Current.IsOffscreen -and !$r.IsEmpty -and $r.Width -gt 0 -and $r.Height -gt 0 -and $r.Right -gt $screen.Left -and $r.Left -lt $screen.Right -and $r.Bottom -gt $screen.Top -and $r.Top -lt $screen.Bottom) { return $w }
    } catch [System.Windows.Automation.ElementNotAvailableException] { } catch [System.ComponentModel.Win32Exception] { }
  }
}
function Find-Named($Element,[string[]] $Names,[switch]$Button) {
  foreach ($name in $Names) {
    $condition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,$name)
    foreach ($item in $Element.FindAll([System.Windows.Automation.TreeScope]::Descendants,$condition)) {
      if ($item.Current.IsOffscreen -or !$item.Current.IsEnabled) { continue }
      if ($Button -and $item.Current.ControlType -ne [System.Windows.Automation.ControlType]::Button) { continue }
      return $item
    }
  }
}
function Invoke-Button($Element) {
  $Element.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}
$deadline = [DateTime]::UtcNow.AddSeconds(70)
$shown = $false
$clicked = $false
$welcomeDismissed = $false
while ([DateTime]::UtcNow -lt $deadline) {
  try {
    $w = Find-AgetorWindow
    if ($w) {
      $shown = $true
      if (!$welcomeDismissed) {
        $welcome = Find-Named $w $welcomeNames -Button
        if ($welcome) { Invoke-Button $welcome; $welcomeDismissed = $true; $clicked = $false }
      }
      $panel = Find-Named $w $sectionNames
      if ($clicked -and $panel -and (Find-Named $panel $generalNames -Button)) {
        Write-Host "Visible Agetor window verified: Settings opened and General controls rendered."
        exit 0
      }
      if (!$panel -and !$clicked) {
        $settings = Find-Named $w $settingsNames -Button
        if ($settings) { Invoke-Button $settings; $clicked = $true }
      }
    }
  } catch [System.Windows.Automation.ElementNotAvailableException] { } catch [System.InvalidOperationException] { }
  Start-Sleep -Milliseconds 500
}
if (!$shown) { throw "No visible installed Agetor window in desktop session $session." }
throw "Agetor window was visible, but its Settings interaction did not render General (invoked=$clicked)."
