using System.Threading.RateLimiting;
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
app.UseStaticFiles();
app.UseRateLimiter();

var api = app.MapGroup("/api");
api.MapGet("/health", () => Results.Ok(new { ready = true }));
Accounts.Map(api.MapGroup("/auth").RequireRateLimiting("auth"));
EncryptedEntries.Map(api);

await using (var db = await app.Services.GetRequiredService<NpgsqlDataSource>().OpenConnectionAsync())
{
    await using var schema = typeof(Program).Assembly.GetManifestResourceStream("OpenFit.Api.schema.sql")
        ?? throw new InvalidOperationException("Database schema is missing.");
    using var reader = new StreamReader(schema);
    await using var migration = db.Sql(await reader.ReadToEndAsync());
    await migration.ExecuteNonQueryAsync();
}
var opaque = app.Services.GetRequiredService<OpaqueWorker>();
if ((await opaque.Run(new { action = "ready" }, CancellationToken.None)).ValueKind != System.Text.Json.JsonValueKind.True)
    throw new InvalidOperationException("The OPAQUE worker is unavailable.");
await app.RunAsync();
