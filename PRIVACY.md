# SandTimer privacy policy

Published by **askac**. Last updated December 23, 2026.

SandTimer runs on your Windows desktop. It has no sign-in, advertising, analytics, or cloud sync. The publisher receives no timer activity or preferences from the app.

## Local data

SandTimer saves the duration, style, sand color, zoom, alarm sound, mute and pin settings, and window position so they can be restored next time. Both editions use the same plain-text file in your Windows user profile at `%LOCALAPPDATA%\SandTimer\settings.json`. Windows file permissions control access to this file.

The Microsoft Edge WebView2 Runtime renders the interface from files embedded in the executable. It keeps local browser data, including its cache, in profile folders under `%LOCALAPPDATA%\SandTimer\`. If the native edition cannot locate the local application data folder, it uses `%TEMP%\SandTimer\` instead.

You can view or change preferences in **Settings**. To reset them, close all SandTimer windows and remove `settings.json`. To clear the WebView2 profiles as well, remove the SandTimer data folder. These files can remain after you remove the executable.

## Microsoft services

If WebView2 is missing, SandTimer offers to open Microsoft's installer download in your browser. WebView2 handles its own updates and sends required diagnostic data to Microsoft. You can control optional diagnostics in Windows under **Diagnostics & feedback**. See [Data and privacy in WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/data-privacy) and the [Microsoft Privacy Statement](https://privacy.microsoft.com/privacystatement).

## Questions

Contact [askac through the project issue tracker](https://github.com/askac/sandtimer/issues). Issues are public. Please keep personal information out of reports.
