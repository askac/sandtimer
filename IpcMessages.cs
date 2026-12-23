using System.Text.Json.Serialization;

namespace SandTimer;

public static class ClientMessageTypes
{
    public const string Ready = "ready";
    public const string DragWindow = "drag_window";
    public const string UpdateSettings = "update_settings";
    public const string CloseApp = "close_app";
}

public static class HostMessageTypes
{
    public const string InitState = "init_state";
    public const string SettingsUpdated = "settings_updated";
}

public sealed class ClientMessage
{
    [JsonPropertyName("type")]
    public string Type { get; set; } = string.Empty;

    [JsonPropertyName("settings")]
    public SettingsPatch? Settings { get; set; }
}

public sealed class SettingsPatch
{
    [JsonPropertyName("styleId")]
    public string? StyleId { get; set; }

    [JsonPropertyName("sandColor")]
    public string? SandColor { get; set; }

    [JsonPropertyName("durationSeconds")]
    public int? DurationSeconds { get; set; }

    [JsonPropertyName("alwaysOnTop")]
    public bool? AlwaysOnTop { get; set; }

    [JsonPropertyName("soundId")]
    public string? SoundId { get; set; }

    [JsonPropertyName("muted")]
    public bool? Muted { get; set; }

    [JsonPropertyName("zoomScale")]
    public double? ZoomScale { get; set; }
}

public sealed class HostStateMessage
{
    [JsonPropertyName("type")]
    public string Type { get; init; } = HostMessageTypes.InitState;

    [JsonPropertyName("settings")]
    public required AppSettings Settings { get; init; }
}
