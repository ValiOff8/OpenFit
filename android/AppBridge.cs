using System.Text.Json;
using System.Text.Json.Serialization;

namespace OpenFit.Mobile;

internal record BridgeRequest(Guid Id, string Method, string Path, string Body, string Token);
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
        var response = payload.StartsWith(ChartExport.Prefix, StringComparison.Ordinal)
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

        if (message is { Method: "GET", Path: "/app/version", Body: "", Token: "" })
            return new(message.Id, 200, AppInfo.Current.VersionString);
        if (message.Method == "POST" && message.Path?.StartsWith("/data-file/", StringComparison.Ordinal) == true)
            return await Task.Run(() => DataFile.Request(message));
        if (message.Path == "/preferences/dark-mode")
            return await Task.Run(() => DarkModePreference(message));
#if OPENFIT_OFFLINE
        return new(message.Id, 404, "");
#else
        return await ApiBridge.Request(message);
#endif
    }

    private static BridgeResponse DarkModePreference(BridgeRequest message)
    {
        const string key = "dark-mode";
        try
        {
            var preferences = Android.App.Application.Context.GetSharedPreferences("openfit-appearance", Android.Content.FileCreationMode.Private)!;
            switch (message)
            {
                case { Method: "GET", Body: "", Token: "" }:
                    if (!preferences.Contains(key)) return new(message.Id, 200, "null");
                    return new(message.Id, 200, preferences.GetBoolean(key, false) ? "true" : "false");
                case { Method: "POST", Body: "true" or "false", Token: "" }:
                    using (var editor = preferences.Edit()!)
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
