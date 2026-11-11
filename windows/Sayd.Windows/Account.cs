using System;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Threading.Tasks;

namespace Sayd;

/// Who is signed in, which plan they're on, and how many cloud words they've used this week (Account.swift).
/// The server's numbers win; a copy is kept in memory while Sayd runs.
internal static class Account
{
    public static string? Name { get; private set; }
    public static string? Email { get; private set; }
    public static string Method { get; private set; } = "email";
    /// free, pro or founder.
    public static string Plan { get; private set; } = "free";
    /// monthly or yearly.
    public static string Billing { get; private set; } = "monthly";
    public static DateTime? RenewsAt { get; private set; }
    /// Pro was cancelled but runs until the end of the paid period.
    public static DateTime? EndsAt { get; private set; }
    public static int? FounderSeat { get; private set; }
    public static int? PaidCents { get; private set; }
    public static bool IsAdmin { get; private set; }
    public static int CloudWords { get; private set; }
    private static string weekKey = CurrentWeekKey;

    /// Raised on the UI thread whenever the plan or the week's words change.
    public static event Action? Changed;

    public static bool SignedIn => Name != null;
    public static bool IsPro => Plan != "free";
    /// Pro from a gift or a pass: paid once, ends on EndsAt, nothing renews.
    public static bool OnPass => Plan == "pro" && Billing == "pass";
    public static string PlanTitle => Plan switch { "pro" => "Pro", "founder" => "Founding member", _ => "Free" };
    public static int CloudLeft => Math.Max(0, Pricing.FreeCloudWords - CloudWords);
    public static double UsedFraction => Math.Min(1, (double)CloudWords / Pricing.FreeCloudWords);

    /// Free plan and this week's cloud words are used up.
    public static bool LimitReached { get { RefreshWeek(); return !IsPro && CloudWords >= Pricing.FreeCloudWords; } }
    public static bool CanUseCloud => !LimitReached;

    /// Polish, Structure and your own style settings are part of Pro. Pidgin to English and Instant stay free.
    /// Free gets a weekly taste: Pro styles work until this week's taste words are used.
    public static bool Allows(string mode) => IsPro || mode == "instant" || mode == "pidgin" || TasteLeft > 0;

    // MARK: The weekly taste of Pro (Yves, 9 Nov 2026, the same as the Mac)

    /// Free: Polish, Structure and Pidgin written to Pro quality for this many words a week, then Instant (and plain
    /// Pidgin) until Monday.
    public const int WeeklyProTaste = 1_000;

    public static int TasteWords
    {
        get
        {
            var s = Settings.Current;
            if (s.TasteWeek != CurrentWeekKey) { s.TasteWeek = CurrentWeekKey; s.TasteWords = 0; s.Save(); }
            return s.TasteWords;
        }
    }

    public static int TasteLeft => IsPro ? 0 : Math.Max(0, WeeklyProTaste - TasteWords);

    /// Pidgin written to Structure quality: Pro, or Free with taste left. Otherwise a plain translation.
    public static bool RichPidgin => IsPro || TasteLeft > 0;

    /// A dictation in this style uses the weekly taste of Pro (Free only).
    public static bool UsesTaste(string mode) => !IsPro && (mode is "polish" or "structure" or "pidgin") && TasteLeft > 0;

    /// Counts words written with a Pro style on Free. Returns true when this one used up the week's taste.
    public static bool AddTasteWords(int words)
    {
        if (IsPro || words <= 0) return false;
        int before = TasteWords;
        var s = Settings.Current;
        s.TasteWords = before + words;
        s.Save();
        Changed?.Invoke();
        return before < WeeklyProTaste && s.TasteWords >= WeeklyProTaste;
    }

    public static string Initials
    {
        get
        {
            var parts = (Name ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var s = string.Concat(System.Linq.Enumerable.Take(parts, 2).Select(p => char.ToUpperInvariant(p[0])));
            return s.Length == 0 ? "S" : s;
        }
    }

    public static string SignedInLine => $"{Email} · Signed in with {(Method == "google" ? "Google" : Method == "apple" ? "Apple" : "email")}";

    // MARK: Weeks

    private static string CurrentWeekKey
    {
        get
        {
            var now = DateTime.Now;
            return $"{ISOWeek.GetYear(now)}-{ISOWeek.GetWeekOfYear(now)}";
        }
    }

    /// Starts a fresh count when a new week has begun.
    private static void RefreshWeek()
    {
        var key = CurrentWeekKey;
        if (key == weekKey) return;
        weekKey = key;
        CloudWords = 0;
    }

    /// Start of next Monday, when cloud words come back.
    public static DateTime NextMonday
    {
        get { var d = DateTime.Today.AddDays(1); while (d.DayOfWeek != DayOfWeek.Monday) d = d.AddDays(1); return d; }
    }

    // MARK: Server replies

    private static DateTime? Time(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number ? DateTimeOffset.FromUnixTimeMilliseconds((long)(v.GetDouble() * 1000)).LocalDateTime : null;

    private static int? Int(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetInt32() : null;

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    /// Any account reply: sign-in, /v1/me, PATCH /v1/me, billing resume.
    public static void Apply(JsonElement r)
    {
        try
        {
            bool wasSignedIn = Name != null;
            if (r.TryGetProperty("user", out var u))
            {
                Name = Str(u, "name") ?? Name;
                Email = Str(u, "email") ?? Email;
                Method = Str(u, "method") ?? Method;
            }
            IsAdmin = r.TryGetProperty("isAdmin", out var a) && a.ValueKind == JsonValueKind.True;
            if (r.TryGetProperty("plan", out var p) && p.ValueKind == JsonValueKind.Object)
            {
                string before = Plan;
                Plan = Str(p, "plan") ?? "free";
                Billing = Str(p, "billing") ?? "monthly";
                RenewsAt = Time(p, "renewsAt");
                EndsAt = Time(p, "endsAt");
                FounderSeat = Int(p, "founderSeat");
                PaidCents = Int(p, "priceCents");
                bool justGifted = (DateTime.Now - giftOpenedAt).TotalSeconds < 120;
                if (before == "free" && Plan != "free" && waitingForPayment && !justGifted) Upgraded?.Invoke(Plan == "founder");
                var st = Settings.Current;
                if (Plan != "free" && st.ProSince == null) { st.ProSince = DateTime.Now; st.Save(); }
                if (Plan == "free" && st.ProSince != null) { st.ProSince = null; st.Save(); }
            }
            if (r.TryGetProperty("usage", out var usage)) SyncUsage(usage, withTaste: true);
            // A gift link that came while signed out opens as soon as someone signs in.
            if (!wasSignedIn && Name != null && Settings.Current.PendingGift != null) OpenPendingGift();
        }
        catch (Exception e) { App.Log(e); }
        Changed?.Invoke();
    }

    // MARK: Gifts (2c78ddb on the Mac, Yves 9 Nov 2026)

    /// A gift that was just opened: how long, until when, who it's from, and whether it added on to a pass.
    public sealed record GiftOpened(int Months, DateTime EndsAt, string FromName, bool Extended)
    {
        public string From => string.IsNullOrWhiteSpace(FromName) ? "Someone" : FromName.Trim();
    }

    /// A gift was opened (from Plan and account or a gift link).
    public static event Action<GiftOpened>? GiftWasOpened;
    /// A gift from a link couldn't be opened. The reason, in plain words.
    public static event Action<string>? GiftFailed;
    private static DateTime giftOpenedAt = DateTime.MinValue;

    /// The website's gift page. Give Pro as a gift opens it in the browser.
    public const string GiftPage = "https://getsayd.xyz/gift";

    /// Opens a gift with its code. Throws the server's reason in plain words.
    public static async Task<GiftOpened> OpenGift(string code)
    {
        code = code.Trim();
        if (code.Length == 0) throw new SaydApi.ApiError("empty", "Type your code.");
        giftOpenedAt = DateTime.Now;
        lastRefresh = DateTime.Now;
        var r = await SaydApi.Post("/v1/gift/redeem", new { code });
        if (r.TryGetProperty("account", out var acc)) Apply(acc);
        Settings.Current.PendingGift = null;
        Settings.Current.Save();
        var o = r.GetProperty("opened");
        var opened = new GiftOpened(Int(o, "months") ?? 0,
            o.TryGetProperty("endsAt", out var e) && e.ValueKind == JsonValueKind.Number ? DateTimeOffset.FromUnixTimeMilliseconds((long)(e.GetDouble() * 1000)).LocalDateTime : DateTime.Now,
            Str(o, "fromName") ?? "", o.TryGetProperty("extended", out var x) && x.ValueKind == JsonValueKind.True);
        GiftWasOpened?.Invoke(opened);
        return opened;
    }

    /// A sayd://gift?code=… link: opens it now, or keeps it until someone signs in.
    public static void ReceiveGift(string code)
    {
        if (!SignedIn || SaydApi.Token == null)
        {
            Settings.Current.PendingGift = code;
            Settings.Current.Save();
            return;
        }
        _ = Open();
        async Task Open()
        {
            try { await OpenGift(code); }
            catch (Exception e) { GiftFailed?.Invoke(e.Message); }
        }
    }

    private static void OpenPendingGift()
    {
        if (Settings.Current.PendingGift is not string code || SaydApi.Token == null) return;
        Settings.Current.PendingGift = null;
        Settings.Current.Save();
        ReceiveGift(code);
    }

    /// The server's count is the true one.
    /// `withTaste`: also take the server's taste count. Only from the account check and refusals, never from a
    /// successful rewrite, because the app counts that dictation's taste itself once it's pasted.
    public static void SyncUsage(JsonElement usage, bool withTaste = false)
    {
        RefreshWeek();
        if (usage.ValueKind != JsonValueKind.Object) return;
        bool wasUnder = CloudWords < Pricing.FreeCloudWords;
        if (Int(usage, "words") is int words) CloudWords = words;
        // The taste of Pro is counted by the server since 11 Nov 2026 and follows the account, so a reinstall or a
        // second computer doesn't start it again. Only the account check and refusals call this, so a dictation the
        // app has just counted itself is never counted twice.
        if (withTaste && usage.TryGetProperty("taste", out var taste) && taste.ValueKind == JsonValueKind.Object
            && Int(taste, "words") is int tasted && tasted > TasteWords)
        {
            Settings.Current.TasteWords = tasted;
            Settings.Current.Save();
        }
        Changed?.Invoke();
        // Crossing the line shows the limit sheet once a week.
        if (!IsPro && wasUnder && CloudWords >= Pricing.FreeCloudWords && Settings.Current.LimitSheetWeek != weekKey)
        {
            Settings.Current.LimitSheetWeek = weekKey;
            Settings.Current.Save();
            LimitCrossed?.Invoke();
        }
    }

    /// The week's cloud words just ran out (show the limit sheet).
    public static event Action? LimitCrossed;
    /// The plan went up after a checkout. True for a founding member.
    public static event Action<bool>? Upgraded;

    public static void Forget()
    {
        Name = null; Email = null; Plan = "free"; RenewsAt = null; EndsAt = null; FounderSeat = null; PaidCents = null; IsAdmin = false;
        Changed?.Invoke();
    }

    /// Fetches the plan, this week's words and today's prices.
    /// Checks the account with the server when the last check is over an hour old. Called when you dictate, so a
    /// Sayd that only lives in the tray still learns that it was signed out or that the plan changed.
    public static void RefreshIfStale()
    {
        if (SaydApi.Token == null || (DateTime.Now - lastRefresh).TotalSeconds < 3600) return;
        _ = Refresh();
    }

    public static async Task Refresh()
    {
        lastRefresh = DateTime.Now;
        await Pricing.Refresh();
        try { await SaydApi.Account(); }
        catch (Exception e) { App.Log(e); }
        Changed?.Invoke();
    }

    // MARK: Paying (Polar, in the browser)

    private static bool waitingForPayment;
    private static DateTime lastRefresh = DateTime.MinValue;

    /// monthly, yearly or founder: opens Polar's checkout in the default browser.
    public static async Task OpenCheckout(string purchase)
    {
        var r = await SaydApi.Post("/v1/billing/checkout", new { plan = purchase });
        waitingForPayment = true;
        await Windows.System.Launcher.LaunchUriAsync(new Uri(r.GetProperty("url").GetString()!));
    }

    /// Polar's customer portal: change card, see invoices, cancel.
    public static async Task OpenBillingPortal()
    {
        var r = await SaydApi.Post("/v1/billing/portal", null);
        waitingForPayment = true;
        await Windows.System.Launcher.LaunchUriAsync(new Uri(r.GetProperty("url").GetString()!));
    }

    /// Undoes a cancellation that hasn't taken effect yet, so Pro renews again.
    public static async Task ResumePro() => Apply(await SaydApi.Post("/v1/billing/resume", null));

    /// Deletes the account on the server and signs out here. History, Dictionary and settings stay on this PC.
    public static async Task DeleteAccount()
    {
        await SaydApi.Delete("/v1/me");
        SaydApi.Token = null;
        Forget();
    }

    /// When Sayd comes to the front after a checkout, check the plan again (Polar's webhook can take a few seconds).
    public static async void RefreshAfterPayment()
    {
        if (!waitingForPayment && (DateTime.Now - lastRefresh).TotalMinutes < 5) return;
        string before = Plan;
        for (int attempt = 0; attempt < (waitingForPayment ? 5 : 1); attempt++)
        {
            if (attempt > 0) await Task.Delay(3000);
            await Refresh();
            if (Plan != before) break;
        }
        waitingForPayment = false;
    }
}
