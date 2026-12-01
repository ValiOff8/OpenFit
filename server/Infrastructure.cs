using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Npgsql;
using NpgsqlTypes;

namespace OpenFit;

internal static class Db
{
    internal static NpgsqlCommand Sql(this NpgsqlConnection db, string sql, params object?[] values)
    {
        var command = db.CreateCommand();
        command.CommandText = sql;
        for (var i = 0; i < values.Length; i++)
        {
            if (values[i] is { } value)
                command.Parameters.AddWithValue($"p{i}", value);
            else
                command.Parameters.AddWithValue($"p{i}", NpgsqlDbType.Text, DBNull.Value);
        }
        // Npgsql executes commands in the connection's active transaction.
        return command;
    }

    internal static async Task<int> Execute(this NpgsqlConnection db, string sql, params object?[] args)
    {
        await using var command = db.Sql(sql, args);
        return await command.ExecuteNonQueryAsync();
    }
}

internal sealed class AccountLookup(byte[] key)
{
    internal string Get(string username) =>
        Convert.ToHexString(HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(username)));
}

internal static class Tokens
{
    internal static string Create() => Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    internal static string Hash(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}

internal record Challenge(Guid? AccountId, int Generation, string Purpose, string State);

internal sealed class LoginChallenges : IDisposable
{
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 2048 });
    private readonly object gate = new();

    internal string Add(Challenge challenge)
    {
        var id = Tokens.Create();
        cache.Set(id, challenge, new MemoryCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(2),
            Size = 1
        });
        return id;
    }

    internal Challenge? Take(string id)
    {
        lock (gate)
        {
            if (!cache.TryGetValue<Challenge>(id, out var challenge))
                return null;
            cache.Remove(id);
            return challenge;
        }
    }

    public void Dispose() => cache.Dispose();
}

internal sealed class OpaqueWorker : IDisposable
{
    private readonly ProcessStartInfo start;
    private Process? process;
    private readonly SemaphoreSlim gate = new(1);

    public OpaqueWorker(IConfiguration config)
    {
        var setup = config["OPENFIT_PAKE_SETUP"]
            ?? throw new InvalidOperationException("Set OPENFIT_PAKE_SETUP before starting the API.");
        start = new ProcessStartInfo("node")
        {
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            CreateNoWindow = true
        };
        start.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory, "opaque-worker.mjs"));
        start.Environment["OPENFIT_PAKE_SETUP"] = setup;
    }

    internal async Task<JsonElement> Run(object request, CancellationToken cancellation)
    {
        await gate.WaitAsync(cancellation);
        try
        {
            process ??= Process.Start(start) ?? throw new InvalidOperationException("Cannot start the OPAQUE worker.");
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            try
            {
                await process.StandardInput.WriteLineAsync(JsonSerializer.Serialize(request).AsMemory(), timeout.Token);
                await process.StandardInput.FlushAsync(timeout.Token);
                var response = await process.StandardOutput.ReadLineAsync(timeout.Token)
                    ?? throw new IOException("The OPAQUE worker stopped.");
                return JsonSerializer.Deserialize<JsonElement>(response);
            }
            catch
            {
                Stop();
                throw;
            }
        }
        finally { gate.Release(); }
    }

    private void Stop()
    {
        if (process is null) return;
        try
        {
            if (!process.HasExited) process.Kill();
        }
        finally
        {
            process.Dispose();
            process = null;
        }
    }

    public void Dispose() => Stop();
}
