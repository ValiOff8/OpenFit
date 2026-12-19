using Android.Content;

namespace OpenFit.Mobile;

internal static class DataFile
{
    // Keep individual WebView messages below the bridge's 40,000 character limit.
    private const int ChunkSize = 24 * 1024;
    private static readonly SemaphoreSlim Gate = new(1);
    private static Stream? stream;
    private static string? handle;
    private static bool writing;

    internal static async Task<BridgeResponse> Request(BridgeRequest request)
    {
        await Gate.WaitAsync().ConfigureAwait(false);
        try
        {
            if (request.Path is "/data-file/open" or "/data-file/create")
            {
                if (request.FileHandle is not null || request.Body != "") return new(request.Id, 400, "");
                bool create = request.Path == "/data-file/create";
                Android.Net.Uri? uri = await MainThread.InvokeOnMainThreadAsync(() =>
                {
                    MainActivity activity = Platform.CurrentActivity as MainActivity ?? throw new InvalidOperationException();
                    // Some document providers label an existing .json file as plain text.
                    return activity.ChooseDocument(create ? "application/json" : "*/*", create ? "openfit-export.json" : null);
                }).ConfigureAwait(false);
                if (uri is null) return new(request.Id, 204, "");
                if (uri.Scheme != ContentResolver.SchemeContent) return new(request.Id, 400, "");
                Close();
                ContentResolver resolver = Android.App.Application.Context.ContentResolver!;
                stream = (create ? resolver.OpenOutputStream(uri, "wt") : resolver.OpenInputStream(uri)) ?? throw new IOException();
                handle = Guid.NewGuid().ToString();
                writing = create;
                return new(request.Id, 200, handle);
            }
            if (stream is null || request.FileHandle != handle) return new(request.Id, 409, "");
            switch (request.Path)
            {
                case "/data-file/read" when !writing && request.Body == "":
                    byte[] buffer = new byte[ChunkSize];
                    int count = await stream.ReadAsync(buffer).ConfigureAwait(false);
                    return new(request.Id, 200, Convert.ToBase64String(buffer, 0, count));
                case "/data-file/write" when writing && request.Body is { Length: > 0 and <= ChunkSize * 4 / 3 }:
                    await stream.WriteAsync(Convert.FromBase64String(request.Body)).ConfigureAwait(false);
                    return new(request.Id, 200, "");
                case "/data-file/close" when request.Body == "":
                    if (writing) await stream.FlushAsync().ConfigureAwait(false);
                    Close();
                    return new(request.Id, 200, "");
                default:
                    return new(request.Id, 400, "");
            }
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException or FormatException or Java.Lang.Exception)
        {
            DiscardStream();
            return new(request.Id, 500, "");
        }
        finally { Gate.Release(); }
    }

    private static void Close()
    {
        Stream? current = stream;
        stream = null;
        handle = null;
        current?.Dispose();
    }

    private static void DiscardStream()
    {
        try { Close(); }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or Java.Lang.Exception) { }
    }

    internal static async Task ReleaseAsync()
    {
        await Gate.WaitAsync().ConfigureAwait(false);
        try { DiscardStream(); }
        finally { Gate.Release(); }
    }
}
