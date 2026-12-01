$ErrorActionPreference = 'Stop'

if (-not (Get-Command mkcert -ErrorAction SilentlyContinue)) {
    throw 'mkcert is not installed. Install it with: winget install --id FiloSottile.mkcert'
}

$tlsDirectory = Join-Path (Split-Path $PSScriptRoot -Parent) '.local\tls'
$certificatePath = Join-Path $tlsDirectory 'localhost.pem'
$keyPath = Join-Path $tlsDirectory 'localhost-key.pem'

New-Item -ItemType Directory -Force -Path $tlsDirectory | Out-Null
if ((Test-Path $certificatePath) -or (Test-Path $keyPath)) {
    throw "A localhost certificate or key already exists in $tlsDirectory. Review or remove those specific files before regenerating."
}

& mkcert -install
if ($LASTEXITCODE -ne 0) {
    throw 'mkcert could not install its local certificate authority.'
}

& mkcert -cert-file $certificatePath -key-file $keyPath localhost 127.0.0.1 ::1
if ($LASTEXITCODE -ne 0) {
    throw 'mkcert failed to generate the localhost certificate.'
}

Write-Output "Local HTTPS certificate created in $tlsDirectory"
