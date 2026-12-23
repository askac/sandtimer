$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$nativeDir = $PSScriptRoot
$buildDir = Join-Path $nativeDir 'build'
$publishDir = Join-Path $repoRoot 'publish'

New-Item -ItemType Directory -Force -Path $buildDir | Out-Null
New-Item -ItemType Directory -Force -Path $publishDir | Out-Null

$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
if (-not (Test-Path $vswhere)) {
    throw "vswhere.exe not found. Visual Studio C++ build tools are required."
}

$vsPath = & $vswhere -latest -property installationPath
$vcvars = Join-Path $vsPath 'VC\Auxiliary\Build\vcvars64.bat'
if (-not (Test-Path $vcvars)) {
    throw "vcvars64.bat not found under $vsPath"
}

$wv2Root = Get-ChildItem "$env:USERPROFILE\.nuget\packages\microsoft.web.webview2" -Directory -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending |
    Select-Object -First 1 -ExpandProperty FullName

if (-not $wv2Root) {
    Push-Location $repoRoot
    dotnet restore
    Pop-Location
    $wv2Root = Get-ChildItem "$env:USERPROFILE\.nuget\packages\microsoft.web.webview2" -Directory |
        Sort-Object Name -Descending |
        Select-Object -First 1 -ExpandProperty FullName
}

$wv2Include = Join-Path $wv2Root 'build\native\include'
$wv2Lib = Join-Path $wv2Root 'build\native\x64\WebView2LoaderStatic.lib'
$outExe = Join-Path $publishDir 'SandTimer-mini.exe'
$resFile = Join-Path $buildDir 'resources.res'
$objFile = Join-Path $buildDir 'main.obj'

$cmdScript = @"
call "$vcvars" >nul
if errorlevel 1 exit /b 1
pushd "$nativeDir"
rc.exe /nologo /fo "$resFile" resources.rc
if errorlevel 1 exit /b 1
cl.exe /nologo /std:c++17 /O1 /Os /MT /EHsc /GL /Gy /utf-8 /I"$wv2Include" /Fo"$objFile" /Fe"$outExe" main.cpp "$resFile" "$wv2Lib" user32.lib gdi32.lib shell32.lib shlwapi.lib ole32.lib advapi32.lib version.lib /link /LTCG /OPT:REF /OPT:ICF /SUBSYSTEM:WINDOWS
exit /b %errorlevel%
"@

$cmdFile = Join-Path $buildDir 'compile.cmd'
Set-Content -Path $cmdFile -Value $cmdScript -Encoding ASCII
& cmd.exe /c "`"$cmdFile`""
if ($LASTEXITCODE -ne 0) {
    throw "Native compilation failed with exit code $LASTEXITCODE"
}

Get-Item $outExe | Select-Object FullName, @{N='SizeKB';E={[math]::Round($_.Length / 1KB, 1)}}
