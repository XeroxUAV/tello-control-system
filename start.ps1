# TELLO GCS - Windows Startup Script
Write-Host "Starting TELLO GCS..." -ForegroundColor Cyan

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendJob = Start-Process -FilePath "python" `
  -ArgumentList "-m uvicorn app.main:app --host 127.0.0.1 --port 8000" `
  -WorkingDirectory "$root\backend" -PassThru

$frontendJob = Start-Process -FilePath "npm" `
  -ArgumentList "run dev" `
  -WorkingDirectory "$root\frontend" -PassThru

@{ backend = $backendJob.Id; frontend = $frontendJob.Id } | ConvertTo-Json | Set-Content "$root\.gcs-pids.json"
Write-Host "Backend PID: $($backendJob.Id) (http://127.0.0.1:8000)" -ForegroundColor Green
Write-Host "Frontend PID: $($frontendJob.Id) (http://localhost:5173)" -ForegroundColor Green
