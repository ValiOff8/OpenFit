using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using Npgsql;
using OpenFit;

var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    WebRootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot")
});
var connectionString = builder.Configuration.GetConnectionString("OpenFit")
    ?? "Host=127.0.0.1;Port=55432;Database=openfit;Username=openfit;Password=openfit-local";
var authRequestsPerMinute = builder.Configuration.GetValue("OpenFit:Auth:RequestsPerMinute", 100);
ArgumentOutOfRangeException.ThrowIfNegativeOrZero(authRequestsPerMinute);
var proxyAddress = builder.Configuration["OpenFit:ProxyAddress"];
if (proxyAddress is not null)
{
    builder.Services.Configure<ForwardedHeadersOptions>(options =>
    {
        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        options.KnownIPNetworks.Clear();
        options.KnownProxies.Clear();
        options.KnownProxies.Add(IPAddress.Parse(proxyAddress));
    });
}
var lookupKey = Convert.FromBase64String(builder.Configuration["OPENFIT_LOOKUP_KEY"]
    ?? throw new InvalidOperationException("Set OPENFIT_LOOKUP_KEY before starting the API."));
if (lookupKey.Length != 32)
    throw new InvalidOperationException("OPENFIT_LOOKUP_KEY must encode 32 bytes.");

builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 16_384);
builder.Services.AddSingleton(NpgsqlDataSource.Create(connectionString));
builder.Services.AddSingleton(new AccountLookup(lookupKey));
builder.Services.AddSingleton<OpaqueWorker>();
builder.Services.AddSingleton<LoginChallenges>();
builder.Services.AddSingleton<AuthStartLimits>();
builder.Services.AddHostedService<ExpiredSessionCleanup>();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("auth", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "local",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = authRequestsPerMinute, Window = TimeSpan.FromMinutes(1) }));
});

var app = builder.Build();
if (proxyAddress is not null) app.UseForwardedHeaders();
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    if (context.Request.Path.StartsWithSegments("/api"))
        context.Response.Headers.CacheControl = "no-store";
    else
        context.Response.Headers["Content-Security-Policy"] =
            "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
    await next();
});
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = file => file.Context.Response.Headers.CacheControl =
        file.Context.Request.Path.StartsWithSegments("/assets") ? "public, max-age=31536000, immutable" : "no-cache"
});
app.UseRateLimiter();

var api = app.MapGroup("/api");
api.MapGet("/health", async (NpgsqlDataSource dataSource, CancellationToken cancellation) =>
{
    try
    {
        await using var command = dataSource.CreateCommand("SELECT 1");
        command.CommandTimeout = 2;
        await command.ExecuteScalarAsync(cancellation);
        return Results.Ok(new { ready = true });
    }
    catch (Exception exception) when (exception is NpgsqlException or TimeoutException)
    {
        return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
    }
});
Accounts.Map(api.MapGroup("/auth").RequireRateLimiting("auth"));
EncryptedEntries.Map(api);

await DatabaseMigrations.Apply(app.Services.GetRequiredService<NpgsqlDataSource>());
var opaque = app.Services.GetRequiredService<OpaqueWorker>();
if ((await opaque.Run(new { action = "ready" }, CancellationToken.None)).ValueKind != System.Text.Json.JsonValueKind.True)
    throw new InvalidOperationException("The OPAQUE worker is unavailable.");
await app.RunAsync();
