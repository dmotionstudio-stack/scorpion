package tech.scorpionai.phone

import com.llamatik.core.platform.GenStream
import com.llamatik.core.platform.LlamaBridge

/** The model on the phone (llama.cpp). Everything here runs on the phone: no server, no network. */
object Brain {
    @Volatile
    var loadedPath: String? = null
        private set

    /** Loads a GGUF model; true when it is ready. Slow (seconds), so call it from a background thread. */
    @Synchronized
    fun load(path: String): Boolean {
        if (loadedPath == path) return true
        if (loadedPath != null) {
            try { LlamaBridge.shutdown() } catch (_: Throwable) { /* nothing was loaded */ }
            loadedPath = null
        }
        LlamaBridge.updateGenerateParams(
            temperature = 0.6f,
            maxTokens = 1024,
            topP = 0.9f,
            topK = 40,
            repeatPenalty = 1.1f,
            contextLength = 4096,
            numThreads = 4,
            useMmap = true,
            flashAttention = false,
            batchSize = 256,
            gpuLayers = 0,
        )
        val ok = LlamaBridge.initGenerateModel(path)
        if (ok) loadedPath = path
        return ok
    }

    /** Stops the answer being written (the words so far are kept). */
    fun stop() {
        try { LlamaBridge.nativeCancelGenerate() } catch (_: Throwable) { /* not writing */ }
    }

    /**
     * Writes an answer to the conversation ([messages] are role to text pairs, "system" first). Blocks until it is finished, so call it from a
     * background thread. [emit] gets each new piece of text; [finish] gets null when done or a message when something went wrong.
     */
    fun reply(messages: List<Pair<String, String>>, emit: (String) -> Unit, finish: (String?) -> Unit) {
        val prompt = LlamaBridge.applyChatTemplate(messages, true) ?: chatMl(messages)
        var finished = false
        try {
            LlamaBridge.generateStream(prompt, object : GenStream {
                override fun onDelta(text: String) {
                    emit(text)
                }

                override fun onComplete() {
                    if (!finished) {
                        finished = true
                        finish(null)
                    }
                }

                override fun onError(message: String) {
                    if (!finished) {
                        finished = true
                        finish(message)
                    }
                }
            })
        } catch (t: Throwable) {
            if (!finished) {
                finished = true
                finish(t.message ?: "The model stopped unexpectedly.")
            }
        }
        if (!finished) {
            finished = true
            finish(null)
        }
    }

    // For a model whose file has no chat template of its own.
    private fun chatMl(messages: List<Pair<String, String>>): String = buildString {
        for ((role, text) in messages) append("<|im_start|>").append(role).append('\n').append(text).append("<|im_end|>\n")
        append("<|im_start|>assistant\n")
    }

    private val thinkBlock = Regex("<think>.*?</think>", RegexOption.DOT_MATCHES_ALL)
    private val specialToken = Regex("<\\|[a-z_]+\\|>")

    /** The words to show: without a reasoning model's "thinking" part and without special tokens. */
    fun clean(raw: String): String {
        var s = thinkBlock.replace(raw, "")
        val open = s.indexOf("<think>")
        if (open >= 0) s = s.substring(0, open)
        return specialToken.replace(s, "").trimStart()
    }
}
