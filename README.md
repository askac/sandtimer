# SandTimer

A 3D hourglass timer for Windows. Pin it above your work, watch the sand fall, and flip it to start another countdown.

[Download SandTimer Mini for Windows x64](https://github.com/askac/sandtimer/releases/latest/download/SandTimer-mini.exe) · [All releases](https://github.com/askac/sandtimer/releases)

![SandTimer in the Classic style with gold sand, the toolbar, and 15 minutes 15 seconds remaining](docs/sandtimer.png)

## Get started

Download one executable and run it. Both editions have the same controls, four hourglass styles, custom sand colors, and four alarm sounds. They share your preferences and window position.

| Edition | Requirements |
| --- | --- |
| [SandTimer-mini.exe](https://github.com/askac/sandtimer/releases/latest/download/SandTimer-mini.exe) | Native Win32 build. No .NET runtime required. |
| [SandTimer.exe](https://github.com/askac/sandtimer/releases/latest/download/SandTimer.exe) | WinForms build. Requires the [x64 .NET 10 Desktop Runtime](https://dotnet.microsoft.com/en-us/download/dotnet/10.0). |

Both editions need Windows 10 or 11 (x64) and [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download-section) with WebGL 2 enabled.

## Use the timer

The first countdown starts at five minutes. Click the hourglass, the time, or the gear to open **Settings**. Choose a preset or enter minutes and seconds and press **Set**. Changing the duration immediately starts a new countdown.

| Action | Control |
| --- | --- |
| Show the toolbar | Hover over the widget |
| Pause or resume | Press **Space** or click the play/pause button |
| Restart the countdown | Click **Flip & Reset** |
| Move the widget | Drag the hourglass or the toolbar handle |
| Rotate the view | Right-drag or hold **Shift** while dragging |
| Zoom in or out | Scroll over the hourglass or use the size slider |
| Pin the widget or mute the alarm | Use the pin or speaker button |
| Close settings | Press **Esc** or click **Done** |

## Build on Windows

Use the [.NET 10 SDK](https://dotnet.microsoft.com/en-us/download/dotnet/10.0) for the WinForms edition and NuGet restore. For Mini, install Visual Studio 2022 or Build Tools with **Desktop development with C++** and a Windows SDK.

Run `build.bat` to build both executables in `publish\`. Use `build.bat mini` or `build.bat dotnet` to build just one. Both embed the files in `wwwroot`. For WinForms development, run `dotnet run`.

## License and privacy

You can use SandTimer at home or at work, modify it, and share it for free with the required notices. Selling copies, charging for access, or bundling it into a paid product requires written permission from **askac**. See the [license](LICENSE).

SandTimer saves preferences in `%LOCALAPPDATA%\SandTimer\settings.json`. See the [privacy policy](PRIVACY.md) and [third-party notices](THIRD-PARTY-NOTICES.txt).

AI tools assisted development. The app renders the hourglass locally with WebGL 2 and synthesizes alarms with Web Audio. It runs without an AI model or account.
