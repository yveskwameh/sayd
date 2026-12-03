package com.yveskwameh.sayd

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Records 16 kHz mono 16-bit audio, the format the server's Whisper expects, straight into a file on the phone
 * (Recordings.Sink, 3 Dec 2026). Before, it all sat in memory until a failure, so a long recording could be lost.
 */
class Recorder(val sink: Recordings.Sink) {
    private val rate = 16_000
    private var record: AudioRecord? = null
    private var thread: Thread? = null
    @Volatile private var running = false
    @Volatile var level = 0f
        private set

    /**
     * Loudness for the voice wave, worked out like the Mac (AudioRecorder.swift): RMS in dB, -50 dB is 0 and
     * -10 dB is 1. One reading every 40 ms (25 a second), the last 48 kept for the wave.
     */
    @Volatile var voice = 0f
        private set
    private val wave = FloatArray(48)
    private var waveHead = 0

    /** The last [count] voice readings, oldest first. */
    fun waveLevels(count: Int): FloatArray = synchronized(wave) {
        FloatArray(count) { i -> wave[(waveHead - count + i + wave.size * 2) % wave.size] }
    }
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
        r.startRecording()
        if (r.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
            SaydLog.add("mic: startRecording refused")
            r.release()
            return false
        }
        record = r
        running = true
        thread = Thread {
            val buf = ShortArray(640) // 40 ms, so the wave moves 25 times a second like the Mac
            val bytes = ByteBuffer.allocate(buf.size * 2).order(ByteOrder.LITTLE_ENDIAN)
            var loudSeen = false
            while (running) {
                val n = r.read(buf, 0, buf.size)
                if (n <= 0) continue
                bytes.clear()
                var peak = 0
                var sum = 0.0
                for (i in 0 until n) {
                    bytes.putShort(buf[i])
                    val v = buf[i].toInt()
                    peak = maxOf(peak, kotlin.math.abs(v))
                    sum += (v / 32768.0) * (v / 32768.0)
                }
                level = peak / 32768f
                val rms = kotlin.math.sqrt(sum / n)
                val db = 20 * kotlin.math.log10(maxOf(rms, 0.000_01))
                voice = ((db + 50) / 40).toFloat().coerceIn(0f, 1f)
                synchronized(wave) {
                    wave[waveHead] = voice
                    waveHead = (waveHead + 1) % wave.size
                }
                peakSeen = maxOf(peakSeen, peak)
                if (peak > 1500) {
                    loudSeen = true
                    heardSound = true
                }
                try {
                    sink.write(bytes.array(), n * 2)
                } catch (e: Exception) {
                    SaydLog.add("mic: couldn't write to the recording file: ${e.javaClass.simpleName}")
                }
            }
            // Android silences the mic for apps it doesn't consider in use: all zeros means we were muted.
            SaydLog.add((if (loudSeen) "mic: heard sound" else "mic: only silence (muted, or nothing said)") + ", loudest $peakSeen of 32767")
        }.also { it.start() }
        return true
    }

    /** Stops the mic and closes the recording file. */
    fun stop() {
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
        sink.close()
    }

    fun seconds(): Float = sink.seconds
}
