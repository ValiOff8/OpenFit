using Npgsql;

namespace OpenFit;

internal static class DatabaseMigrations
{
    private static readonly string[] Scripts = ["001-accounts-and-weight.sql", "002-training.sql", "003-training-days.sql", "004-calories.sql"];

    internal static async Task Apply(NpgsqlDataSource dataSource)
    {
        await using var db = await dataSource.OpenConnectionAsync();
        await using var transaction = await db.BeginTransactionAsync();
        await db.Execute("SELECT pg_advisory_xact_lock(650544159)");
        await db.Execute("CREATE TABLE IF NOT EXISTS openfit_schema_migrations (version integer PRIMARY KEY)");
        await using var currentVersion = db.Sql("SELECT COALESCE(MAX(version), 0) FROM openfit_schema_migrations");
        var version = (int)(await currentVersion.ExecuteScalarAsync())!;
        if (version < 0 || version > Scripts.Length)
            throw new InvalidOperationException($"Unsupported OpenFit database version {version}.");

        for (var index = version; index < Scripts.Length; index++)
        {
            var script = Scripts[index];
            using var resource = typeof(DatabaseMigrations).Assembly.GetManifestResourceStream($"OpenFit.Api.Migrations.{script}")
                ?? throw new InvalidOperationException($"Missing database migration {script}.");
            using var reader = new StreamReader(resource);
            await db.Execute(await reader.ReadToEndAsync());
            await db.Execute("INSERT INTO openfit_schema_migrations (version) VALUES (@p0)", index + 1);
        }
        await transaction.CommitAsync();
    }
}
