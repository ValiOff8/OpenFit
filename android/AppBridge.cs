using System.Text.Json;
using System.Text.Json.Serialization;

namespace OpenFit.Mobile;

internal record BridgeRequest(Guid Id, string Method, string Path, string Body, string? FileHandle = null);
internal record BridgeResponse(Guid Id, int Status, string Content);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(BridgeRequest))]
[JsonSerializable(typeof(BridgeResponse))]
[JsonSerializable(typeof(ChartPng))]
internal partial class BridgeJson : JsonSerializerContext;

internal static class AppBridge
{
    internal static async Task<string?> Request(string? payload)
    {
        if (payload is null) return null;
        BridgeResponse? response = payload.StartsWith(ChartExport.Prefix, StringComparison.Ordinal)
            ? await ChartExport.Save(payload)
            : await RequestJson(payload);
        return response is null ? null : JsonSerializer.Serialize(response, BridgeJson.Default.BridgeResponse);
    }

    private static async Task<BridgeResponse?> RequestJson(string payload)
    {
        if (payload.Length > 40_000) return null;
        BridgeRequest? message;
        try { message = JsonSerializer.Deserialize(payload, BridgeJson.Default.BridgeRequest); }
        catch (JsonException) { return null; }
        if (message is null || message.Id == Guid.Empty) return null;

        if (message is { Method: "GET", Path: "/app/version", Body: "" })
            return new(message.Id, 200, AppInfo.Current.VersionString);
        if (message.Method == "POST" && message.Path?.StartsWith("/data-file/", StringComparison.Ordinal) == true)
            return await Task.Run(() => DataFile.Request(message));
        if (message.Path == "/preferences/dark-mode")
            return await Task.Run(() => DarkModePreference(message));
        return new(message.Id, 404, "");
    }

    private static BridgeResponse DarkModePreference(BridgeRequest message)
    {
        const string key = "dark-mode";
        try
        {
            Android.Content.ISharedPreferences preferences = Android.App.Application.Context.GetSharedPreferences("openfit-appearance", Android.Content.FileCreationMode.Private)!;
            switch (message)
            {
                case { Method: "GET", Body: "" }:
                    if (!preferences.Contains(key)) return new(message.Id, 200, "null");
                    return new(message.Id, 200, preferences.GetBoolean(key, false) ? "true" : "false");
                case { Method: "POST", Body: "true" or "false" }:
                    using (Android.Content.ISharedPreferencesEditor editor = preferences.Edit()!)
                    {
                        editor.PutBoolean(key, message.Body == "true");
                        // Acknowledge the toggle only after the value is on disk, even if the app stops immediately.
                        return new(message.Id, editor.Commit() ? 200 : 500, "");
                    }
                default:
                    return new(message.Id, 400, "");
            }
        }
        catch (Java.Lang.RuntimeException)
        {
            return new(message.Id, 500, "");
        }
    }
}
