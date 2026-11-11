package com.yveskwameh.sayd

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Records 16 kHz mono 16-bit audio, the format the server's Whisper expects. */
class Recorder {
    private val rate = 16_000
    private var record: AudioRecord? = null
    private var thread: Thread? = null
    private val pcm = ByteArrayOutputStream()
    @Volatile private var running = false
    @Volatile var level = 0f
        private set
    /** True once anything louder than a quiet room was heard. All zeros means Android or the emulator muted the mic. */
    @Volatile var heardSound = false
        private set
    @Volatile private var peakSeen = 0

    /** Returns false if Android refused the microphone (for example, no while-in-use access). */
    @SuppressLint("MissingPermission")
    fun start(): Boolean {
        val min = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val r = try {
            AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, rate))
        } catch (e: Exception) {
            SaydLog.add("mic: could not create AudioRecord: ${e.message}")
            return false
        }
        if (r.state != AudioRecord.STATE_INITIALIZED) {
            SaydLog.add("mic: AudioRecord not initialised")
            r.release()
            return false
        }
        pcm.reset()
        r.startRecording()
        if (r.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
            SaydLog.add("mic: startRecording refused")
            r.release()
            return false
        }
        record = r
        running = true
        thread = Thread {
            val buf = ShortArray(1600)
            val bytes = ByteBuffer.allocate(buf.size * 2).order(ByteOrder.LITTLE_ENDIAN)
            var loudSeen = false
            while (running) {
                val n = r.read(buf, 0, buf.size)
                if (n <= 0) continue
                bytes.clear()
                var peak = 0
                for (i in 0 until n) {
                    bytes.putShort(buf[i])
                    peak = maxOf(peak, kotlin.math.abs(buf[i].toInt()))
                }
                level = peak / 32768f
                peakSeen = maxOf(peakSeen, peak)
                if (peak > 1500) {
                    loudSeen = true
                    heardSound = true
                }
                synchronized(pcm) { pcm.write(bytes.array(), 0, n * 2) }
            }
            // Android silences the mic for apps it doesn't consider in use: all zeros means we were muted.
            SaydLog.add((if (loudSeen) "mic: heard sound" else "mic: only silence (muted, or nothing said)") + ", loudest $peakSeen of 32767")
        }.also { it.start() }
        return true
    }

    /** Stops and returns the recording as a WAV file in memory. */
    fun stop(): ByteArray {
        running = false
        thread?.join(1000)
        record?.let {
            try {
                it.stop()
            } catch (_: Exception) {
            }
            it.release()
        }
        record = null
        val data = synchronized(pcm) { pcm.toByteArray() }
        return wav(data)
    }

    fun seconds(): Float = synchronized(pcm) { pcm.size() } / (rate * 2f)

    private fun wav(data: ByteArray): ByteArray {
        val h = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        h.put("RIFF".toByteArray()).putInt(36 + data.size).put("WAVE".toByteArray())
        h.put("fmt ".toByteArray()).putInt(16).putShort(1).putShort(1).putInt(rate).putInt(rate * 2).putShort(2).putShort(16)
        h.put("data".toByteArray()).putInt(data.size)
        return h.array() + data
    }
}
