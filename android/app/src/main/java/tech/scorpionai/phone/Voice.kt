package tech.scorpionai.phone

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/** Speaking and listening with the phone's own voice services (offline when the phone has its offline speech pack). */
class Voice(
    private val activity: Activity,
    private val onPartial: (String) -> Unit,
    private val onHeard: (String) -> Unit,
    private val onListening: (Boolean) -> Unit,
    private val onProblem: (String) -> Unit,
) {
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var recognizer: SpeechRecognizer? = null

    init {
        tts = TextToSpeech(activity) { status ->
            ttsReady = status == TextToSpeech.SUCCESS
            if (ttsReady) tts?.language = Locale.getDefault()
        }
    }

    fun speak(text: String, whenDone: () -> Unit) {
        val t = tts
        val words = text.trim().take(3500)
        if (t == null || !ttsReady || words.isEmpty()) {
            whenDone()
            return
        }
        t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}

            override fun onDone(utteranceId: String?) {
                activity.runOnUiThread { whenDone() }
            }

            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                activity.runOnUiThread { whenDone() }
            }
        })
        t.speak(words, TextToSpeech.QUEUE_FLUSH, null, "scorpion")
    }

    fun stopSpeaking() {
        tts?.stop()
    }

    fun listen() {
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
            onProblem("This phone has no speech recognition service. Install or enable one in the phone's settings.")
            return
        }
        recognizer?.destroy()
        val r = SpeechRecognizer.createSpeechRecognizer(activity)
        recognizer = r
        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(eventType: Int, params: Bundle?) {}

            override fun onError(error: Int) {
                onListening(false)
                if (error != SpeechRecognizer.ERROR_NO_MATCH && error != SpeechRecognizer.ERROR_SPEECH_TIMEOUT) onProblem("Listening failed (code $error).")
            }

            override fun onPartialResults(partialResults: Bundle?) {
                val s = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                if (!s.isNullOrBlank()) onPartial(s)
            }

            override fun onResults(results: Bundle?) {
                onListening(false)
                val s = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                if (!s.isNullOrBlank()) onHeard(s)
            }
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        }
        onListening(true)
        r.startListening(intent)
    }

    fun stopListening() {
        recognizer?.stopListening()
        onListening(false)
    }

    fun close() {
        tts?.shutdown()
        recognizer?.destroy()
    }
}
