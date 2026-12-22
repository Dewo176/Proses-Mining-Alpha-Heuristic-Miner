# Menjalankan backend dan frontend, memanaskannya, lalu membuka browser.
#
#   powershell -ExecutionPolicy Bypass -File start-demo.ps1
#
# Backend sengaja dijalankan TANPA --reload: dataset hanya disimpan di memori,
# jadi restart otomatis akan menghapus dataset yang sudah di-upload.
param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$timer = [Diagnostics.Stopwatch]::StartNew()
$backend = Join-Path $PSScriptRoot 'backend'
$frontend = Join-Path $PSScriptRoot 'frontend'
# 127.0.0.1, bukan localhost: PowerShell mencoba IPv6 dulu dan itu memakan 2 detik.
$apiUrl = 'http://127.0.0.1:8000/api'
$appUrl = 'http://localhost:5173'

function Stop-Demo($message) {
    Write-Host "`nGAGAL: $message" -ForegroundColor Red
    exit 1
}

function Test-Page($url, $expected) {
    try {
        return (Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 5).Content -match $expected
    } catch { return $false }
}

# Server yang masih hidup dipakai lagi, misalnya saat hanya backend yang mati.
function Start-Server($name, $port, $url, $expected, $folder, $command) {
    $used = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($used) {
        if (Test-Page $url $expected) {
            Write-Host "$name sudah berjalan, dipakai lagi."
            return
        }
        $owner = Get-Process -Id $used.OwningProcess -ErrorAction SilentlyContinue
        Stop-Demo "Port $port sedang dipakai program lain: $($owner.ProcessName) (PID $($used.OwningProcess)). Tutup dulu program itu."
    }
    # cmd /k membiarkan jendela tetap terbuka bila terjadi error, supaya pesannya terbaca.
    $process = Start-Process cmd -PassThru -WindowStyle Minimized -WorkingDirectory $folder `
        -ArgumentList '/k', "title $name && $command"
    Write-Host "Menjalankan $name (PID jendela $($process.Id))..."
}

function Wait-Page($name, $url, $expected) {
    $deadline = (Get-Date).AddSeconds(120)
    while (-not (Test-Page $url $expected)) {
        if ((Get-Date) -gt $deadline) {
            Stop-Demo "$name belum siap setelah 2 menit. Buka jendela $name di taskbar untuk melihat pesannya."
        }
        Start-Sleep -Milliseconds 300
    }
    Write-Host "$name siap."
}

if (-not (Test-Path (Join-Path $backend '.venv\Scripts\python.exe')) -or
    -not (Test-Path (Join-Path $frontend 'node_modules'))) {
    Stop-Demo 'Aplikasi belum dipasang. Jalankan dulu: powershell -ExecutionPolicy Bypass -File setup.ps1'
}

# Frontend dibuat ulang setiap kali, bersamaan dengan pemanasan backend.
Start-Server 'Backend' 8000 "$apiUrl/health" '"ok"' $backend `
    '.venv\Scripts\python -m uvicorn app.main:app --port 8000 --no-access-log'
Start-Server 'Frontend' 5173 $appUrl '<title>[^<]*Process Mining' $frontend 'npm run demo'

Wait-Page 'Backend' "$apiUrl/health" '"ok"'
Write-Host 'Pemanasan: memuat pm4py dan dataset asuransi...'
$warmup = $null
try {
    $warmup = Invoke-RestMethod "$apiUrl/warmup" -Method Post -TimeoutSec 300
} catch {
    Write-Host "Pemanasan gagal: $($_.Exception.Message)" -ForegroundColor Yellow
}
Wait-Page 'Frontend' $appUrl '<title>[^<]*Process Mining'

$seconds = [math]::Round($timer.Elapsed.TotalSeconds)
if (-not $warmup) {
    Write-Host "`nAplikasi berjalan, tetapi belum dipanaskan. Lihat jendela Backend." -ForegroundColor Yellow
} else {
    if (-not $warmup.insurance) {
        Write-Host 'Dataset asuransi belum ada di backend\data, jadi hanya dataset demo yang bisa dibuka.' -ForegroundColor Yellow
    }
    Write-Host "`nSiap untuk demo ($seconds detik): $appUrl" -ForegroundColor Green
}
Write-Host 'Untuk berhenti, tutup jendela Backend dan Frontend di taskbar.'
if (-not $NoBrowser) { Start-Process $appUrl }
