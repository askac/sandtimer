@echo off
setlocal EnableExtensions

set "REPO_ROOT=%~dp0"
if "%REPO_ROOT:~-1%"=="\" set "REPO_ROOT=%REPO_ROOT:~0,-1%"

set "TARGET=%~1"
if "%TARGET%"=="" set "TARGET=all"

if /I "%TARGET%"=="all" goto :build_dotnet
if /I "%TARGET%"=="dotnet" goto :build_dotnet
if /I "%TARGET%"=="mini" goto :build_mini

echo Usage: build.bat [all ^| mini ^| dotnet]
exit /b 1

:build_dotnet
echo [SandTimer] Publishing .NET 8 single-file executable...
pushd "%REPO_ROOT%"
dotnet publish -c Release -o "%REPO_ROOT%\publish"
if errorlevel 1 (
    popd
    echo [ERROR] .NET publish failed.
    exit /b 1
)
popd
if /I "%TARGET%"=="dotnet" goto :summary

:build_mini
echo [SandTimer] Building native Win32 C++ minimal executable...
powershell -NoProfile -ExecutionPolicy Bypass -File "%REPO_ROOT%\native\build.ps1"
if errorlevel 1 (
    echo [ERROR] Native C++ build failed.
    exit /b 1
)

:summary
echo.
echo [SandTimer] Build succeeded. Output files in "%REPO_ROOT%\publish":
dir /B "%REPO_ROOT%\publish\*.exe"
exit /b 0
