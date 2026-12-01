using System.Threading.RateLimiting;
using Npgsql;

namespace OpenFit;

internal sealed class AuthStartLimits : IDisposable
{
    internal const int StartsPerMinute = 12;

    private readonly PartitionedRateLimiter<(string Lookup, string Flow)> limiter =
        PartitionedRateLimiter.Create<(string Lookup, string Flow), (string Lookup, string Flow)>(
            key => RateLimitPartition.GetSlidingWindowLimiter(key, _ => new SlidingWindowRateLimiterOptions
            {
                PermitLimit = StartsPerMinute,
                Window = TimeSpan.FromMinutes(1),
                SegmentsPerWindow = 6,
                QueueLimit = 0
            }));

    internal bool TryStart(string lookup, string flow)
    {
        using var lease = limiter.AttemptAcquire((lookup, flow));
        return lease.IsAcquired;
    }

    public void Dispose() => limiter.Dispose();
}

internal sealed class ExpiredSessionCleanup(NpgsqlDataSource source, ILogger<ExpiredSessionCleanup> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(15));
        do
        {
            try
            {
                await using var db = await source.OpenConnectionAsync(stoppingToken);
                await using var command = db.Sql("DELETE FROM sessions WHERE expires_at <= now()");
                await command.ExecuteNonQueryAsync(stoppingToken);
            }
            catch (NpgsqlException) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("Expired sessions could not be removed. The next scheduled cleanup will retry.");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
