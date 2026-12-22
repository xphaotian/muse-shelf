# Compile a test entry point only. No WebView, network, personal profile or tray.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$scratch = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('muse-start-' + [guid]::NewGuid().ToString('N')))
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$files = @('Shelf.cs','Visual.cs','Window.cs','DesktopSession.cs','LocalService.cs','Startup.cs','ReaderPass.cs','Reader.cs','Recovery.cs') |
    ForEach-Object { Join-Path $root "desktop\$_" }
$files += @((Join-Path $PSScriptRoot 'StartupChecks.cs'),(Join-Path $PSScriptRoot 'StartupReplay.cs'))
Push-Location -LiteralPath $scratch.FullName
try {
    New-Item -ItemType Directory -Path qa | Out-Null
    $refs = @('/r:System.Web.Extensions.dll')
    foreach ($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll') {
        Copy-Item -LiteralPath (Join-Path (Join-Path $root 'runtime') $dll) -Destination $scratch.FullName
        $refs += "/r:$dll"
    }
    foreach ($symbol in 'MUSE_SHELF','MUSE_VISUAL') {
        & $compiler /nologo /codepage:65001 /target:exe /platform:x64 /main:Checks "/define:$symbol" "/out:$symbol.exe" @refs @files
        if ($LASTEXITCODE) { throw "Compile failed: $symbol" }
        & (Join-Path $scratch.FullName "$symbol.exe")
        if ($LASTEXITCODE) { throw "Startup checks failed: $symbol" }
    }
    if ($env:MUSE_TEST_RENDER -eq '1') { Write-Output $scratch.FullName }
} finally {
    Pop-Location
    if ($env:MUSE_TEST_RENDER -ne '1' -and $scratch.Parent.FullName -eq (Get-Item -LiteralPath ([IO.Path]::GetTempPath())).FullName.TrimEnd('\') -and $scratch.Name -match '^muse-start-[0-9a-f]{32}$') {
        Remove-Item -LiteralPath $scratch.FullName -Recurse -Force
    }
}
