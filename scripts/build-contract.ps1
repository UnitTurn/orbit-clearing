$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '../contract')
try {
    New-Item -ItemType Directory -Path '../wasm' -Force | Out-Null
    cargo test --locked --lib
    if ($LASTEXITCODE -ne 0) {throw 'Contract tests failed'}
    rustc browser.rs --edition 2021 --crate-type cdylib --target wasm32v1-none -C opt-level=s -C overflow-checks=yes -C panic=abort -C strip=symbols -o ../wasm/settlement.wasm
    if ($LASTEXITCODE -ne 0) {throw 'Kernel build failed'}
    stellar contract build --locked --out-dir ../wasm
    if ($LASTEXITCODE -ne 0) {throw 'Contract build failed'}
} finally {
    Pop-Location
}
