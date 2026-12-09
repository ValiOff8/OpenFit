using System.Text.Json;
using Npgsql;

namespace OpenFit;

internal static class EncryptedEntries
{
    internal record Change(Guid OperationId, Guid EntryId, int BaseVersion, string? Cipher);
    internal record Entry(Guid Id, int Version, string? Cipher);

    private record Store(string Entries, string Operations, int MaxCipherLength = 2048);

    internal static void Map(RouteGroupBuilder api)
    {
        Map(api.MapGroup("/entries"), new("entries", "operations"));
        Map(api.MapGroup("/training"), new("training_entries", "training_operations"));
        Map(api.MapGroup("/calories"), new("calorie_entries", "calorie_operations"));
        // A day can hold 100 exercises with individual targets inside the 16 KiB request envelope.
        Map(api.MapGroup("/training-days"), new("training_days", "training_day_operations", 16_000));
    }

    private static void Map(RouteGroupBuilder route, Store store)
    {
        route.MapGet("", (HttpContext context, NpgsqlDataSource source) => List(store, context, source));
        route.MapPost("/changes", (Change change, HttpContext context, NpgsqlDataSource source) =>
            Apply(store, change, context, source));
    }

    private static async Task<IResult> List(Store store, HttpContext context, NpgsqlDataSource source)
    {
        await using var db = await source.OpenConnectionAsync();
        await using var tx = await db.BeginTransactionAsync();
        var account = await Accounts.Authorize(db, context, lockAccount: true);
        if (account is null) return Results.Unauthorized();

        await using var command = db.Sql($"SELECT id, version, cipher FROM {store.Entries} WHERE account_id = @p0", account.Id);
        await using var reader = await command.ExecuteReaderAsync();
        var entries = new List<Entry>();
        while (await reader.ReadAsync())
            entries.Add(new Entry(reader.GetGuid(0), reader.GetInt32(1), reader.IsDBNull(2) ? null : reader.GetString(2)));
        return Results.Ok(entries);
    }

    private static async Task<IResult> Apply(Store store, Change change, HttpContext context, NpgsqlDataSource source)
    {
        if (change.EntryId == Guid.Empty || change.OperationId == Guid.Empty || change.BaseVersion < 0 ||
            (change.Cipher is null ? change.BaseVersion == 0 : !Accounts.Cipher(change.Cipher, 22, store.MaxCipherLength)))
            return Results.BadRequest();

        await using var db = await source.OpenConnectionAsync();
        await using var tx = await db.BeginTransactionAsync();
        var account = await Accounts.Authorize(db, context, lockAccount: true);
        if (account is null) return Results.Unauthorized();

        var fingerprint = Tokens.Hash(JsonSerializer.Serialize(change));
        await using (var command = db.Sql($"""
            SELECT fingerprint, result_version FROM {store.Operations} WHERE account_id = @p0 AND id = @p1
            """, account.Id, change.OperationId))
        await using (var reader = await command.ExecuteReaderAsync())
        {
            if (await reader.ReadAsync())
            {
                if (reader.GetString(0) != fingerprint) return Results.BadRequest();
                return Results.Ok(new Entry(change.EntryId, reader.GetInt32(1), change.Cipher));
            }
        }

        Entry? current = null;
        await using (var command = db.Sql($"""
            SELECT version, cipher FROM {store.Entries} WHERE account_id = @p0 AND id = @p1
            """, account.Id, change.EntryId))
        await using (var reader = await command.ExecuteReaderAsync())
        {
            if (await reader.ReadAsync())
                current = new Entry(change.EntryId, reader.GetInt32(0), reader.IsDBNull(1) ? null : reader.GetString(1));
        }
        if (change.BaseVersion != (current?.Version ?? 0))
            return Results.Conflict(new { current });

        var version = change.BaseVersion + 1;
        await db.Execute($"""
            INSERT INTO {store.Entries} (account_id, id, version, cipher) VALUES (@p0, @p1, @p2, @p3)
            ON CONFLICT (account_id, id) DO UPDATE SET version = EXCLUDED.version, cipher = EXCLUDED.cipher
            """, account.Id, change.EntryId, version, change.Cipher);
        await db.Execute($"""
            INSERT INTO {store.Operations} (account_id, id, fingerprint, result_version) VALUES (@p0, @p1, @p2, @p3)
            """, account.Id, change.OperationId, fingerprint, version);
        await tx.CommitAsync();
        return Results.Ok(new Entry(change.EntryId, version, change.Cipher));
    }
}
