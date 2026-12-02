using System.Text.Json;
using System.Text.Json.Serialization;

namespace OpenFit.Mobile;

internal record BridgeRequest(Guid Id, string Method, string Path, string Body, string Token);
internal record BridgeResponse(Guid Id, int Status, string Content);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(BridgeRequest))]
[JsonSerializable(typeof(BridgeResponse))]
internal partial class BridgeJson : JsonSerializerContext;

internal static class AppBridge
{
    internal static async Task<string?> Request(string? payload)
    {
        if (payload is null || payload.Length > 40_000) return null;
        BridgeRequest? message;
        try { message = JsonSerializer.Deserialize(payload, BridgeJson.Default.BridgeRequest); }
        catch (JsonException) { return null; }
        if (message is null || message.Id == Guid.Empty) return null;

        BridgeResponse response;
        if (message.Path == "/preferences/dark-mode")
            response = await Task.Run(() => DarkModePreference(message));
        else
#if OPENFIT_OFFLINE
            response = new(message.Id, 404, "");
#else
            response = await ApiBridge.Request(message);
#endif
        return JsonSerializer.Serialize(response, BridgeJson.Default.BridgeResponse);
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
