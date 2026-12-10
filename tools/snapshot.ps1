# 给项目拍一个快照：把除 _snapshots 外的所有内容压进 _snapshots/，只保留最近 20 份。
# 用法：powershell -ExecutionPolicy Bypass -File tools/snapshot.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root "_snapshots"
New-Item -ItemType Directory -Force -Path $out | Out-Null

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$zip = Join-Path $out "zhushi-$stamp.zip"

$items = Get-ChildItem -Path $root -Force | Where-Object { $_.Name -ne "_snapshots" -and $_.Name -ne "node_modules" }
Compress-Archive -Path $items.FullName -DestinationPath $zip -CompressionLevel Optimal

# 只留最近 20 份
Get-ChildItem -Path $out -Filter "zhushi-*.zip" | Sort-Object LastWriteTime -Descending | Select-Object -Skip 20 | Remove-Item -Force

$size = (Get-Item $zip).Length / 1MB
Write-Host ("快照: {0}  ({1:N2} MB)" -f $zip, $size)
