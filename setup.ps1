# Menyiapkan aplikasi di laptop baru. Butuh internet; cukup dijalankan sekali.
#
#   powershell -ExecutionPolicy Bypass -File setup.ps1
#
# Aman dijalankan ulang, misalnya setelah mengambil versi terbaru.
$ErrorActionPreference = 'Stop'
$backend = Join-Path $PSScriptRoot 'backend'
$frontend = Join-Path $PSScriptRoot 'frontend'
$venvPython = Join-Path $backend '.venv\Scripts\python.exe'

function Stop-Setup($message) {
    Write-Host "`nGAGAL: $message" -ForegroundColor Red
    exit 1
}

function Write-Step($message) { Write-Host "`n== $message" -ForegroundColor Cyan }

# Versi Python dari sebuah perintah, atau $null bila tidak bisa dijalankan.
function Get-PythonVersion($command, $arguments) {
    if (-not (Get-Command $command -ErrorAction SilentlyContinue)) { return $null }
    # Lewat cmd, karena PowerShell 5.1 menganggap pesan di stderr sebagai error.
    $code = 'import sys; print(*sys.version_info[:2], sys.maxsize > 2**32, sep=chr(46))'
    $output = cmd /c "`"$command`" $arguments -c `"$code`" 2>nul"
    if ($LASTEXITCODE -eq 0 -and "$output" -match '^(\d+)\.(\d+)\.True$') {
        return [version]"$($Matches[1]).$($Matches[2])"
    }
    return $null
}

Write-Step 'Memeriksa Python dan Node'
# 3.13 didahulukan karena dipakai saat pengujian. Python bawaan dicoba terakhir.
$python = $null
foreach ($candidate in @('py', '-3.13'), @('py', '-3.12'), @('py', '-3.11'), @('python', '')) {
    $version = Get-PythonVersion $candidate[0] $candidate[1]
    if ($version -and $version -ge [version]'3.11') { $python = $candidate; break }
}
if (-not $python) {
    Stop-Setup 'Python 3.11 atau lebih baru (64-bit) tidak ditemukan. Pasang Python 3.13 dari https://www.python.org/downloads/ dan centang "Add python.exe to PATH", lalu buka terminal baru.'
}
Write-Host "Python $version"

$nodeVersion = $null
if (Get-Command node -ErrorAction SilentlyContinue) {
    $nodeVersion = [version]((node --version) -replace '^v|-.*$', '')
}
$nodeIsSupported = $nodeVersion -and (
    ($nodeVersion.Major -eq 20 -and $nodeVersion -ge [version]'20.19') -or
    $nodeVersion -ge [version]'22.12'
)
if (-not $nodeIsSupported) {
    $found = if ($nodeVersion) { "Node $nodeVersion terlalu lama" } else { 'Node.js tidak ditemukan' }
    Stop-Setup "$found. Pasang Node 22 LTS (minimal 22.12) dari https://nodejs.org, lalu buka terminal baru."
}
Write-Host "Node $nodeVersion"

foreach ($port in 8000, 5173) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        Stop-Setup "Port $port sedang dipakai. Tutup dulu jendela Backend dan Frontend, karena filenya akan diganti."
    }
}

Write-Step 'Memasang paket backend'
if (-not (Get-PythonVersion $venvPython '')) {
    # --clear: folder .venv yang disalin dari laptop lain tidak bisa dipakai.
    $venvArguments = @($python[1], '-m', 'venv', '--clear', (Join-Path $backend '.venv')) | Where-Object { $_ }
    & $python[0] $venvArguments
    if ($LASTEXITCODE) { Stop-Setup 'Virtual environment tidak bisa dibuat.' }
}
& $venvPython -m pip install --disable-pip-version-check --quiet `
    -r (Join-Path $backend 'requirements.txt') -c (Join-Path $backend 'constraints.txt')
if ($LASTEXITCODE) { Stop-Setup 'Paket Python tidak bisa dipasang. Periksa koneksi internet, lalu jalankan lagi setup.ps1.' }
Write-Host 'Paket backend terpasang.'

Write-Step 'Memasang paket frontend'
Push-Location $frontend
try {
    # npm.cmd, karena npm.ps1 diblokir di laptop yang melarang skrip PowerShell.
    npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE) { Stop-Setup 'Paket frontend tidak bisa dipasang. Periksa koneksi internet, lalu jalankan lagi setup.ps1.' }
} finally { Pop-Location }

Write-Step 'Memeriksa hasilnya'
Push-Location $backend
try {
    & $venvPython -c 'import app.main, pm4py'
    if ($LASTEXITCODE) { Stop-Setup 'Backend tidak bisa dimuat. Lihat pesan di atas.' }
} finally { Pop-Location }
Push-Location $frontend
try {
    npm.cmd run build --silent
    if ($LASTEXITCODE) { Stop-Setup 'Frontend tidak bisa dibuat. Lihat pesan di atas.' }
} finally { Pop-Location }

Write-Host "`nInstalasi selesai." -ForegroundColor Green
if (-not (Test-Path (Join-Path $backend 'data\Insurance_claims_event_log.csv'))) {
    Write-Host 'Dataset asuransi belum ada, karena tidak ikut di repo. Salin Insurance_claims_event_log.csv ke folder backend\data.' -ForegroundColor Yellow
}
Write-Host 'Jalankan: powershell -ExecutionPolicy Bypass -File start-demo.ps1'
