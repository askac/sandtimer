using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace SandTimer;

public sealed class AppSettings
{
    [JsonPropertyName("styleId")]
    public string StyleId { get; set; } = "classic";

    [JsonPropertyName("sandColor")]
    public string SandColor { get; set; } = "#E6B450";

    [JsonPropertyName("durationSeconds")]
    public int DurationSeconds { get; set; } = 300;

    [JsonPropertyName("alwaysOnTop")]
    public bool AlwaysOnTop { get; set; } = true;

    [JsonPropertyName("soundId")]
    public string SoundId { get; set; } = "crystal_bell";

    [JsonPropertyName("muted")]
    public bool Muted { get; set; } = false;

    [JsonPropertyName("zoomScale")]
    public double ZoomScale { get; set; } = 1.0;

    [JsonPropertyName("windowLeft")]
    public double? WindowLeft { get; set; }

    [JsonPropertyName("windowTop")]
    public double? WindowTop { get; set; }

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private static string GetSettingsFilePath()
    {
        string baseDir = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        return Path.Combine(baseDir, "SandTimer", "settings.json");
    }

    public static AppSettings Load()
    {
        try
        {
            string path = GetSettingsFilePath();
            if (!File.Exists(path))
            {
                return new AppSettings();
            }

            string json = File.ReadAllText(path);
            AppSettings? loaded = JsonSerializer.Deserialize<AppSettings>(json, JsonOptions);
            return Sanitize(loaded ?? new AppSettings());
        }
        catch
        {
            return new AppSettings();
        }
    }

    public void Save()
    {
        try
        {
            Sanitize(this);
            string path = GetSettingsFilePath();
            string? dir = Path.GetDirectoryName(path);
            if (!string.IsNullOrEmpty(dir))
            {
                Directory.CreateDirectory(dir);
            }

            string json = JsonSerializer.Serialize(this, JsonOptions);
            File.WriteAllText(path, json);
        }
        catch
        {
            // Ignore persistence errors so widget operation is uninterrupted.
        }
    }

    public static AppSettings Sanitize(AppSettings settings)
    {
        HashSet<string> validStyles = new(StringComparer.Ordinal)
        {
            "classic",
            "frameless",
            "diamond",
            "celestial"
        };

        if (string.IsNullOrWhiteSpace(settings.StyleId) || !validStyles.Contains(settings.StyleId))
        {
            settings.StyleId = "classic";
        }

        if (string.IsNullOrWhiteSpace(settings.SandColor) || !IsValidHexColor(settings.SandColor))
        {
            settings.SandColor = "#E6B450";
        }

        settings.DurationSeconds = Math.Clamp(settings.DurationSeconds, 5, 59999);

        if (double.IsNaN(settings.ZoomScale) || double.IsInfinity(settings.ZoomScale))
        {
            settings.ZoomScale = 1.0;
        }
        else
        {
            settings.ZoomScale = Math.Clamp(settings.ZoomScale, 0.12, 1.35);
        }

        HashSet<string> validSounds = new(StringComparer.Ordinal)
        {
            "crystal_bell",
            "zen_bowl",
            "soft_marimba",
            "digital_beep"
        };

        if (string.IsNullOrWhiteSpace(settings.SoundId) || !validSounds.Contains(settings.SoundId))
        {
            settings.SoundId = "crystal_bell";
        }

        return settings;
    }

    private static bool IsValidHexColor(string value)
    {
        if (value.Length != 7 || value[0] != '#')
        {
            return false;
        }

        for (int i = 1; i < 7; i++)
        {
            if (!Uri.IsHexDigit(value[i]))
            {
                return false;
            }
        }

        return true;
    }
}
