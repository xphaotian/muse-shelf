[CmdletBinding()]
param(
    [switch]$Visual,
    [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    $OutputDirectory = Split-Path -Parent $PSScriptRoot
}
$output = (Resolve-Path -LiteralPath $OutputDirectory).Path
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $sources = @('desktop\Shelf.cs', 'desktop\Window.cs', 'desktop\DesktopSession.cs',
                 'desktop\LocalService.cs', 'desktop\Startup.cs', 'desktop\ReaderPass.cs', 'desktop\Reader.cs', 'desktop\Recovery.cs')
    $buildFlags = @()
    $name = '灵感收藏馆.exe'
    if ($Visual) {
        $name = '灵感素材馆.exe'
        $buildFlags += '/define:MUSE_VISUAL'
        $sources += 'desktop\Visual.cs'
    }
    $exe = Join-Path $output $name
    & "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /codepage:65001 /target:winexe /optimize+ /platform:x64 "/out:$exe" '/win32icon:desktop\flame.ico' /r:System.Web.Extensions.dll /r:runtime\Microsoft.Web.WebView2.Core.dll /r:runtime\Microsoft.Web.WebView2.WinForms.dll @buildFlags @sources
    if ($LASTEXITCODE) { throw '编译失败' }
    if ($Visual) {
        $config = if (Test-Path -LiteralPath '灵感收藏馆.exe.config') { '灵感收藏馆.exe.config' } else { '灵感素材馆.exe.config' }
        if ((Resolve-Path -LiteralPath $config).Path -ne "$exe.config") {
            Copy-Item -LiteralPath $config -Destination "$exe.config"
        }
    }
} finally {
    Pop-Location
}
