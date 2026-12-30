# TELLO GCS - Windows Stop Script
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$pidFile = "$root\.gcs-pids.json"
if (Test-Path $pidFile) {
  $pids = Get-Content $pidFile | ConvertFrom-Json
  foreach ($p in @($pids.backend, $pids.frontend)) {
    if ($p) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue }
  }
  Remove-Item $pidFile -Force
  Write-Host "TELLO GCS stopped." -ForegroundColor Yellow
} else {
  Write-Host "No running PID file found." -ForegroundColor Gray
}
