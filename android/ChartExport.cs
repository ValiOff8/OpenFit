using System.Text.Json;
using Android.Content;

namespace OpenFit.Mobile;

internal record ChartPng(Guid Id, string FileName, byte[] Png);

internal static class ChartExport
{
    internal const string Prefix = "openfit:chart-png:";
    private static readonly byte[] PngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

    internal static async Task<BridgeResponse?> Save(string payload)
    {
        // Covers even an uncompressed 1440 × 760 RGBA chart encoded as base64.
        if (payload.Length > 8_000_000) return null;
        ChartPng? image;
        try { image = JsonSerializer.Deserialize(payload.AsSpan(Prefix.Length), BridgeJson.Default.ChartPng); }
        catch (JsonException) { return null; }
        if (image is null || image.Id == Guid.Empty) return null;
        if (image.FileName is not { Length: > 0 and <= 200 } || !image.FileName.EndsWith(".png", StringComparison.Ordinal) ||
            image.FileName.IndexOfAny(['/', '\\', '\0']) >= 0 || !image.Png.AsSpan().StartsWith(PngSignature))
            return new(image.Id, 400, "");

        try
        {
            Android.Net.Uri? destination = await MainThread.InvokeOnMainThreadAsync(() =>
            {
                MainActivity activity = Platform.CurrentActivity as MainActivity ?? throw new InvalidOperationException();
                return activity.ChooseDocument("image/png", image.FileName);
            }).ConfigureAwait(false);
            if (destination is null) return new(image.Id, 204, "");
            if (destination.Scheme != ContentResolver.SchemeContent) return new(image.Id, 400, "");
            ContentResolver resolver = Android.App.Application.Context.ContentResolver!;
            using Stream stream = resolver.OpenOutputStream(destination, "wt") ?? throw new IOException();
            await stream.WriteAsync(image.Png);
            return new(image.Id, 200, "");
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException or Java.Lang.Exception)
        {
            return new(image.Id, 500, "");
        }
    }
}
