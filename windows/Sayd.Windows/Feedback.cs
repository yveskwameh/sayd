using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.NetworkInformation;
using System.Threading.Tasks;

namespace Sayd;

/// Feedback and review moments, the same as Android build 22 and the Mac (Feedback.swift, Yves 22 Nov 2026). The
/// screens are in Pages/FeedbackSheets.cs, the thumbs on the pill in PillWindow. Everything goes to POST /v1/feedback
/// (backend feedback.ts): the admin dashboard's Feedback page, and an email to hello@getsayd.xyz when it has words
/// or ticks. A dictation's text is never sent, only its style and app, unless the person types it into the box.
///
/// The week question ("How was this week with Sayd?") is asked only at a success moment, when Sayd's window opens:
/// the 10th and 50th dictation that went through, a 7-day streak, the first week on Pro. Never within a day of a
/// failed dictation, never twice within 14 days, never again for 90 days after Great. Great opens the Microsoft Store
/// review page in the Store build (Yves: a store review where there is one). Okay and Not good open the feedback sheet.
internal static class Feedback
{
    /// Where the person was when they gave it, as the backend names it.
    public enum Source { Week, Thumbs, Sheet, Failed, Pro, Settings }
    public static string Key(Source s) => s.ToString().ToLowerInvariant();

    /// The tick chips, the backend's REASONS keys, in the order the sheet shows them.
    public static readonly (string Key, string Label)[] Reasons =
    {
        ("words", "Words came out wrong"),
        ("slow", "Too slow"),
        ("key", "The talk key"),
        ("pidgin", "Pidgin"),
        ("price", "Price of Pro"),
        ("other", "Something else"),
    };

    /// Where Great and Rate Sayd go. The Store build opens Sayd's review page in the Microsoft Store. The website
    /// build has no store, so it stays empty until Sayd has a public review page (Product Hunt after launch).
#if SAYD_STORE
    public static readonly Uri? ReviewUrl = new("ms-windows-store://review/?ProductId=9N8JV882W7RB");
#else
    public static readonly Uri? ReviewUrl = null;
#endif

    private static Settings S => Settings.Current;

    /// Sends it. Returns null when it went through, or a message for people. `details` is "Include app details":
    /// version, PC model and the last error, never the person's words.
    public static async Task<string?> Send(Source source, string? answer = null, IEnumerable<string>? reasons = null, string message = "",
                                           string? style = null, string? app = null, bool details = true, bool reviewed = false)
    {
        if (!Account.SignedIn) return "Sign in to send feedback.";
        var body = new Dictionary<string, object> { ["source"] = Key(source), ["details"] = details };
        if (answer != null) body["answer"] = answer;
        var picked = reasons?.ToArray() ?? Array.Empty<string>();
        if (picked.Length > 0) body["reasons"] = picked;
        var text = message.Trim();
        if (text.Length > 0) body["message"] = text.Length > 2000 ? text[..2000] : text;
        if (style != null) body["style"] = style;
        if (app != null) body["app"] = app;
        if (details && S.FeedbackLastError is string last) body["lastError"] = last;
        if (reviewed) body["reviewed"] = true;
        try
        {
            await SaydApi.Post("/v1/feedback", body);
            return null;
        }
        catch (SaydApi.ApiError e) { return e.Message; }
        catch (Exception)
        {
            return Online ? "Sayd's server didn't take it. Try again in a moment." : "No internet connection. Check your Wi-Fi, then try again.";
        }
    }

    // MARK: The week question

    /// The success moment to ask about now, or null. Marks nothing: call Asked once the question is on screen.
    public static string? MomentNow(int streak, bool isPro, int dictations)
    {
        if (!Account.SignedIn) return null;
        var now = DateTime.UtcNow;
        if (S.FeedbackLastFailureAt is DateTime f && now - f < TimeSpan.FromDays(1)) return null;
        var last = S.FeedbackWeekAskedAt ?? DateTime.MinValue;
        if (now - last < TimeSpan.FromDays(14)) return null;
        var used = S.FeedbackMoments;
        if (used.Contains("great") && now - last < TimeSpan.FromDays(90)) return null;
        if (isPro && S.FeedbackProSince == null) { S.FeedbackProSince = now; S.Save(); }
        if (!isPro && S.FeedbackProSince != null) { S.FeedbackProSince = null; S.Save(); }
        int good = GoodCount(dictations);
        if (good >= 10 && !used.Contains("good10")) return "good10";
        if (streak >= 7 && !used.Contains("streak7")) return "streak7";
        if (isPro && S.FeedbackProSince is DateTime since && now - since >= TimeSpan.FromDays(7) && !used.Contains("proWeek")) return "proWeek";
        if (good >= 50 && !used.Contains("good50")) return "good50";
        return null;
    }

    public static void Asked(string moment)
    {
        S.FeedbackWeekAskedAt = DateTime.UtcNow;
        Use(moment);
    }

    /// Someone said Great: no week question for 90 days.
    public static void SaidGreat() => Use("great");

    private static void Use(string moment)
    {
        if (!S.FeedbackMoments.Contains(moment)) S.FeedbackMoments.Add(moment);
        S.Save();
    }

    // MARK: Counts

    /// Dictations that went through on this PC, starting from the history the first time.
    public static int GoodCount(int seed)
    {
        if (S.FeedbackGood == null) { S.FeedbackGood = seed; S.Save(); }
        return S.FeedbackGood ?? seed;
    }

    public static void DictationWentThrough(int seed)
    {
        S.FeedbackGood = GoodCount(seed) + 1;
        S.Save();
    }

    /// A dictation didn't go through: no week question for a day, and the reason goes with "Include app details".
    public static void NoteFailure(string reason)
    {
        S.FeedbackLastFailureAt = DateTime.UtcNow;
        S.FeedbackLastError = reason.Length > 80 ? reason[..80] : reason;
        S.Save();
    }

    /// Thumbs on the pill after a paste: about 1 in 10, never two in a row, not in the first three.
    /// Sayd.exe --thumbs-next makes the next paste ask.
    public static bool ThumbsNow(int dictations)
    {
        if (S.FeedbackThumbsNext)
        {
            S.FeedbackThumbsNext = false;
            S.FeedbackSinceThumbs = 0;
            S.Save();
            return true;
        }
        if (GoodCount(dictations) < 3) return false;
        int n = S.FeedbackSinceThumbs + 1;
        bool ask = n >= 10 || (n >= 4 && Random.Shared.NextDouble() < 0.1);
        S.FeedbackSinceThumbs = ask ? 0 : n;
        S.Save();
        return ask;
    }

    /// Great, or Rate Sayd: opens the review page when there is one. Returns whether it opened.
    public static bool OpenReview()
    {
        if (ReviewUrl == null) return false;
        _ = Windows.System.Launcher.LaunchUriAsync(ReviewUrl);
        return true;
    }

    /// Whether this PC has a working network connection, so a failure can say "check your connection" instead of
    /// blaming Sayd's server.
    public static bool Online
    {
        get
        {
            try { return NetworkInterface.GetIsNetworkAvailable(); } catch { return true; }
        }
    }
}

/// The screens of the feedback flow, shown over Sayd's window (Overlays.Feedback in Pages/FeedbackSheets.cs).
internal abstract record FeedbackSheet
{
    /// The week question. Start is the answer already picked (Great when it opens, or the one picked before Back).
    public sealed record Week(string Moment, string Start = "great") : FeedbackSheet;
    /// The feedback sheet. FromWeek is set when it came from the week question, so Back goes there.
    public sealed record Tell(Feedback.Source Source, string? Answer = null, string? Style = null, string? App = null, string? FromWeek = null) : FeedbackSheet;
    public sealed record Thanks : FeedbackSheet;
}
