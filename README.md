# SandTimer

A lightweight, frameless transparent 3D hourglass desktop widget for Windows built with .NET 8 and WebView2 (DirectComposition + WebGL2 + WebAudio).

## Features

- **3D WebGL2 Hourglass Rendering**: Custom lathe and faceted crystal geometry with two-pass dielectric alpha blending, volumetric upper/lower sand simulation, falling sand stream, 3D sand particles, and smooth 180-degree flip animation.
- **4 Selectable 3D Styles**: Switch instantly between `Classic` (turned brass pillars), `Frameless` (minimalist Nordic tulip monolith), `Diamond` (octagonal cut-crystal facets), and `Celestial` (twin spheres with armillary meridian & equatorial rings).
- **Wide Size / Zoom Range (`12%` – `135%`)**: Shrink down to a tiny corner desktop ornament or zoom in via either the Settings slider or mouse scroll wheel.
- **Frameless Transparent Desktop Widget**: Uses Win32 `WS_EX_NOREDIRECTIONBITMAP` with `CoreWebView2Controller` DirectComposition transparency so only the 3D hourglass floats over the desktop when idle.
- **Sand Color Customization**: 7 curated color swatches plus a full custom color picker.
- **Flexible Timer Duration**: Quick preset buttons (`1m` to `25m`) and custom `min` / `sec` inputs.
- **Always on Top**: Instant pin toggle in both the hover toolbar and settings popover.
- **Selectable Alarm Sounds & Mute**: Procedural WebAudio chimes (`Crystal Bell`, `Zen Bowl`, `Soft Marimba`, `Digital Beep`) with sound preview and mute toggle.
- **Persistent Settings**: Automatically saves preferences and window placement in `%LOCALAPPDATA%\SandTimer\settings.json`.

## Requirements

- Windows 10 / 11 (x64)
- Microsoft Edge WebView2 Runtime (pre-installed on modern Windows 10/11; if missing, the app prompts to open the official Microsoft installer)
- `.NET 8.0 Desktop Runtime` (only required for `SandTimer.exe`; if missing, Windows automatically prompts to download it. `SandTimer-mini.exe` requires no `.NET` runtime)

## Build & Run

Use `build.bat` to build both standalone single-file executables (`publish\SandTimer.exe` and `publish\SandTimer-mini.exe`), or specify `mini` / `dotnet`:

```bat
build.bat
build.bat mini
build.bat dotnet
```

For local development with `.NET 8`:

```powershell
dotnet build
dotnet run
```

## Controls

- **Hover**: Reveals the floating quick-action bar (`Move`, `Start/Pause`, `Flip/Reset`, `Always on Top`, `Mute`, `Settings`, `Close`).
- **Left-click Hourglass**: Toggles the settings popover.
- **Left-drag**: Moves the widget anywhere on screen.
- **Right-drag (or `Shift` + Left-drag)**: Orbits the 3D camera around the hourglass.
- **Mouse Wheel**: Zooms the 3D camera in/out.
- **`Space` / `Esc`**: Toggles Start/Pause or closes the settings popover.
