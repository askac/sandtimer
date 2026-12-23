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

$vsPath = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $vsPath) {
    throw "Visual Studio C++ x64 build tools not found."
}
$vcvars = Join-Path $vsPath 'VC\Auxiliary\Build\vcvars64.bat'
if (-not (Test-Path $vcvars)) {
    throw "vcvars64.bat not found under $vsPath"
}

$projectPath = Join-Path $repoRoot 'SandTimer.csproj'
[xml]$project = Get-Content -Raw -LiteralPath $projectPath
$version = $project.SelectSingleNode('/Project/PropertyGroup/Version').InnerText
$wv2Version = $project.SelectSingleNode('/Project/ItemGroup/PackageReference[@Include="Microsoft.Web.WebView2"]').Version
if (-not $version -or -not $wv2Version) {
    throw "SandTimer and WebView2 versions are required in $projectPath."
}
$packages = $env:NUGET_PACKAGES
if (-not $packages) {
    $packages = Join-Path $env:USERPROFILE '.nuget\packages'
}
$wv2Root = Join-Path $packages "microsoft.web.webview2\$wv2Version"
if (-not (Test-Path -LiteralPath $wv2Root)) {
    & dotnet restore $projectPath --packages $packages
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to restore WebView2 $wv2Version."
    }
}

$wv2Include = Join-Path $wv2Root 'build\native\include'
$wv2Lib = Join-Path $wv2Root 'build\native\x64\WebView2LoaderStatic.lib'
if (-not (Test-Path -LiteralPath "$wv2Include\WebView2.h") -or -not (Test-Path -LiteralPath $wv2Lib)) {
    throw "WebView2 headers or x64 loader missing under $wv2Root."
}
$outExe = Join-Path $publishDir 'SandTimer-mini.exe'
$resFile = Join-Path $buildDir 'resources.res'
$objFile = Join-Path $buildDir 'main.obj'

@"
#define SANDTIMER_VERSION "$version"
#define SANDTIMER_FILE_VERSION $($version.Replace('.', ',')),0
"@ | Set-Content -Path (Join-Path $buildDir 'version.h') -Encoding ASCII

$cmdScript = @"
@echo off
call "$vcvars" >nul
if errorlevel 1 exit /b 1
pushd "$nativeDir"
if errorlevel 1 exit /b 1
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
