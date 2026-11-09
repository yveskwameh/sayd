using System;
using System.Collections.Generic;
using System.Linq;

namespace Sayd;

/// A moment worth marking: a new level, a streak milestone, a badge, today's goal, or just paid (Celebrations.swift).
internal sealed record Celebration(string Kind, int Number = 0, string Title = "", string Icon = "", int Streak = 0, bool Founder = false, int? Seat = null, Account.GiftOpened? Gift = null)
{
    public static Celebration LevelUp(int level, string title) => new("level", level, title, "hi-crown");
    public static Celebration StreakDays(int days) => new("streak", days, "", "hi-fire");
    public static Celebration Badge(string title, string icon) => new("badge", 0, title, icon);
    public static Celebration Goal(int words, int streak) => new("goal", words, "", "hi-target", streak);
    public static Celebration Pro(bool founder, int? seat) => new("pro", 0, "", "hi-sparkles", 0, founder, seat);
    /// A gift was opened: who it's from and how long Pro runs.
    public static Celebration GiftMoment(Account.GiftOpened g) => new("gift", g.Months, "", "hi-gift", Gift: g);

    /// Level ups, streaks and Pro get the full-window moment. Badges and goals get a card in the corner.
    public bool IsBig => Kind is "level" or "streak" or "pro" or "gift";

    /// The short version for the pill, when the window is closed.
    public string PillText => Kind switch
    {
        "level" => $"Level {Number}, {Title}",
        "streak" => $"{Number} days in a row",
        "badge" => $"New badge: {Title}",
        "goal" => $"Goal hit, {Number:N0} words",
        "gift" => $"A gift from {Gift?.From}: {Number} months of Pro",
        _ => Founder ? "You're a founding member" : "Welcome to Pro",
    };
}

/// Works out what's new after each dictation, and remembers what was already celebrated, so nothing pops up twice.
internal static class CelebrationCheck
{
    private static readonly int[] StreakMilestones = { 3, 7, 14, 30, 50, 100, 200, 365 };
    private static string DayKey => DateTime.Today.ToString("yyyy-M-d");

    /// Marks everything you've already reached as celebrated, the first time this runs.
    public static void Seed(Stats stats)
    {
        var s = Settings.Current;
        if (s.CelebrationsSeeded) return;
        s.CelebrationsSeeded = true;
        s.CelebratedLevel = stats.Level;
        s.CelebratedBadges = stats.Badges.Where(b => b.Earned).Select(b => b.Id).ToList();
        s.CelebratedStreak = stats.Streak;
        if (stats.WordsToday >= stats.Goal) s.CelebratedGoalDay = DayKey;
        s.Save();
    }

    public static List<Celebration> NewMoments(Stats before, Stats after)
    {
        var s = Settings.Current;
        var moments = new List<Celebration>();
        if (after.Level > Math.Max(before.Level, s.CelebratedLevel))
        {
            s.CelebratedLevel = after.Level;
            moments.Add(Celebration.LevelUp(after.Level, after.LevelTitle));
        }
        int streak = after.Streak;
        if (streak > before.Streak && StreakMilestones.Contains(streak) && s.CelebratedStreak != streak)
        {
            s.CelebratedStreak = streak;
            moments.Add(Celebration.StreakDays(streak));
        }
        var beforeEarned = before.Badges.Where(b => b.Earned).Select(b => b.Id).ToHashSet();
        foreach (var badge in after.Badges.Where(b => b.Earned && !beforeEarned.Contains(b.Id) && !s.CelebratedBadges.Contains(b.Id)))
        {
            s.CelebratedBadges.Add(badge.Id);
            // Streak badges are covered by the streak moment.
            if (badge.Id != "week" && badge.Id != "month") moments.Add(Celebration.Badge(badge.Title, badge.Icon));
        }
        if (before.WordsToday < after.Goal && after.WordsToday >= after.Goal && s.CelebratedGoalDay != DayKey)
        {
            s.CelebratedGoalDay = DayKey;
            moments.Add(Celebration.Goal(after.Goal, streak));
        }
        s.Save();
        return moments;
    }
}
