# Run on a disposable Windows runner: installation and protocol registration
# belong to the runner's user. Never use this script against an existing app.
param(
  [string] $Artifacts = "artifacts-win",
  [string] $ExpectedRepository = $env:AGETOR_WINDOWS_RELEASE_REPOSITORY,
  [switch] $RequireGui
)
$ErrorActionPreference = "Stop"
if ($env:GITHUB_ACTIONS -ne "true" -or $env:RUNNER_OS -ne "Windows" -or $env:RUNNER_ENVIRONMENT -ne "github-hosted") {
  throw "Run the Windows installation smoke only on a disposable GitHub-hosted Windows runner."
}
if ([string]::IsNullOrWhiteSpace($ExpectedRepository)) { $ExpectedRepository = "alamops/agetor" }
$artifactsPath = (Resolve-Path $Artifacts).Path
$expectedVersion = (Get-Content package.json -Raw | ConvertFrom-Json).version
$expectedBase = "https://github.com/$ExpectedRepository/releases/latest/download"
$work = Join-Path $env:RUNNER_TEMP ("agetor smoke " + [guid]::NewGuid().ToString("N"))
$null = New-Item -ItemType Directory -Path $work
$env:AGETOR_DATA_DIR = Join-Path $work "app data"
$env:AGETOR_HEADLESS_NOTIFICATIONS = "0"
$installer = $null
$launcher = $null
$uiProbe = $null

function Assert-Asset([string] $Name) {
  $path = Join-Path $artifactsPath $Name
  if (!(Test-Path -LiteralPath $path -PathType Leaf) -or (Get-Item -LiteralPath $path).Length -eq 0) {
    throw "Missing or empty Windows asset: $Name"
  }
  return $path
}

function Assert-Hash([string] $Name) {
  $path = Assert-Asset $Name
  $sidecar = Assert-Asset "$Name.sha256"
  $expected = ((Get-Content -LiteralPath $sidecar -Raw).Trim() -split '\s+')[0]
  if ($expected -notmatch '^[0-9a-fA-F]{64}$' -or (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $expected) {
    throw "SHA-256 mismatch: $Name"
  }
  return $path
}

function Stop-Tree($Process) {
  if ($null -ne $Process) {
    try { if (!$Process.HasExited) { $Process.Kill($true) } } catch { Write-Warning "Could not stop process $($Process.Id)" }
  }
}

try {
  $setup = Assert-Hash "Agetor.exe"
  $null = Assert-Asset "stable-win-x64-Agetor-Setup.zip"
  $null = Assert-Asset "stable-win-x64-Agetor.tar.zst"
  $manifest = Assert-Asset "stable-win-x64-update.json"
  $cli = Assert-Hash "agetor-cli-windows-x64.exe"
  $null = Assert-Hash "core-worker.js"
  $installScript = Assert-Asset "install.ps1"
  if (!(Select-String -LiteralPath $installScript -SimpleMatch $expectedBase -Quiet)) {
    throw "Windows CLI installer targets the wrong release repository."
  }
  $version = & $cli --version
  if ($LASTEXITCODE -ne 0 -or $version -ne $expectedVersion) { throw "Unexpected standalone CLI version: $version" }

  $app = Join-Path $env:LOCALAPPDATA "sh.alamops.agetor\stable\app"
  $launchPath = Join-Path $app "bin\launcher.exe"
  # Do not accidentally validate an already-installed app on a reused image.
  if (Test-Path -LiteralPath $app) { throw "Unexpected pre-existing Agetor installation: $app" }
  $env:AGETOR_SETUP_NO_LAUNCH = "1"
  $installer = Start-Process -FilePath $setup -WorkingDirectory $work -PassThru
  if (!$installer.WaitForExit(180000)) { throw "Windows installer did not finish within 180 seconds." }
  if ($installer.ExitCode -ne 0) { throw "Windows installer exited $($installer.ExitCode)." }
  Remove-Item Env:AGETOR_SETUP_NO_LAUNCH

  if (!(Test-Path -LiteralPath $launchPath -PathType Leaf)) { throw "The installer did not produce launcher.exe." }
  $installed = Get-Content -LiteralPath (Join-Path $app "Resources\version.json") -Raw | ConvertFrom-Json
  $published = Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json
  if ($installed.version -ne $expectedVersion -or $installed.version -ne $published.version -or
      $installed.hash -ne $published.hash -or [string]::IsNullOrWhiteSpace($installed.hash) -or
      $installed.channel -ne "stable" -or $installed.baseUrl -ne $expectedBase) {
    throw "The installed app metadata does not match this build, updater manifest, or release repository."
  }

  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  try { $port = $listener.LocalEndpoint.Port } finally { $listener.Stop() }
  $env:AGETOR_API_PORT = [string] $port
  $launcher = Start-Process -FilePath $launchPath -WorkingDirectory (Split-Path $launchPath) -PassThru

  $ready = $false
  $deadline = [DateTime]::UtcNow.AddSeconds(90)
  do {
    try {
      $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/health" -TimeoutSec 2
      if ($health.ok -and $health.app -eq "agetor") {
        & $cli --no-daemon --data-dir $env:AGETOR_DATA_DIR --json ls
        if ($LASTEXITCODE -eq 0) {
          Write-Host "Packaged Windows app installed; its launcher opened the local core and the standalone CLI listed tasks."
          $ready = $true
          break
        }
      }
    } catch { } # still starting
    Start-Sleep -Milliseconds 700
  } while ([DateTime]::UtcNow -lt $deadline)
  if (!$ready) { throw "The installed app did not become ready on loopback in 90 seconds." }
  if ($RequireGui) {
    $ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $probePath = Join-Path $PSScriptRoot 'smoke-windows-ui.ps1'
    $uiProbe = Start-Process -FilePath $ps -ArgumentList @(
      '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-STA','-File',
      ('"' + $probePath + '"'), '-AppRoot', ('"' + $app + '"')
    ) -NoNewWindow -PassThru
    if (!$uiProbe.WaitForExit(100000)) { throw "Native Windows GUI automation timed out." }
    if ($uiProbe.ExitCode -ne 0) { throw "Native Windows GUI smoke failed." }
  }
} catch {
  Get-ChildItem -LiteralPath $env:TEMP -Filter "agetor-setup-error-*.log" |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1 |
    ForEach-Object { Get-Content -LiteralPath $_.FullName -Tail 20 | Write-Host }
  $log = Join-Path $env:AGETOR_DATA_DIR "logs\core.log"
  if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Tail 30 | Write-Host }
  throw
} finally {
  Stop-Tree $uiProbe
  Stop-Tree $launcher
  Stop-Tree $installer
  Remove-Item Env:AGETOR_SETUP_NO_LAUNCH -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
