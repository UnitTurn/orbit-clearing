$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '../../contract')
try {
    cargo test --locked --lib
    if ($LASTEXITCODE -ne 0) { throw 'Contract tests failed' }
    $out = New-Item -Path './target/reflector-only' -ItemType Directory -Force
    stellar contract build --locked --features reflector --out-dir $out.FullName
    if ($LASTEXITCODE -ne 0) { throw 'V2 build failed' }
    Copy-Item -LiteralPath (Join-Path $out.FullName 'orbit_vault.wasm') -Destination '../wasm/orbit_ref_v2.wasm' -Force
} finally { Pop-Location }
