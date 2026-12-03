package com.yveskwameh.sayd

import android.content.ContentValues
import android.content.Context
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile
import java.text.SimpleDateFormat
import java.util.Collections
import java.util.Date
import java.util.Locale

/**
 * Every recording, kept on the phone (Yves, 3 Dec 2026). Never on Sayd's server: the audio only goes there to become
 * words, as before.
 *
 * Why: an 11-minute dictation was lost. The server takes at most 12 MB (about 6 minutes), it said "too long", and the
 * recording only lived in memory, so it was thrown away. Now:
 *   - The recording is written to a file while the person talks (Sink), so a crash, Android closing Sayd or a dead
 *     battery leaves it safe. One left unfinished is found the next time Sayd starts (recover) and kept as failed.
 *   - Long recordings go to the server in pieces of about 3 minutes, cut at a pause (pieces), so there's no length limit.
 *   - A recording that didn't go through is kept, for any reason, until it's tried again or deleted. Every one, not
 *     only the last.
 *   - One that went through is squeezed to AAC (.m4a, about 0.25 MB a minute) and kept for the person's chosen time
 *     (30 days by default, Settings › AI and privacy › Recordings), so it can be played and downloaded from History.
 *
 * Files live in filesDir/recordings: <id>.wav (16 kHz mono 16-bit, a normal WAV), <id>.m4a once squeezed, and
 * <id>.json with what it is. The id is the time it started.
 */
object Recordings {
    const val RATE = 16_000
    private const val HEADER = 44L

    /** Statuses: recording (the mic is on), working (being turned into words), failed, done. */
    data class Rec(
        val id: Long, val app: String?, val mode: String, val secs: Double, val status: String,
        val reason: String, val entry: Long, val file: File?,
    ) {
        val failed get() = status == "failed"
    }

    /** Recordings this run of Sayd is still using. Anything else left "recording" or "working" was cut off. */
    private val active: MutableSet<Long> = Collections.synchronizedSet(HashSet())

    fun dir(c: Context): File = File(c.filesDir, "recordings").apply { mkdirs() }
    private fun wav(c: Context, id: Long) = File(dir(c), "$id.wav")
    private fun m4a(c: Context, id: Long) = File(dir(c), "$id.m4a")
    private fun meta(c: Context, id: Long) = File(dir(c), "$id.json")

    // MARK: Recording to a file

    /** Starts a new recording file. The Recorder writes into the returned sink. */
    @Synchronized
    fun begin(c: Context, app: String?, mode: String): Sink {
        var id = System.currentTimeMillis()
        while (meta(c, id).exists()) id++
        active.add(id)
        save(c, Rec(id, app, mode, 0.0, "recording", "", 0L, null))
        return Sink(id, wav(c, id))
    }

    /**
     * The open WAV file. Sound goes straight to the file as it comes (so Android closing Sayd can't lose it), and the
     * WAV's length fields are brought up to date every couple of seconds, so even a half-finished file plays.
     */
    class Sink internal constructor(val id: Long, val file: File) {
        private val out = RandomAccessFile(file, "rw")
        private var lastSync = SystemClock.elapsedRealtime()
        @Volatile var bytes = 0L
            private set
        private var closed = false

        init {
            out.setLength(0)
            out.write(header(0))
        }

        @Synchronized
        fun write(b: ByteArray, n: Int) {
            if (closed) return
            out.write(b, 0, n)
            bytes += n
            val now = SystemClock.elapsedRealtime()
            if (now - lastSync > 2_000) {
                lastSync = now
                patch(out, bytes)
                out.seek(HEADER + bytes)
                try { out.fd.sync() } catch (_: Exception) {}
            }
        }

        @Synchronized
        fun close() {
            if (closed) return
            closed = true
            try {
                patch(out, bytes)
                out.fd.sync()
            } catch (_: Exception) {
            }
            out.close()
        }

        val seconds: Float get() = bytes / (RATE * 2f)
    }

    // MARK: What each recording is

    @Synchronized
    fun save(c: Context, r: Rec) {
        val o = JSONObject().put("id", r.id).put("app", r.app ?: "").put("mode", r.mode).put("secs", r.secs)
            .put("status", r.status).put("reason", r.reason).put("entry", r.entry)
        val f = meta(c, r.id)
        val tmp = File(f.path + ".tmp")
        tmp.writeText(o.toString())
        tmp.renameTo(f)
    }

    fun get(c: Context, id: Long): Rec? {
        val f = meta(c, id)
        if (!f.exists()) return null
        return try {
            val o = JSONObject(f.readText())
            val audio = m4a(c, id).takeIf { it.exists() } ?: wav(c, id).takeIf { it.exists() }
            Rec(id, o.optString("app").ifEmpty { null }, o.optString("mode"), o.optDouble("secs", 0.0), o.optString("status"),
                o.optString("reason"), o.optLong("entry"), audio)
        } catch (_: Exception) {
            null
        }
    }

    /** Every recording on the phone, newest first. */
    fun all(c: Context): List<Rec> =
        (dir(c).listFiles { f -> f.name.endsWith(".json") } ?: emptyArray())
            .mapNotNull { it.name.removeSuffix(".json").toLongOrNull() }
            .mapNotNull { get(c, it) }
            .sortedByDescending { it.id }

    fun failed(c: Context): List<Rec> = all(c).filter { it.failed && it.file != null }

    /** The recording kept with a History dictation, by the dictation's time. */
    fun forEntries(c: Context): Map<Long, Rec> = all(c).filter { it.status == "done" && it.entry != 0L && it.file != null }.associateBy { it.entry }

    fun update(c: Context, id: Long, change: (Rec) -> Rec) {
        val r = get(c, id) ?: return
        save(c, change(r))
    }

    fun working(c: Context, id: Long, secs: Double) = update(c, id) { it.copy(status = "working", secs = secs) }

    fun fail(c: Context, id: Long, reason: String) {
        update(c, id) { it.copy(status = "failed", reason = reason) }
        active.remove(id)
        Store.noteFailure(c, reason)
    }

    /**
     * It went through and is in History as `entry`. Kept for the chosen time, squeezed to .m4a in the background; with
     * "Only ones that fail" it's deleted now.
     */
    fun done(c: Context, id: Long, entry: Long) {
        active.remove(id)
        if (keepDays(c) == 0) { delete(c, id); return }
        update(c, id) { it.copy(status = "done", entry = entry, reason = "") }
        Thread { compress(c, id) }.start()
    }

    /** Nothing was said in it: the file goes. */
    fun discard(c: Context, id: Long) {
        active.remove(id)
        delete(c, id)
    }

    @Synchronized
    fun delete(c: Context, id: Long) {
        active.remove(id)
        wav(c, id).delete()
        m4a(c, id).delete()
        File(dir(c), "$id.m4a.tmp").delete()
        meta(c, id).delete()
    }

    /** Recordings of dictations that went through (failed ones are only deleted one by one, on purpose). */
    fun deleteDone(c: Context) = all(c).filter { it.status == "done" }.forEach { delete(c, it.id) }

    fun bytesUsed(c: Context): Long = (dir(c).listFiles() ?: emptyArray()).sumOf { it.length() }

    /**
     * Run when Sayd starts. A recording left "recording" or "working" by an earlier run was cut off (Android closed
     * Sayd, the phone restarted): its WAV gets its real length and it's kept as failed, so it can be tried again.
     * Recordings past the keep time go, and so do ones whose dictation left History.
     */
    fun tidy(c: Context) {
        try {
            moveOldFailed(c)
            val inHistory = Store.history(c).map { it.time }.toHashSet()
            val keep = keepDays(c)
            val now = System.currentTimeMillis()
            // Audio with no note of what it is (deleted while it was being squeezed) goes.
            for (f in dir(c).listFiles() ?: emptyArray()) {
                val id = f.name.substringBefore('.').toLongOrNull() ?: continue
                if (!f.name.endsWith(".json") && !meta(c, id).exists() && id !in active) f.delete()
            }
            for (r in all(c)) {
                when {
                    (r.status == "recording" || r.status == "working") && r.id !in active -> {
                        val f = wav(c, r.id)
                        if (!f.exists() || f.length() <= HEADER + RATE) { delete(c, r.id); continue }
                        RandomAccessFile(f, "rw").use { patch(it, it.length() - HEADER) }
                        save(c, r.copy(status = "failed", secs = (f.length() - HEADER) / (RATE * 2.0), reason = "Sayd was closed before it finished"))
                        SaydLog.add("recordings: kept one that was cut off (${r.id})")
                    }
                    r.status == "done" && (r.entry !in inHistory || (keep > 0 && now - r.id > keep * 86_400_000L) || keep == 0) -> delete(c, r.id)
                    r.status == "done" && r.file?.extension == "wav" -> compress(c, r.id)
                    r.file == null && r.id !in active -> delete(c, r.id)
                }
            }
        } catch (e: Exception) {
            SaydLog.add("recordings: tidy failed ${e.javaClass.simpleName}: ${e.message}")
        }
    }

    /** Before 3 Dec 2026 one failed recording was kept as failed.wav for 24 hours. It moves here, kept until dealt with. */
    private fun moveOldFailed(c: Context) {
        val prefs = c.getSharedPreferences("sayd", Context.MODE_PRIVATE)
        val raw = prefs.getString("failed", null)
        val old = File(c.filesDir, "failed.wav")
        if (raw != null && old.exists()) {
            try {
                val o = JSONObject(raw)
                var id = o.optLong("time", System.currentTimeMillis())
                while (meta(c, id).exists()) id++
                if (old.renameTo(wav(c, id))) {
                    save(c, Rec(id, o.optString("app").ifEmpty { null }, o.optString("mode"), (wav(c, id).length() - HEADER) / (RATE * 2.0),
                        "failed", o.optString("reason"), 0L, null))
                }
            } catch (_: Exception) {
            }
        }
        if (raw != null) prefs.edit().remove("failed").apply()
        old.delete()
    }

    // MARK: How long to keep them (Settings › AI and privacy › Recordings)

    /** Days to keep recordings that went through: 7, 30 (default), -1 until deleted, 0 only ones that fail. */
    fun keepDays(c: Context): Int = c.getSharedPreferences("sayd", Context.MODE_PRIVATE).getInt("keepRecordings", 30)
    fun setKeepDays(c: Context, days: Int) {
        c.getSharedPreferences("sayd", Context.MODE_PRIVATE).edit().putInt("keepRecordings", days).apply()
        Thread { tidy(c) }.start()
    }

    // MARK: Pieces for the server

    /** Up to this long goes in one piece (4 minutes, about 7.7 MB; the server takes up to 12 MB). */
    private const val ONE_PIECE = 240 * RATE

    /** Pieces are cut at the quietest moment between 2.5 and 3.5 minutes in, so no word is split. */
    private const val CUT_FROM = 150 * RATE
    private const val CUT_TO = 210 * RATE

    /** Sample ranges to send, start inclusive, end exclusive. */
    fun pieces(file: File): List<LongRange> {
        val total = (file.length() - HEADER) / 2
        if (total <= 0) return emptyList()
        val out = ArrayList<LongRange>()
        var start = 0L
        RandomAccessFile(file, "r").use { f ->
            while (total - start > ONE_PIECE) {
                val cut = quietest(f, start + CUT_FROM, minOf(start + CUT_TO, total))
                out.add(start until cut)
                start = cut
            }
        }
        out.add(start until total)
        return out
    }

    /** The middle of the quietest half second between `from` and `to` (samples), in 20 ms steps. */
    private fun quietest(f: RandomAccessFile, from: Long, to: Long): Long {
        val frame = RATE / 50 // 20 ms
        val n = ((to - from) / frame).toInt()
        if (n < 30) return to
        val bytes = ByteArray(n * frame * 2)
        f.seek(HEADER + from * 2)
        val got = f.read(bytes)
        val frames = (maxOf(got, 0) / 2 / frame)
        if (frames < 30) return to
        val energy = DoubleArray(frames)
        for (i in 0 until frames) {
            var sum = 0.0
            for (j in 0 until frame) {
                val k = (i * frame + j) * 2
                val v = ((bytes[k].toInt() and 0xFF) or (bytes[k + 1].toInt() shl 8)).toShort().toInt()
                sum += v.toDouble() * v
            }
            energy[i] = sum
        }
        val span = 25 // 0.5 s
        var run = 0.0
        for (i in 0 until span) run += energy[i]
        var best = run
        var bestAt = 0
        for (i in span until frames) {
            run += energy[i] - energy[i - span]
            if (run < best) { best = run; bestAt = i - span + 1 }
        }
        return from + (bestAt + span / 2).toLong() * frame
    }

    /** One piece as its own WAV file in memory. */
    fun pieceWav(file: File, range: LongRange): ByteArray {
        val len = ((range.last + 1 - range.first) * 2).toInt()
        val data = ByteArray(len)
        RandomAccessFile(file, "r").use { f ->
            f.seek(HEADER + range.first * 2)
            f.readFully(data)
        }
        return header(len.toLong()) + data
    }

    // MARK: WAV header

    private fun header(dataBytes: Long): ByteArray {
        val h = java.nio.ByteBuffer.allocate(HEADER.toInt()).order(java.nio.ByteOrder.LITTLE_ENDIAN)
        h.put("RIFF".toByteArray()).putInt((36 + dataBytes).toInt()).put("WAVE".toByteArray())
        h.put("fmt ".toByteArray()).putInt(16).putShort(1).putShort(1).putInt(RATE).putInt(RATE * 2).putShort(2).putShort(16)
        h.put("data".toByteArray()).putInt(dataBytes.toInt())
        return h.array()
    }

    /** Writes the real lengths into a WAV's header. Leaves the file position wherever it ends up. */
    private fun patch(f: RandomAccessFile, dataBytes: Long) {
        fun le(v: Long) = byteArrayOf((v and 0xFF).toByte(), (v shr 8 and 0xFF).toByte(), (v shr 16 and 0xFF).toByte(), (v shr 24 and 0xFF).toByte())
        f.seek(4); f.write(le(36 + dataBytes))
        f.seek(40); f.write(le(dataBytes))
    }

    // MARK: Squeezing a kept recording to .m4a (AAC, 32 kbit/s mono, about 0.25 MB a minute)

    /** Its own lock, so a long squeeze never holds up starting a new recording. */
    private val squeezing = Any()

    fun compress(c: Context, id: Long) = synchronized(squeezing) { squeeze(c, id) }

    private fun squeeze(c: Context, id: Long) {
        val src = wav(c, id)
        if (!src.exists() || m4a(c, id).exists()) return
        val tmp = File(dir(c), "$id.m4a.tmp")
        var codec: MediaCodec? = null
        var muxer: MediaMuxer? = null
        try {
            val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, RATE, 1).apply {
                setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
                setInteger(MediaFormat.KEY_BIT_RATE, 32_000)
                setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16_384)
            }
            val enc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
            codec = enc
            enc.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            enc.start()
            val mux = MediaMuxer(tmp.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            muxer = mux
            var track = -1
            var started = false
            val info = MediaCodec.BufferInfo()
            RandomAccessFile(src, "r").use { input ->
                input.seek(HEADER)
                val chunk = ByteArray(8_192)
                var read = 0L
                var inputDone = false
                var outputDone = false
                while (!outputDone) {
                    if (!inputDone) {
                        val i = enc.dequeueInputBuffer(10_000)
                        if (i >= 0) {
                            val buf = enc.getInputBuffer(i)!!
                            buf.clear()
                            val n = input.read(chunk, 0, minOf(chunk.size, buf.remaining()) and 1.inv())
                            val pts = read / 2 * 1_000_000L / RATE
                            if (n <= 0) {
                                enc.queueInputBuffer(i, 0, 0, pts, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                                inputDone = true
                            } else {
                                buf.put(chunk, 0, n)
                                enc.queueInputBuffer(i, 0, n, pts, 0)
                                read += n
                            }
                        }
                    }
                    val o = enc.dequeueOutputBuffer(info, 10_000)
                    if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        track = mux.addTrack(enc.outputFormat)
                        mux.start()
                        started = true
                    } else if (o >= 0) {
                        val ob = enc.getOutputBuffer(o)!!
                        if (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0) info.size = 0
                        if (info.size > 0 && started) {
                            ob.position(info.offset)
                            ob.limit(info.offset + info.size)
                            mux.writeSampleData(track, ob, info)
                        }
                        enc.releaseOutputBuffer(o, false)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
                    }
                }
            }
            mux.stop()
            if (tmp.length() > 0 && tmp.renameTo(m4a(c, id))) src.delete()
        } catch (e: Exception) {
            SaydLog.add("recordings: couldn't squeeze $id (${e.javaClass.simpleName}), kept the WAV")
            tmp.delete()
        } finally {
            try { codec?.stop() } catch (_: Exception) {}
            try { codec?.release() } catch (_: Exception) {}
            try { muxer?.release() } catch (_: Exception) {}
        }
    }

    // MARK: Download

    /**
     * Copies the recording into Downloads/Sayd, where the Files app, a computer over USB and other apps find it. No
     * permission needed on Android 10 and up (MediaStore). Returns the file name, or null if it didn't work.
     */
    fun download(c: Context, id: Long): String? {
        val r = get(c, id) ?: return null
        val f = r.file ?: return null
        val ext = f.extension
        val name = "Sayd " + SimpleDateFormat("yyyy-MM-dd 'at' HH.mm.ss", Locale.US).format(Date(id)) + "." + ext
        return try {
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, if (ext == "m4a") "audio/mp4" else "audio/wav")
                put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Sayd")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val resolver = c.contentResolver
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return null
            resolver.openOutputStream(uri)?.use { out -> f.inputStream().use { it.copyTo(out) } } ?: return null
            values.clear()
            values.put(MediaStore.MediaColumns.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            SaydLog.add("recordings: downloaded $id as $ext")
            name
        } catch (e: Exception) {
            SaydLog.add("recordings: download failed ${e.javaClass.simpleName}: ${e.message}")
            null
        }
    }

    /** "1:05" or "11:02" for a length in seconds. */
    fun length(secs: Double): String {
        val s = secs.toInt()
        return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
    }

    /** "34 MB" for the Settings line. */
    fun size(bytes: Long): String = when {
        bytes < 1_000_000 -> "${(bytes + 999) / 1000} KB"
        bytes < 1_000_000_000 -> "${(bytes + 500_000) / 1_000_000} MB"
        else -> "%.1f GB".format(bytes / 1e9)
    }
}
