# İnce ayarlı GGUF modeliyle llama-server'ı başlatır (demo bilgisayarı, Windows).
#
# Hangi model dosyasının yükleneceği backend/.env içindeki LLAMACPP_MODEL'den
# okunur ve repo kökündeki models/ klasöründe aranır. Backend açılışta aynı
# adı llama-server'a sorup karşılaştırır.
#
# Kullanım (repo kökünden):
#   powershell -ExecutionPolicy Bypass -File backend\scripts\llama_server.ps1
#   ... -Model turkish-gemma-aac-Q4_K_M.gguf     # eski sürümü dene
#   ... -LlamaServer C:\llama\llama-server.exe   # llama-server PATH'te değilse
#
# Eski sürüme kalıcı dönmek için .env'de LLAMACPP_MODEL'i değiştirin; böylece
# backend'in denetimi de eski adı bekler.

param(
    [string]$Model = "",
    [string]$LlamaServer = "llama-server",
    [int]$Port = 8080
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$EnvFile = Join-Path $RepoRoot "backend\.env"

if (-not $Model) {
    if (Test-Path $EnvFile) {
        $line = Get-Content $EnvFile | Where-Object { $_ -match '^\s*LLAMACPP_MODEL\s*=' } | Select-Object -Last 1
        if ($line) { $Model = ($line -split '=', 2)[1].Trim() }
    }
    if (-not $Model) { $Model = "turkish-gemma-aac-v2-Q4_K_M.gguf" }
}

# Tam yol verildiyse olduğu gibi, yalnızca ad verildiyse models\ altında ara.
if ([System.IO.Path]::IsPathRooted($Model)) {
    $ModelPath = $Model
} else {
    $ModelPath = Join-Path $RepoRoot (Join-Path "models" $Model)
}

if (-not (Test-Path $ModelPath)) {
    Write-Host "Model dosyası bulunamadı: $ModelPath" -ForegroundColor Red
    Write-Host "GGUF dosyasını repo kökündeki models\ klasörüne koyun ya da -Model ile tam yolunu verin."
    exit 1
}

Write-Host "llama-server başlatılıyor: $ModelPath (port $Port)"
& $LlamaServer -m $ModelPath -ngl 99 -c 2048 --parallel 5 --port $Port
