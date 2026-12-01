using System.Text.Json;
using System.Text.RegularExpressions;
using Npgsql;

namespace OpenFit;

internal static partial class Accounts
{
    internal record RegisterStart(string Username, string Purpose, string RegistrationRequest);
    internal record Credential(string Record, string Wrap);
    internal record Register(Guid AccountId, string Username, Credential Password, Credential Recovery);
    internal record LoginStart(string Username, string Purpose, string StartLoginRequest);
    internal record LoginFinish(string ChallengeId, string FinishLoginRequest);
    internal record Reset(Credential Password, Credential Recovery);
    internal record Account(Guid Id, int Generation);
    private record LoginAccount(Guid Id, int Generation, string Record);

    [GeneratedRegex(@"\A[a-z0-9][a-z0-9._-]{2,31}\z")]
    private static partial Regex UsernameFormat();
    [GeneratedRegex(@"\A[A-Za-z0-9_-]+={0,2}\z|\A[A-Za-z0-9+/]+={0,2}\z")]
    private static partial Regex EncodedFormat();

    internal static bool Encoded(string? value, int min, int max) =>
        value?.Length >= min && value.Length <= max && EncodedFormat().IsMatch(value);
    internal static bool Cipher(string? value, int min, int max)
    {
        if (value is null || value.Length > max + 19) return false;
        var parts = value.Split('.');
        return parts.Length == 3 && parts[0] == "1" &&
            Encoded(parts[1], 16, 16) && Encoded(parts[2], min, max);
    }
    private static bool Valid(Credential? value) =>
        value is not null && Encoded(value.Record, 128, 2048) && Cipher(value.Wrap, 64, 64);
    private static bool Name(string? value) => value is not null && UsernameFormat().IsMatch(value);
    private static bool Purpose(string? value) => value is "password" or "recovery";
    private static string Identifier(string username, string purpose) => $"openfit-v1:{username}:{purpose}";
    private static IResult BadInput() => Results.BadRequest();

    internal static void Map(RouteGroupBuilder auth)
    {
        auth.MapPost("/registration/start", StartRegistration);
        auth.MapPost("/registration", Create);
        auth.MapPost("/login/start", StartLogin);
        auth.MapPost("/login/finish", FinishLogin);
        auth.MapPost("/recover", Recover);
        auth.MapPost("/password", ChangePassword);
        auth.MapPost("/logout", Logout);
    }

    private static async Task<IResult> StartRegistration(RegisterStart request, AccountLookup lookup,
        AuthStartLimits limits, OpaqueWorker opaque, CancellationToken ct)
    {
        if (!Name(request.Username) || !Purpose(request.Purpose) || !Encoded(request.RegistrationRequest, 32, 512))
            return BadInput();
        if (!limits.TryStart(lookup.Get(request.Username), "register:" + request.Purpose))
            return Results.StatusCode(StatusCodes.Status429TooManyRequests);
        var result = await opaque.Run(new
        {
            action = "registration",
            userIdentifier = Identifier(request.Username, request.Purpose),
            registrationRequest = request.RegistrationRequest
        }, ct);
        return result.ValueKind == JsonValueKind.Null ? BadInput() : Results.Ok(result);
    }

    private static async Task<IResult> Create(Register request, AccountLookup lookup, NpgsqlDataSource source)
    {
        if (request.AccountId == Guid.Empty || !Name(request.Username) || !Valid(request.Password) || !Valid(request.Recovery))
            return BadInput();
        await using var db = await source.OpenConnectionAsync();
        await using var tx = await db.BeginTransactionAsync();
        var rows = await db.Execute("""
            INSERT INTO accounts (id, lookup, password_record, password_wrap, recovery_record, recovery_wrap)
            VALUES (@p0, @p1, @p2, @p3, @p4, @p5) ON CONFLICT DO NOTHING
            """, request.AccountId, lookup.Get(request.Username), request.Password.Record, request.Password.Wrap,
            request.Recovery.Record, request.Recovery.Wrap);
        if (rows == 0) return Results.Conflict();
        var token = await Issue(db, new Account(request.AccountId, 0), "password");
        await tx.CommitAsync();
        return Results.Ok(new { accountId = request.AccountId, token });
    }

    private static async Task<IResult> StartLogin(LoginStart request, AccountLookup lookup, NpgsqlDataSource source,
        AuthStartLimits limits, OpaqueWorker opaque, LoginChallenges challenges, CancellationToken ct)
    {
        if (!Name(request.Username) || !Purpose(request.Purpose) || !Encoded(request.StartLoginRequest, 32, 1024))
            return BadInput();
        var accountLookup = lookup.Get(request.Username);
        if (!limits.TryStart(accountLookup, "login:" + request.Purpose))
            return Results.StatusCode(StatusCodes.Status429TooManyRequests);

        LoginAccount? account = null;
        await using (var db = await source.OpenConnectionAsync(ct))
        await using (var command = db.Sql("""
            SELECT id, generation, CASE WHEN @p1 = 'password' THEN password_record ELSE recovery_record END
            FROM accounts WHERE lookup = @p0
            """, accountLookup, request.Purpose))
        await using (var reader = await command.ExecuteReaderAsync(ct))
        {
            if (await reader.ReadAsync(ct))
                account = new LoginAccount(reader.GetGuid(0), reader.GetInt32(1), reader.GetString(2));
        }
        var result = await opaque.Run(new
        {
            action = "login",
            userIdentifier = Identifier(request.Username, request.Purpose),
            registrationRecord = account?.Record,
            startLoginRequest = request.StartLoginRequest
        }, ct);
        if (result.ValueKind == JsonValueKind.Null) return BadInput();
        var id = challenges.Add(new Challenge(account?.Id, account?.Generation ?? -1, request.Purpose,
            result.GetProperty("serverLoginState").GetString()!));
        return Results.Ok(new { challengeId = id, loginResponse = result.GetProperty("loginResponse").GetString() });
    }

    private static async Task<IResult> FinishLogin(LoginFinish request, LoginChallenges challenges, OpaqueWorker opaque,
        NpgsqlDataSource source, CancellationToken ct)
    {
        if (request.ChallengeId?.Length != 64 || !Encoded(request.FinishLoginRequest, 32, 512)) return BadInput();
        var challenge = challenges.Take(request.ChallengeId);
        if (challenge is null) return Results.Unauthorized();
        var result = await opaque.Run(new
        {
            action = "finish",
            serverLoginState = challenge.State,
            finishLoginRequest = request.FinishLoginRequest
        }, ct);
        if (result.ValueKind != JsonValueKind.True || challenge.AccountId is not { } id)
            return Results.Unauthorized();

        await using var db = await source.OpenConnectionAsync(ct);
        await using var tx = await db.BeginTransactionAsync(ct);
        await using var command = db.Sql("""
            SELECT CASE WHEN @p2 = 'password' THEN password_wrap ELSE recovery_wrap END
            FROM accounts WHERE id = @p0 AND generation = @p1 FOR UPDATE
            """, id, challenge.Generation, challenge.Purpose);
        if (await command.ExecuteScalarAsync(ct) is not string wrap) return Results.Unauthorized();
        var token = await Issue(db, new Account(id, challenge.Generation), challenge.Purpose);
        await tx.CommitAsync();
        return Results.Ok(new { accountId = id, token, wrap });
    }

    private static Task<IResult> Recover(Reset reset, HttpContext context, NpgsqlDataSource source) =>
        Valid(reset.Password) && Valid(reset.Recovery)
            ? ReplaceCredentials(context, source, "recovery", reset.Password, reset.Recovery)
            : Task.FromResult(BadInput());

    private static Task<IResult> ChangePassword(Credential password, HttpContext context, NpgsqlDataSource source) =>
        Valid(password)
            ? ReplaceCredentials(context, source, "password", password, null)
            : Task.FromResult(BadInput());

    private static async Task<IResult> ReplaceCredentials(HttpContext context, NpgsqlDataSource source, string purpose,
        Credential password, Credential? recovery)
    {
        await using var db = await source.OpenConnectionAsync();
        await using var tx = await db.BeginTransactionAsync();
        var account = await Authorize(db, context, purpose, lockAccount: true);
        if (account is null) return Results.Unauthorized();

        await db.Execute("""
            UPDATE accounts SET generation = generation + 1, password_record = @p1, password_wrap = @p2,
                recovery_record = COALESCE(@p3, recovery_record), recovery_wrap = COALESCE(@p4, recovery_wrap)
            WHERE id = @p0
            """, account.Id, password.Record, password.Wrap, recovery?.Record, recovery?.Wrap);
        await db.Execute("DELETE FROM sessions WHERE account_id = @p0", account.Id);
        var token = await Issue(db, account with { Generation = account.Generation + 1 }, "password");
        await tx.CommitAsync();
        return Results.Ok(new { accountId = account.Id, token });
    }

    private static async Task<IResult> Logout(HttpContext context, NpgsqlDataSource source)
    {
        if (TokenHash(context) is { } hash)
        {
            await using var db = await source.OpenConnectionAsync();
            await db.Execute("DELETE FROM sessions WHERE token_hash = @p0", hash);
        }
        return Results.NoContent();
    }

    private static string? TokenHash(HttpContext context)
    {
        var header = context.Request.Headers.Authorization.ToString();
        return header.Length == 71 && header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)
            ? Tokens.Hash(header[7..]) : null;
    }

    internal static async Task<Account?> Authorize(NpgsqlConnection db, HttpContext context, string purpose = "password",
        bool lockAccount = false)
    {
        if (TokenHash(context) is not { } hash) return null;
        var sql = """
            SELECT a.id, a.generation FROM sessions s JOIN accounts a ON a.id = s.account_id
            WHERE s.token_hash = @p0 AND s.purpose = @p1 AND s.expires_at > now() AND s.generation = a.generation
            """;
        if (lockAccount) sql += " FOR UPDATE OF a";
        await using var command = db.Sql(sql, hash, purpose);
        await using var reader = await command.ExecuteReaderAsync();
        return await reader.ReadAsync() ? new Account(reader.GetGuid(0), reader.GetInt32(1)) : null;
    }

    private static async Task<string> Issue(NpgsqlConnection db, Account account, string purpose)
    {
        var token = Tokens.Create();
        await db.Execute("DELETE FROM sessions WHERE account_id = @p0 AND expires_at <= now()", account.Id);
        var expires = DateTime.UtcNow.Add(purpose == "recovery" ? TimeSpan.FromMinutes(10) : TimeSpan.FromHours(8));
        await db.Execute("""
            INSERT INTO sessions (token_hash, account_id, generation, purpose, expires_at) VALUES (@p0, @p1, @p2, @p3, @p4)
            """, Tokens.Hash(token), account.Id, account.Generation, purpose, expires);
        return token;
    }
}
