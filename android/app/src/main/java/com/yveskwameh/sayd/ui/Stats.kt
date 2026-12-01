package com.yveskwameh.sayd.ui

import com.yveskwameh.sayd.Store
import java.util.Calendar
import kotlin.math.pow

/**
 * Numbers for Home and Progress, worked out from History on this phone. A port of the Mac's Stats.swift:
 * the same streak, week, XP and level rules, so a phone and a Mac show the same kind of numbers.
 * Built once per History change (SaydState keeps one), never on every frame.
 */
class Stats(private val history: List<Store.Entry>, val goal: Int = DAILY_GOAL) {
    private val wordsByDay = HashMap<Long, Int>()
    val totalWords: Int
    /** One point per word, plus 50 for every day you talked. */
    val xp: Int
    val level: Int

    init {
        var total = 0
        for (e in history) {
            val w = words(e.text)
            wordsByDay.merge(dayStart(e.time), w, Int::plus)
            total += w
        }
        totalWords = total
        xp = total + wordsByDay.size * 50
        var lv = 1
        while (xp >= xpFor(lv + 1)) lv++
        level = lv
    }

    val daysTalked get() = wordsByDay.size
    fun wordsOn(day: Long) = wordsByDay[dayStart(day)] ?: 0
    val wordsToday get() = wordsOn(System.currentTimeMillis())
    val goalProgress get() = if (goal > 0) (wordsToday.toFloat() / goal).coerceAtMost(1f) else 0f

    /** Days in a row with at least one dictation, counting today or yesterday as the latest. */
    val streak: Int
        get() {
            var day = dayStart(System.currentTimeMillis())
            if (!wordsByDay.containsKey(day)) day = addDays(day, -1)
            var n = 0
            while (wordsByDay.containsKey(day)) { n++; day = addDays(day, -1) }
            return n
        }

    val bestStreak: Int
        get() {
            var best = 0; var run = 0; var prev = 0L
            for (d in wordsByDay.keys.sorted()) {
                run = if (prev != 0L && addDays(prev, 1) == d) run + 1 else 1
                best = maxOf(best, run); prev = d
            }
            return best
        }

    /** Monday to Sunday of this week (or `weeksAgo` back), as the start of each day. */
    fun week(weeksAgo: Int = 0): List<Long> {
        val c = Calendar.getInstance().apply {
            firstDayOfWeek = Calendar.MONDAY
            timeInMillis = dayStart(System.currentTimeMillis())
            while (get(Calendar.DAY_OF_WEEK) != Calendar.MONDAY) add(Calendar.DAY_OF_YEAR, -1)
            add(Calendar.WEEK_OF_YEAR, -weeksAgo)
        }
        return (0 until 7).map { i -> addDays(c.timeInMillis, i) }
    }

    /** `measured` is true when at least one dictation this week has its real speaking time. */
    class Week(val words: Int, val speakMinutes: Double, val apps: Int, val daily: List<Int>, val count: Int = 0, val measured: Boolean = false) {
        /** Typing runs at about 40 words a minute. Talking is the time you spoke. */
        val savedMinutes get() = maxOf(0.0, words / 40.0 - speakMinutes)
        val pace get() = if (speakMinutes > 0.05) (words / speakMinutes).toInt() else 0
    }

    fun summary(weeksAgo: Int = 0): Week {
        val days = week(weeksAgo)
        val from = days.first(); val to = addDays(days.last(), 1)
        val list = history.filter { it.time in from until to }
        var words = 0
        var speak = 0.0
        for (e in list) {
            val w = words(e.text)
            words += w
            // Older entries have no speaking time, so they're estimated from typical talking speed, as the Mac does.
            speak += (if (e.secs > 0) e.secs else w / 2.5) / 60
        }
        return Week(words, speak, list.mapNotNull { it.app }.toSet().size, days.map { wordsOn(it) }, list.size, list.any { it.secs > 0 })
    }

    val levelProgress: Float
        get() {
            val low = xpFor(level); val high = xpFor(level + 1)
            return if (high > low) (xp - low).toFloat() / (high - low) else 0f
        }
    val xpToNext get() = xpFor(level + 1) - xp
    val levelTitle get() = TITLES[minOf(level - 1, TITLES.size - 1)]

    /** `how` says how to earn it, shown until it is (18 Nov 2026 review). */
    class Badge(val title: String, val icon: Int, val earned: Boolean, val how: String = "")

    val badges: List<Badge>
        get() {
            val cleanRun = history.any { words(it.text) >= 60 && words(it.raw) == words(it.text) }
            val best = bestStreak
            return listOf(
                Badge("First words", com.yveskwameh.sayd.R.drawable.hi_mic, history.isNotEmpty(), "Your first dictation"),
                Badge("7-day streak", com.yveskwameh.sayd.R.drawable.hi_fire, best >= 7, "Talk 7 days in a row"),
                Badge("10k words", com.yveskwameh.sayd.R.drawable.hi_medal, totalWords >= 10_000, "Say 10,000 words"),
                Badge("Zero fillers", com.yveskwameh.sayd.R.drawable.hi_star, cleanRun, "60 words without a stumble"),
                Badge("30-day streak", com.yveskwameh.sayd.R.drawable.hi_trophy, best >= 30, "Talk 30 days in a row"),
                Badge("100k words", com.yveskwameh.sayd.R.drawable.hi_crown, totalWords >= 100_000, "Say 100,000 words"),
            )
        }

    companion object {
        /** The Mac's default daily goal. */
        const val DAILY_GOAL = 1500
        private val TITLES = listOf(
            "New Voice", "Warming Up", "Clear Talker", "Steady Speaker", "Quick Thinker",
            "Smooth Talker", "Fluent Talker", "Smooth Speaker", "Voice Pro", "Word Wizard",
        )

        fun words(text: String) = text.split(Regex("\\s+")).count { it.isNotBlank() }
        fun xpFor(level: Int) = if (level <= 1) 0 else (500 * (level - 1).toDouble().pow(1.4)).toInt()

        fun dayStart(ms: Long): Long = Calendar.getInstance().apply {
            timeInMillis = ms
            set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        }.timeInMillis

        fun addDays(day: Long, n: Int): Long = Calendar.getInstance().apply { timeInMillis = day; add(Calendar.DAY_OF_YEAR, n) }.timeInMillis

        /** "12m" or "1h 20m", the Mac's HomeScreen.duration. */
        fun duration(minutes: Double): String {
            val m = Math.round(minutes).toInt()
            return if (m < 60) "${m}m" else "${m / 60}h ${m % 60}m"
        }
    }
}
