using System.Net;
using System.Net.Http.Headers;
using System.Reflection;
using System.Text;

namespace OpenFit.Mobile;

internal static class ApiBridge
{
    private static readonly HttpClient Client = new(new HttpClientHandler
    {
        AllowAutoRedirect = false,
        UseCookies = false
    }) { BaseAddress = ApiOrigin(), Timeout = TimeSpan.FromSeconds(6) };

    private static Uri ApiOrigin()
    {
        var value = typeof(ApiBridge).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
            .Single(attribute => attribute.Key == "OpenFitApiOrigin").Value;
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || uri.AbsolutePath != "/" ||
            !string.IsNullOrEmpty(uri.UserInfo + uri.Query + uri.Fragment))
            throw new InvalidOperationException("OpenFitApiOrigin must be an origin.");
        if (uri.Scheme == "https") return uri;
#if DEBUG
        if (uri.Scheme == "http" && uri.Host == "127.0.0.1") return uri;
#endif
        throw new InvalidOperationException("OpenFitApiOrigin requires HTTPS.");
    }

    private static readonly HashSet<string> PostPaths = new(StringComparer.Ordinal)
    {
        "/auth/registration/start", "/auth/registration", "/auth/login/start", "/auth/login/finish",
        "/auth/recover", "/auth/password", "/auth/logout", "/entries/changes", "/training/changes", "/training-days/changes", "/calories/changes"
    };

    internal static async Task<BridgeResponse> Request(BridgeRequest message)
    {
        var (id, method, path, body, token) = message;
        if (!(method == "GET" && (path is "/entries" or "/training" or "/training-days" or "/calories") || method == "POST" && PostPaths.Contains(path)) ||
            body is null || body.Length > 16_384 || token is null ||
            token.Length != 0 && (token.Length != 64 || !token.All(Uri.IsHexDigit)))
            return new(id, 400, "");

        using var request = new HttpRequestMessage(new HttpMethod(method), "/api" + path);
        if (method == "POST") request.Content = new StringContent(body, Encoding.UTF8, "application/json");
        if (token.Length > 0) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        try
        {
            using var response = await Client.SendAsync(request);
            return new(id, (int)response.StatusCode, await response.Content.ReadAsStringAsync());
        }
        // AndroidMessageHandler can surface DNS failures directly as WebException.
        catch (Exception exception) when (exception is HttpRequestException or WebException or TaskCanceledException)
        {
            return new(id, 0, "");
        }
    }
}
