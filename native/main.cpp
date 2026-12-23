#define _WIN32_WINNT 0x0A00
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX

#include <windows.h>
#include <objbase.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <wrl/client.h>
#include <wrl/event.h>
#include "WebView2.h"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <map>
#include <optional>
#include <sstream>
#include <string>

using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;

namespace {

constexpr int kLogicalWidth = 340;
constexpr int kLogicalHeight = 500;
constexpr wchar_t kWindowClassName[] = L"SandTimerNativeWidgetWindow";
constexpr wchar_t kWindowTitle[] = L"SandTimer";

constexpr int kResIndexHtml = 101;
constexpr int kResStylesCss = 102;
constexpr int kResAppJs = 103;
constexpr int kResRendererJs = 104;
constexpr int kResAudioJs = 105;

// Minimal structured RFC-8259 JSON parser for flat/nested settings objects
struct JsonValue {
    enum class Kind { Null, Bool, Number, String, Object };
    Kind kind = Kind::Null;
    bool boolVal = false;
    double numVal = 0.0;
    std::string strVal;
    std::map<std::string, JsonValue> objVal;

    const JsonValue* get(const char* key) const {
        if (kind != Kind::Object) return nullptr;
        auto it = objVal.find(key);
        return it != objVal.end() ? &it->second : nullptr;
    }
};

class JsonParser {
public:
    explicit JsonParser(const std::string& src) : src_(src), pos_(0) {}

    std::optional<JsonValue> parse() {
        skipWs();
        auto val = parseValue();
        skipWs();
        if (!val || pos_ != src_.size()) return std::nullopt;
        return val;
    }

private:
    const std::string& src_;
    size_t pos_;

    void skipWs() {
        while (pos_ < src_.size() && std::isspace(static_cast<unsigned char>(src_[pos_]))) {
            ++pos_;
        }
    }

    bool consume(char expected) {
        skipWs();
        if (pos_ < src_.size() && src_[pos_] == expected) {
            ++pos_;
            return true;
        }
        return false;
    }

    std::optional<JsonValue> parseValue() {
        skipWs();
        if (pos_ >= src_.size()) return std::nullopt;
        char c = src_[pos_];
        if (c == '{') return parseObject();
        if (c == '"') {
            auto s = parseString();
            if (!s) return std::nullopt;
            JsonValue v;
            v.kind = JsonValue::Kind::String;
            v.strVal = std::move(*s);
            return v;
        }
        if (c == 't' && src_.compare(pos_, 4, "true") == 0) {
            pos_ += 4;
            JsonValue v;
            v.kind = JsonValue::Kind::Bool;
            v.boolVal = true;
            return v;
        }
        if (c == 'f' && src_.compare(pos_, 5, "false") == 0) {
            pos_ += 5;
            JsonValue v;
            v.kind = JsonValue::Kind::Bool;
            v.boolVal = false;
            return v;
        }
        if (c == 'n' && src_.compare(pos_, 4, "null") == 0) {
            pos_ += 4;
            return JsonValue{};
        }
        if (c == '-' || std::isdigit(static_cast<unsigned char>(c))) {
            return parseNumber();
        }
        return std::nullopt;
    }

    std::optional<std::string> parseString() {
        if (!consume('"')) return std::nullopt;
        std::string out;
        while (pos_ < src_.size()) {
            char c = src_[pos_++];
            if (c == '"') return out;
            if (c == '\\') {
                if (pos_ >= src_.size()) return std::nullopt;
                char esc = src_[pos_++];
                switch (esc) {
                    case '"': out.push_back('"'); break;
                    case '\\': out.push_back('\\'); break;
                    case '/': out.push_back('/'); break;
                    case 'b': out.push_back('\b'); break;
                    case 'f': out.push_back('\f'); break;
                    case 'n': out.push_back('\n'); break;
                    case 'r': out.push_back('\r'); break;
                    case 't': out.push_back('\t'); break;
                    default: out.push_back(esc); break;
                }
            } else {
                out.push_back(c);
            }
        }
        return std::nullopt;
    }

    std::optional<JsonValue> parseNumber() {
        const char* start = src_.c_str() + pos_;
        char* endPtr = nullptr;
        double val = std::strtod(start, &endPtr);
        if (endPtr == start) return std::nullopt;
        pos_ = static_cast<size_t>(endPtr - src_.c_str());
        JsonValue v;
        v.kind = JsonValue::Kind::Number;
        v.numVal = val;
        return v;
    }

    std::optional<JsonValue> parseObject() {
        if (!consume('{')) return std::nullopt;
        JsonValue obj;
        obj.kind = JsonValue::Kind::Object;
        skipWs();
        if (consume('}')) return obj;

        while (true) {
            skipWs();
            auto key = parseString();
            if (!key || !consume(':')) return std::nullopt;
            auto val = parseValue();
            if (!val) return std::nullopt;
            obj.objVal[std::move(*key)] = std::move(*val);
            skipWs();
            if (consume('}')) return obj;
            if (!consume(',')) return std::nullopt;
        }
    }
};

std::string WideToUtf8(const std::wstring& w) {
    if (w.empty()) return {};
    int len = WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr);
    std::string out(len, '\0');
    WideCharToMultiByte(CP_UTF8, 0, w.data(), static_cast<int>(w.size()), out.data(), len, nullptr, nullptr);
    return out;
}

std::wstring Utf8ToWide(const std::string& s) {
    if (s.empty()) return {};
    int len = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
    std::wstring out(len, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), out.data(), len);
    return out;
}

std::string EscapeJsonString(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 4);
    for (char c : s) {
        if (c == '"') out += "\\\"";
        else if (c == '\\') out += "\\\\";
        else out.push_back(c);
    }
    return out;
}

bool IsValidHexColor(const std::string& s) {
    if (s.size() != 7 || s[0] != '#') return false;
    for (size_t i = 1; i < 7; ++i) {
        if (!std::isxdigit(static_cast<unsigned char>(s[i]))) return false;
    }
    return true;
}

bool IsValidSoundId(const std::string& s) {
    return s == "crystal_bell" || s == "zen_bowl" || s == "soft_marimba" || s == "digital_beep";
}

bool IsValidStyleId(const std::string& s) {
    return s == "classic" || s == "frameless" || s == "diamond" || s == "celestial";
}

struct AppSettings {
    std::string styleId = "classic";
    std::string sandColor = "#E6B450";
    int durationSeconds = 300;
    bool alwaysOnTop = true;
    std::string soundId = "crystal_bell";
    bool muted = false;
    double zoomScale = 1.0;
    std::optional<int> windowLeft;
    std::optional<int> windowTop;

    void sanitize() {
        if (!IsValidStyleId(styleId)) styleId = "classic";
        if (!IsValidHexColor(sandColor)) sandColor = "#E6B450";
        durationSeconds = std::clamp(durationSeconds, 5, 59999);
        if (!IsValidSoundId(soundId)) soundId = "crystal_bell";
        if (!std::isfinite(zoomScale)) zoomScale = 1.0;
        zoomScale = std::clamp(zoomScale, 0.12, 1.35);
    }

    std::string toJson() const {
        std::ostringstream oss;
        oss << "{\n"
            << "  \"styleId\": \"" << EscapeJsonString(styleId) << "\",\n"
            << "  \"sandColor\": \"" << EscapeJsonString(sandColor) << "\",\n"
            << "  \"durationSeconds\": " << durationSeconds << ",\n"
            << "  \"alwaysOnTop\": " << (alwaysOnTop ? "true" : "false") << ",\n"
            << "  \"soundId\": \"" << EscapeJsonString(soundId) << "\",\n"
            << "  \"muted\": " << (muted ? "true" : "false") << ",\n"
            << "  \"zoomScale\": " << zoomScale << ",\n"
            << "  \"windowLeft\": " << (windowLeft ? std::to_string(*windowLeft) : "null") << ",\n"
            << "  \"windowTop\": " << (windowTop ? std::to_string(*windowTop) : "null") << "\n"
            << "}";
        return oss.str();
    }
};

std::wstring GetAppDataDir() {
    PWSTR rawPath = nullptr;
    std::wstring dir;
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &rawPath)) && rawPath) {
        dir = std::wstring(rawPath) + L"\\SandTimer";
        CoTaskMemFree(rawPath);
    } else {
        wchar_t tempBuf[MAX_PATH] = {};
        GetTempPathW(MAX_PATH, tempBuf);
        dir = std::wstring(tempBuf) + L"SandTimer";
    }
    CreateDirectoryW(dir.c_str(), nullptr);
    return dir;
}

AppSettings LoadSettings() {
    AppSettings s;
    std::wstring path = GetAppDataDir() + L"\\settings.json";
    std::ifstream ifs(path, std::ios::binary);
    if (!ifs) return s;

    std::ostringstream ss;
    ss << ifs.rdbuf();
    const std::string json = ss.str();
    JsonParser parser(json);
    auto root = parser.parse();
    if (!root || root->kind != JsonValue::Kind::Object) return s;

    if (auto* v = root->get("styleId"); v && v->kind == JsonValue::Kind::String) s.styleId = v->strVal;
    if (auto* v = root->get("sandColor"); v && v->kind == JsonValue::Kind::String) s.sandColor = v->strVal;
    if (auto* v = root->get("durationSeconds"); v && v->kind == JsonValue::Kind::Number) s.durationSeconds = static_cast<int>(std::lround(v->numVal));
    if (auto* v = root->get("alwaysOnTop"); v && v->kind == JsonValue::Kind::Bool) s.alwaysOnTop = v->boolVal;
    if (auto* v = root->get("soundId"); v && v->kind == JsonValue::Kind::String) s.soundId = v->strVal;
    if (auto* v = root->get("muted"); v && v->kind == JsonValue::Kind::Bool) s.muted = v->boolVal;
    if (auto* v = root->get("zoomScale"); v && v->kind == JsonValue::Kind::Number) s.zoomScale = v->numVal;
    if (auto* v = root->get("windowLeft"); v && v->kind == JsonValue::Kind::Number) s.windowLeft = static_cast<int>(std::lround(v->numVal));
    if (auto* v = root->get("windowTop"); v && v->kind == JsonValue::Kind::Number) s.windowTop = static_cast<int>(std::lround(v->numVal));

    s.sanitize();
    return s;
}

void SaveSettings(const AppSettings& s) {
    std::wstring path = GetAppDataDir() + L"\\settings.json";
    std::ofstream ofs(path, std::ios::binary | std::ios::trunc);
    if (ofs) {
        std::string json = s.toJson();
        ofs.write(json.data(), static_cast<std::streamsize>(json.size()));
    }
}

UINT QueryWindowDpi(HWND hwnd) {
    using GetDpiForWindowFn = UINT(WINAPI*)(HWND);
    static auto fn = reinterpret_cast<GetDpiForWindowFn>(
        GetProcAddress(GetModuleHandleW(L"user32.dll"), "GetDpiForWindow"));
    if (fn && hwnd) {
        UINT dpi = fn(hwnd);
        if (dpi > 0) return dpi;
    }
    HDC screen = GetDC(nullptr);
    int dpiX = screen ? GetDeviceCaps(screen, LOGPIXELSX) : 96;
    if (screen) ReleaseDC(nullptr, screen);
    return dpiX > 0 ? static_cast<UINT>(dpiX) : 96;
}

void EnablePerMonitorDpiV2() {
    using SetDpiCtxFn = BOOL(WINAPI*)(DPI_AWARENESS_CONTEXT);
    auto fn = reinterpret_cast<SetDpiCtxFn>(
        GetProcAddress(GetModuleHandleW(L"user32.dll"), "SetProcessDpiAwarenessContext"));
    if (fn) {
        fn(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    }
}

struct EmbeddedAsset {
    int resourceId;
    const wchar_t* contentType;
};

std::optional<EmbeddedAsset> ResolveAsset(const std::wstring& path) {
    if (path == L"index.html") return EmbeddedAsset{kResIndexHtml, L"Content-Type: text/html; charset=utf-8"};
    if (path == L"styles.css") return EmbeddedAsset{kResStylesCss, L"Content-Type: text/css; charset=utf-8"};
    if (path == L"app.js")     return EmbeddedAsset{kResAppJs, L"Content-Type: text/javascript; charset=utf-8"};
    if (path == L"renderer.js") return EmbeddedAsset{kResRendererJs, L"Content-Type: text/javascript; charset=utf-8"};
    if (path == L"audio.js")   return EmbeddedAsset{kResAudioJs, L"Content-Type: text/javascript; charset=utf-8"};
    return std::nullopt;
}

class WidgetApp {
public:
    WidgetApp(HINSTANCE hInst) : hInst_(hInst), settings_(LoadSettings()) {}

    bool Initialize() {
        WNDCLASSEXW wc = {};
        wc.cbSize = sizeof(wc);
        wc.lpfnWndProc = &WidgetApp::WndProcStatic;
        wc.hInstance = hInst_;
        wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
        wc.lpszClassName = kWindowClassName;
        RegisterClassExW(&wc);

        UINT dpi = QueryWindowDpi(nullptr);
        int width = MulDiv(kLogicalWidth, static_cast<int>(dpi), 96);
        int height = MulDiv(kLogicalHeight, static_cast<int>(dpi), 96);

        RECT workArea = {};
        SystemParametersInfoW(SPI_GETWORKAREA, 0, &workArea, 0);
        int left = std::max(static_cast<int>(workArea.left) + 16, static_cast<int>(workArea.right) - width - 32);
        int top = std::max(static_cast<int>(workArea.top) + 16, static_cast<int>(workArea.bottom) - height - 32);

        if (settings_.windowLeft && settings_.windowTop) {
            int vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
            int vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
            int vw = GetSystemMetrics(SM_CXVIRTUALSCREEN);
            int vh = GetSystemMetrics(SM_CYVIRTUALSCREEN);
            int sl = *settings_.windowLeft;
            int st = *settings_.windowTop;
            if (sl >= vx - width + 100 && sl <= vx + vw - 100 &&
                st >= vy - 20 && st <= vy + vh - 100) {
                left = sl;
                top = st;
            }
        }

        DWORD exStyle = WS_EX_NOREDIRECTIONBITMAP | WS_EX_APPWINDOW | (settings_.alwaysOnTop ? WS_EX_TOPMOST : 0);
        DWORD style = WS_POPUP | WS_VISIBLE | WS_SYSMENU | WS_MINIMIZEBOX;

        hwnd_ = CreateWindowExW(
            exStyle,
            kWindowClassName,
            kWindowTitle,
            style,
            left, top, width, height,
            nullptr, nullptr, hInst_, this);

        if (!hwnd_) return false;

        ShowWindow(hwnd_, SW_SHOW);
        UpdateWindow(hwnd_);
        ApplyAlwaysOnTop(settings_.alwaysOnTop);
        InitWebView();
        return true;
    }

private:
    HINSTANCE hInst_ = nullptr;
    HWND hwnd_ = nullptr;
    AppSettings settings_;
    ComPtr<ICoreWebView2Environment> env_;
    ComPtr<ICoreWebView2Controller> controller_;
    ComPtr<ICoreWebView2> webview_;

    void ApplyAlwaysOnTop(bool enabled) {
        if (!hwnd_) return;
        SetWindowPos(
            hwnd_,
            enabled ? HWND_TOPMOST : HWND_NOTOPMOST,
            0, 0, 0, 0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }

    void SyncBounds() {
        if (!controller_ || !hwnd_ || IsIconic(hwnd_)) return;
        RECT rc = {};
        GetClientRect(hwnd_, &rc);
        controller_->put_Bounds(rc);
    }

    void PersistPlacementAndSettings() {
        if (hwnd_ && !IsIconic(hwnd_)) {
            RECT rc = {};
            if (GetWindowRect(hwnd_, &rc)) {
                settings_.windowLeft = rc.left;
                settings_.windowTop = rc.top;
            }
        }
        SaveSettings(settings_);
    }

    void PromptWebView2Install() {
        const wchar_t* downloadUrl = L"https://go.microsoft.com/fwlink/p/?LinkId=2124703";
        int choice = MessageBoxW(
            hwnd_,
            L"Microsoft Edge WebView2 Runtime is required to display the 3D hourglass.\n\n"
            L"Would you like to download the WebView2 installer from Microsoft?",
            L"Missing Runtime - SandTimer",
            MB_YESNO | MB_ICONINFORMATION);
        if (choice == IDYES) {
            ShellExecuteW(nullptr, L"open", downloadUrl, nullptr, nullptr, SW_SHOWNORMAL);
        }
    }

    void InitWebView(bool useProcessFallback = false) {
        std::wstring userDataFolder = GetAppDataDir() + L"\\WebView2DataMini";
        if (useProcessFallback) {
            userDataFolder += L"_" + std::to_wstring(GetCurrentProcessId());
        }

        HRESULT hr = CreateCoreWebView2EnvironmentWithOptions(
            nullptr,
            userDataFolder.c_str(),
            nullptr,
            Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
                [this, useProcessFallback](HRESULT result, ICoreWebView2Environment* env) -> HRESULT {
                    if (FAILED(result) || !env) {
                        PromptWebView2Install();
                        PostMessageW(hwnd_, WM_CLOSE, 0, 0);
                        return result;
                    }
                    env_ = env;
                    return env_->CreateCoreWebView2Controller(
                        hwnd_,
                        Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                            [this, useProcessFallback](HRESULT ctrlRes, ICoreWebView2Controller* controller) -> HRESULT {
                                if (ctrlRes == HRESULT_FROM_WIN32(ERROR_BUSY) && !useProcessFallback) {
                                    InitWebView(true);
                                    return S_OK;
                                }
                                if (FAILED(ctrlRes) || !controller) {
                                    PostMessageW(hwnd_, WM_CLOSE, 0, 0);
                                    return ctrlRes;
                                }
                                controller_ = controller;

                                ComPtr<ICoreWebView2Controller2> controller2;
                                if (SUCCEEDED(controller_->QueryInterface(IID_PPV_ARGS(&controller2)))) {
                                    COREWEBVIEW2_COLOR transparent = {0, 0, 0, 0};
                                    controller2->put_DefaultBackgroundColor(transparent);
                                }

                                SyncBounds();
                                controller_->put_IsVisible(TRUE);
                                controller_->get_CoreWebView2(&webview_);
                                if (!webview_) return E_FAIL;

                                ComPtr<ICoreWebView2Settings> settings;
                                if (SUCCEEDED(webview_->get_Settings(&settings)) && settings) {
                                    settings->put_AreDefaultContextMenusEnabled(FALSE);
                                    settings->put_AreDevToolsEnabled(FALSE);
                                    settings->put_IsStatusBarEnabled(FALSE);
                                    settings->put_IsZoomControlEnabled(FALSE);
                                    ComPtr<ICoreWebView2Settings5> settings5;
                                    if (SUCCEEDED(settings.As(&settings5)) && settings5) {
                                        settings5->put_IsPinchZoomEnabled(FALSE);
                                    }
                                }

                                webview_->AddWebResourceRequestedFilter(
                                    L"https://sandtimer.local/*",
                                    COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);

                                EventRegistrationToken resToken = {};
                                webview_->add_WebResourceRequested(
                                    Callback<ICoreWebView2WebResourceRequestedEventHandler>(
                                        [this](ICoreWebView2*, ICoreWebView2WebResourceRequestedEventArgs* args) -> HRESULT {
                                            return OnWebResourceRequested(args);
                                        }).Get(),
                                    &resToken);

                                EventRegistrationToken msgToken = {};
                                webview_->add_WebMessageReceived(
                                    Callback<ICoreWebView2WebMessageReceivedEventHandler>(
                                        [this](ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs* args) -> HRESULT {
                                            return OnWebMessageReceived(args);
                                        }).Get(),
                                    &msgToken);

                                webview_->Navigate(L"https://sandtimer.local/index.html");
                                return S_OK;
                            }).Get());
                }).Get());

        if (FAILED(hr)) {
            PromptWebView2Install();
            PostMessageW(hwnd_, WM_CLOSE, 0, 0);
        }
    }

    HRESULT OnWebResourceRequested(ICoreWebView2WebResourceRequestedEventArgs* args) {
        if (!env_ || !args) return S_OK;

        ComPtr<ICoreWebView2WebResourceRequest> req;
        if (FAILED(args->get_Request(&req)) || !req) return S_OK;

        LPWSTR rawUri = nullptr;
        if (FAILED(req->get_Uri(&rawUri)) || !rawUri) return S_OK;
        std::wstring uri(rawUri);
        CoTaskMemFree(rawUri);

        const std::wstring prefix = L"https://sandtimer.local/";
        if (uri.rfind(prefix, 0) != 0) return S_OK;

        std::wstring relPath = uri.substr(prefix.size());
        size_t qPos = relPath.find(L'?');
        if (qPos != std::wstring::npos) relPath.resize(qPos);
        if (relPath.empty()) relPath = L"index.html";

        auto asset = ResolveAsset(relPath);
        if (!asset) {
            ComPtr<ICoreWebView2WebResourceResponse> notFound;
            env_->CreateWebResourceResponse(nullptr, 404, L"Not Found", L"Content-Type: text/plain", &notFound);
            args->put_Response(notFound.Get());
            return S_OK;
        }

        HRSRC hRes = FindResourceW(hInst_, MAKEINTRESOURCEW(asset->resourceId), RT_RCDATA);
        if (!hRes) return S_OK;
        HGLOBAL hMem = LoadResource(hInst_, hRes);
        if (!hMem) return S_OK;
        DWORD size = SizeofResource(hInst_, hRes);
        const BYTE* data = static_cast<const BYTE*>(LockResource(hMem));
        if (!data) return S_OK;

        ComPtr<IStream> stream;
        stream.Attach(SHCreateMemStream(data, size));
        if (!stream) return S_OK;

        ComPtr<ICoreWebView2WebResourceResponse> resp;
        if (SUCCEEDED(env_->CreateWebResourceResponse(stream.Get(), 200, L"OK", asset->contentType, &resp)) && resp) {
            args->put_Response(resp.Get());
        }
        return S_OK;
    }

    void SendStateToClient(const char* type) {
        if (!webview_) return;
        std::ostringstream oss;
        oss << "{\"type\":\"" << type << "\",\"settings\":" << settings_.toJson() << "}";
        std::wstring wideJson = Utf8ToWide(oss.str());
        webview_->PostWebMessageAsJson(wideJson.c_str());
    }

    HRESULT OnWebMessageReceived(ICoreWebView2WebMessageReceivedEventArgs* args) {
        if (!args) return S_OK;
        LPWSTR rawJson = nullptr;
        if (FAILED(args->get_WebMessageAsJson(&rawJson)) || !rawJson) return S_OK;
        std::string utf8 = WideToUtf8(rawJson);
        CoTaskMemFree(rawJson);

        JsonParser parser(utf8);
        auto msg = parser.parse();
        if (!msg || msg->kind != JsonValue::Kind::Object) return S_OK;

        auto* typeVal = msg->get("type");
        if (!typeVal || typeVal->kind != JsonValue::Kind::String) return S_OK;
        const std::string& type = typeVal->strVal;

        if (type == "ready") {
            SendStateToClient("init_state");
        } else if (type == "drag_window") {
            if ((GetAsyncKeyState(VK_LBUTTON) & 0x8000) != 0) {
                ReleaseCapture();
                PostMessageW(hwnd_, WM_NCLBUTTONDOWN, HTCAPTION, 0);
            }
        } else if (type == "update_settings") {
            if (auto* patch = msg->get("settings"); patch && patch->kind == JsonValue::Kind::Object) {
                if (auto* v = patch->get("styleId"); v && v->kind == JsonValue::Kind::String) settings_.styleId = v->strVal;
                if (auto* v = patch->get("sandColor"); v && v->kind == JsonValue::Kind::String) settings_.sandColor = v->strVal;
                if (auto* v = patch->get("durationSeconds"); v && v->kind == JsonValue::Kind::Number) settings_.durationSeconds = static_cast<int>(std::lround(v->numVal));
                if (auto* v = patch->get("alwaysOnTop"); v && v->kind == JsonValue::Kind::Bool) settings_.alwaysOnTop = v->boolVal;
                if (auto* v = patch->get("soundId"); v && v->kind == JsonValue::Kind::String) settings_.soundId = v->strVal;
                if (auto* v = patch->get("muted"); v && v->kind == JsonValue::Kind::Bool) settings_.muted = v->boolVal;
                if (auto* v = patch->get("zoomScale"); v && v->kind == JsonValue::Kind::Number) settings_.zoomScale = v->numVal;

                settings_.sanitize();
                ApplyAlwaysOnTop(settings_.alwaysOnTop);
                PersistPlacementAndSettings();
                SendStateToClient("settings_updated");
            }
        } else if (type == "close_app") {
            PostMessageW(hwnd_, WM_CLOSE, 0, 0);
        }
        return S_OK;
    }

    static LRESULT CALLBACK WndProcStatic(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
        WidgetApp* self = nullptr;
        if (msg == WM_NCCREATE) {
            auto* cs = reinterpret_cast<CREATESTRUCTW*>(lParam);
            self = static_cast<WidgetApp*>(cs->lpCreateParams);
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
            self->hwnd_ = hwnd;
        } else {
            self = reinterpret_cast<WidgetApp*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
        }

        if (self) {
            return self->WndProc(hwnd, msg, wParam, lParam);
        }
        return DefWindowProcW(hwnd, msg, wParam, lParam);
    }

    LRESULT WndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
        switch (msg) {
            case WM_ERASEBKGND:
                return 1;

            case WM_PAINT: {
                PAINTSTRUCT ps = {};
                BeginPaint(hwnd, &ps);
                EndPaint(hwnd, &ps);
                return 0;
            }

            case WM_SIZE:
                SyncBounds();
                return 0;

            case WM_EXITSIZEMOVE:
                PersistPlacementAndSettings();
                return 0;

            case WM_DPICHANGED: {
                auto* suggested = reinterpret_cast<const RECT*>(lParam);
                if (suggested) {
                    SetWindowPos(
                        hwnd, nullptr,
                        suggested->left, suggested->top,
                        suggested->right - suggested->left,
                        suggested->bottom - suggested->top,
                        SWP_NOZORDER | SWP_NOACTIVATE);
                }
                SyncBounds();
                return 0;
            }

            case WM_CLOSE:
                PersistPlacementAndSettings();
                if (controller_) {
                    controller_->Close();
                    controller_.Reset();
                }
                webview_.Reset();
                env_.Reset();
                DestroyWindow(hwnd);
                return 0;

            case WM_DESTROY:
                PostQuitMessage(0);
                return 0;
        }
        return DefWindowProcW(hwnd, msg, wParam, lParam);
    }
};

} // namespace

int WINAPI wWinMain(HINSTANCE hInstance, HINSTANCE, PWSTR, int) {
    EnablePerMonitorDpiV2();
    HRESULT coHr = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

    int exitCode = 0;
    {
        WidgetApp app(hInstance);
        if (!app.Initialize()) {
            exitCode = 1;
        } else {
            MSG msg = {};
            while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            exitCode = static_cast<int>(msg.wParam);
        }
    }

    if (SUCCEEDED(coHr)) CoUninitialize();
    return exitCode;
}
