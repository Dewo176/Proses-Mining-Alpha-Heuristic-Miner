# Menjalankan backend dan frontend untuk demo, lalu membuka browser.
#
#   powershell -ExecutionPolicy Bypass -File start-demo.ps1
#
# Backend sengaja dijalankan TANPA --reload: dataset hanya disimpan di memori,
# jadi restart otomatis akan menghapus dataset yang sudah di-upload.
param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$backend = Join-Path $PSScriptRoot 'backend'
$frontend = Join-Path $PSScriptRoot 'frontend'
$python = Join-Path $backend '.venv\Scripts\python.exe'
# 127.0.0.1, bukan localhost: PowerShell mencoba IPv6 dulu dan itu memakan 2 detik.
$healthUrl = 'http://127.0.0.1:8000/api/health'
$appUrl = 'http://localhost:5173'

if (-not (Test-Path $python)) {
    throw "Virtual environment belum ada. Jalankan di folder backend: python -m venv .venv, lalu .venv\Scripts\python -m pip install -r requirements.txt"
}
if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
    throw 'Paket frontend belum terpasang. Jalankan di folder frontend: npm install'
}
foreach ($port in 8000, 5173) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        throw "Port $port sedang dipakai. Tutup dulu jendela backend atau frontend yang lama."
    }
}

function Wait-Url($name, $url, $process) {
    for ($i = 0; $i -lt 60; $i++) {
        if ($process.HasExited) { throw "$name berhenti sebelum siap. Lihat pesan di jendelanya." }
        try {
            Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 2 | Out-Null
            Write-Host "$name siap: $url"
            return
        } catch { Start-Sleep -Milliseconds 500 }
    }
    throw "$name belum siap setelah menunggu."
}

# cmd /k membiarkan jendela tetap terbuka bila terjadi error, supaya pesannya terbaca.
$backendProcess = Start-Process cmd -PassThru -WorkingDirectory $backend -ArgumentList `
    '/k', 'title Backend && .venv\Scripts\python -m uvicorn app.main:app --port 8000'
$frontendProcess = Start-Process cmd -PassThru -WorkingDirectory $frontend -ArgumentList `
    '/k', 'title Frontend && npm run dev'

Write-Host "PID jendela: backend $($backendProcess.Id), frontend $($frontendProcess.Id)"

Wait-Url 'Backend' $healthUrl $backendProcess
Wait-Url 'Frontend' $appUrl $frontendProcess

if (-not $NoBrowser) { Start-Process $appUrl }
Write-Host 'Aplikasi berjalan. Untuk berhenti, tutup jendela Backend dan Frontend.'
