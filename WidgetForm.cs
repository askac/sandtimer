using System.Diagnostics;
using System.Drawing;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;

namespace SandTimer;

public sealed class WidgetForm : Form
{
    private const int LogicalWidth = 340;
    private const int LogicalHeight = 500;

    private const int WsExNoRedirectionBitmap = 0x00200000;
    private const int WmPaint = 0x000F;
    private const int WmEraseBkgnd = 0x0014;
    private const int WmNclButtonDown = 0x00A1;
    private const int HtCaption = 0x0002;
    private const int VkLButton = 0x01;

    private static readonly IntPtr HwndTopMost = new(-1);
    private static readonly IntPtr HwndNoTopMost = new(-2);
    private const uint SwpNoSize = 0x0001;
    private const uint SwpNoMove = 0x0002;
    private const uint SwpNoActivate = 0x0010;

    private const string VirtualHostName = "sandtimer.local";

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private readonly AppSettings _settings;
    private CoreWebView2Environment? _environment;
    private CoreWebView2Controller? _controller;
    private CoreWebView2? _webView;

    [StructLayout(LayoutKind.Sequential)]
    private struct PaintStruct
    {
        public IntPtr hdc;
        public bool fErase;
        public int rcPaint_left;
        public int rcPaint_top;
        public int rcPaint_right;
        public int rcPaint_bottom;
        public bool fRestore;
        public bool fIncUpdate;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 32)]
        public byte[] rgbReserved;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr BeginPaint(IntPtr hWnd, out PaintStruct lpPaint);

    [DllImport("user32.dll")]
    private static extern bool EndPaint(IntPtr hWnd, ref PaintStruct lpPaint);

    [DllImport("user32.dll")]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    private static extern bool PostMessageW(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(
        IntPtr hWnd,
        IntPtr hWndInsertAfter,
        int x,
        int y,
        int cx,
        int cy,
        uint uFlags);

    public WidgetForm()
    {
        _settings = AppSettings.Load();

        Text = "SandTimer";
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = true;

        ApplyScaledSize();
        ApplyInitialPlacement();
        ApplyAlwaysOnTop(_settings.AlwaysOnTop);

        Load += OnFormLoad;
        Resize += OnFormResize;
        DpiChanged += OnFormDpiChanged;
        FormClosing += OnFormClosing;
    }

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams cp = base.CreateParams;
            cp.ExStyle |= WsExNoRedirectionBitmap;
            return cp;
        }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WmEraseBkgnd)
        {
            m.Result = (IntPtr)1;
            return;
        }

        if (m.Msg == WmPaint)
        {
            BeginPaint(Handle, out PaintStruct ps);
            EndPaint(Handle, ref ps);
            m.Result = IntPtr.Zero;
            return;
        }

        base.WndProc(ref m);
    }

    private void ApplyScaledSize()
    {
        double scale = DeviceDpi > 0 ? DeviceDpi / 96.0 : 1.0;
        ClientSize = new Size(
            (int)Math.Round(LogicalWidth * scale),
            (int)Math.Round(LogicalHeight * scale));
    }

    private void ApplyInitialPlacement()
    {
        Rectangle workArea = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1920, 1080);
        int defaultLeft = Math.Max(workArea.Left + 16, workArea.Right - Width - 32);
        int defaultTop = Math.Max(workArea.Top + 16, workArea.Bottom - Height - 32);

        if (_settings.WindowLeft is double savedLeft && _settings.WindowTop is double savedTop)
        {
            Rectangle virtualScreen = SystemInformation.VirtualScreen;
            int left = (int)Math.Round(savedLeft);
            int top = (int)Math.Round(savedTop);

            bool withinBounds =
                left >= virtualScreen.Left - Width + 100 &&
                left <= virtualScreen.Right - 100 &&
                top >= virtualScreen.Top - 20 &&
                top <= virtualScreen.Bottom - 100;

            if (withinBounds)
            {
                Location = new Point(left, top);
                return;
            }
        }

        Location = new Point(defaultLeft, defaultTop);
    }

    private void ApplyAlwaysOnTop(bool enabled)
    {
        TopMost = enabled;
        if (IsHandleCreated)
        {
            SetWindowPos(
                Handle,
                enabled ? HwndTopMost : HwndNoTopMost,
                0, 0, 0, 0,
                SwpNoMove | SwpNoSize | SwpNoActivate);
        }
    }

    private async void OnFormLoad(object? sender, EventArgs e)
    {
        ApplyAlwaysOnTop(_settings.AlwaysOnTop);

        try
        {
            string baseDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "SandTimer");
            string userDataFolder = Path.Combine(baseDataDir, "WebView2Data");

            _environment = await CoreWebView2Environment.CreateAsync(
                browserExecutableFolder: null,
                userDataFolder: userDataFolder);

            try
            {
                _controller = await _environment.CreateCoreWebView2ControllerAsync(Handle);
            }
            catch (COMException comEx) when (comEx.HResult == unchecked((int)0x800700AA))
            {
                string fallbackFolder = Path.Combine(baseDataDir, $"WebView2Data_{Environment.ProcessId}");
                _environment = await CoreWebView2Environment.CreateAsync(
                    browserExecutableFolder: null,
                    userDataFolder: fallbackFolder);
                _controller = await _environment.CreateCoreWebView2ControllerAsync(Handle);
            }

            _controller.DefaultBackgroundColor = Color.Transparent;
            _controller.Bounds = ClientRectangle;
            _controller.IsVisible = true;

            _webView = _controller.CoreWebView2;
            _webView.Settings.AreDefaultContextMenusEnabled = false;
            _webView.Settings.AreDevToolsEnabled = false;
            _webView.Settings.IsStatusBarEnabled = false;
            _webView.Settings.IsZoomControlEnabled = false;
            _webView.Settings.IsPinchZoomEnabled = false;

            _webView.AddWebResourceRequestedFilter(
                $"https://{VirtualHostName}/*",
                CoreWebView2WebResourceContext.All);
            _webView.WebResourceRequested += OnWebResourceRequested;
            _webView.WebMessageReceived += OnWebMessageReceived;
            _webView.Navigate($"https://{VirtualHostName}/index.html");
        }
        catch (WebView2RuntimeNotFoundException)
        {
            PromptWebView2Installation();
            Close();
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                $"Failed to initialize WebView2 runtime:\n{ex.Message}",
                "SandTimer Error",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
            Close();
        }
    }

    private static void PromptWebView2Installation()
    {
        const string WebView2DownloadUrl = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
        DialogResult choice = MessageBox.Show(
            "Microsoft Edge WebView2 Runtime is required to display the 3D Hourglass.\n\nWould you like to open the official Microsoft download page to install it now?",
            "Missing Runtime - SandTimer",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Information);

        if (choice == DialogResult.Yes)
        {
            try
            {
                Process.Start(new ProcessStartInfo(WebView2DownloadUrl)
                {
                    UseShellExecute = true
                });
            }
            catch
            {
                // Ignore browser launch errors.
            }
        }
    }

    private void OnWebResourceRequested(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        if (_environment is null)
        {
            return;
        }

        if (!Uri.TryCreate(e.Request.Uri, UriKind.Absolute, out Uri? uri) ||
            !string.Equals(uri.Host, VirtualHostName, StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        string relativePath = uri.AbsolutePath.TrimStart('/');
        if (string.IsNullOrEmpty(relativePath))
        {
            relativePath = "index.html";
        }

        string resourceName = $"SandTimer.wwwroot.{relativePath.Replace('/', '.')}";
        using Stream? resourceStream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resourceName);
        if (resourceStream is null)
        {
            e.Response = _environment.CreateWebResourceResponse(
                Stream.Null,
                404,
                "Not Found",
                "Content-Type: text/plain; charset=utf-8");
            return;
        }

        MemoryStream buffer = new((int)resourceStream.Length);
        resourceStream.CopyTo(buffer);
        buffer.Position = 0;

        string contentType = Path.GetExtension(relativePath).ToLowerInvariant() switch
        {
            ".html" => "text/html; charset=utf-8",
            ".css" => "text/css; charset=utf-8",
            ".js" => "text/javascript; charset=utf-8",
            ".json" => "application/json; charset=utf-8",
            ".svg" => "image/svg+xml",
            ".png" => "image/png",
            _ => "application/octet-stream"
        };

        e.Response = _environment.CreateWebResourceResponse(
            buffer,
            200,
            "OK",
            $"Content-Type: {contentType}");
    }

    private void OnFormResize(object? sender, EventArgs e)
    {
        if (_controller is not null && WindowState != FormWindowState.Minimized)
        {
            _controller.Bounds = ClientRectangle;
        }
    }

    private void OnFormDpiChanged(object? sender, DpiChangedEventArgs e)
    {
        ApplyScaledSize();
        if (_controller is not null)
        {
            _controller.Bounds = ClientRectangle;
        }
    }

    private void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        ClientMessage? message;
        try
        {
            message = JsonSerializer.Deserialize<ClientMessage>(e.WebMessageAsJson, JsonOptions);
        }
        catch
        {
            return;
        }

        if (message is null || string.IsNullOrEmpty(message.Type))
        {
            return;
        }

        switch (message.Type)
        {
            case ClientMessageTypes.Ready:
                SendStateToClient(HostMessageTypes.InitState);
                break;

            case ClientMessageTypes.DragWindow:
                StartNativeWindowDrag();
                break;

            case ClientMessageTypes.UpdateSettings:
                if (message.Settings is not null)
                {
                    ApplySettingsPatch(message.Settings);
                }
                break;

            case ClientMessageTypes.CloseApp:
                Close();
                break;
        }
    }

    private void ApplySettingsPatch(SettingsPatch patch)
    {
        if (patch.StyleId is not null)
        {
            _settings.StyleId = patch.StyleId;
        }

        if (patch.SandColor is not null)
        {
            _settings.SandColor = patch.SandColor;
        }

        if (patch.DurationSeconds is int duration)
        {
            _settings.DurationSeconds = duration;
        }

        if (patch.AlwaysOnTop is bool alwaysOnTop)
        {
            _settings.AlwaysOnTop = alwaysOnTop;
        }

        if (patch.SoundId is not null)
        {
            _settings.SoundId = patch.SoundId;
        }

        if (patch.Muted is bool muted)
        {
            _settings.Muted = muted;
        }

        if (patch.ZoomScale is double zoomScale)
        {
            _settings.ZoomScale = zoomScale;
        }

        AppSettings.Sanitize(_settings);
        ApplyAlwaysOnTop(_settings.AlwaysOnTop);
        SaveWindowPositionAndSettings();
        SendStateToClient(HostMessageTypes.SettingsUpdated);
    }

    private void SendStateToClient(string messageType)
    {
        if (_webView is null)
        {
            return;
        }

        HostStateMessage response = new()
        {
            Type = messageType,
            Settings = _settings
        };

        string json = JsonSerializer.Serialize(response, JsonOptions);
        _webView.PostWebMessageAsJson(json);
    }

    private void StartNativeWindowDrag()
    {
        if ((GetAsyncKeyState(VkLButton) & 0x8000) == 0)
        {
            return;
        }

        ReleaseCapture();
        if (IsHandleCreated)
        {
            PostMessageW(Handle, WmNclButtonDown, (IntPtr)HtCaption, IntPtr.Zero);
        }
    }

    private void OnFormClosing(object? sender, FormClosingEventArgs e)
    {
        SaveWindowPositionAndSettings();
        _controller?.Close();
        _controller = null;
        _webView = null;
    }

    private void SaveWindowPositionAndSettings()
    {
        if (WindowState == FormWindowState.Normal)
        {
            _settings.WindowLeft = Left;
            _settings.WindowTop = Top;
        }

        _settings.Save();
    }
}
