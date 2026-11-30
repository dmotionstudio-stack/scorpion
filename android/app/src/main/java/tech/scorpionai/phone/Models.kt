package tech.scorpionai.phone

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

data class ModelInfo(val name: String, val note: String, val url: String, val bytes: Long, val file: String)

/** Models that run well on a phone with 8 GB of memory or more, all from their makers' own pages on Hugging Face. */
val CATALOG = listOf(
    ModelInfo(
        "Qwen3 4B", "best answers; for phones with 8 GB or more",
        "https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf", 2497280256L, "Qwen3-4B-Q4_K_M.gguf",
    ),
    ModelInfo(
        "Qwen3 1.7B", "faster, still capable",
        "https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q8_0.gguf", 1834426016L, "Qwen3-1.7B-Q8_0.gguf",
    ),
    ModelInfo(
        "Qwen2.5 1.5B", "fastest, for older phones",
        "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf", 1117320736L, "qwen2.5-1.5b-instruct-q4_k_m.gguf",
    ),
)

fun sizeText(bytes: Long): String = if (bytes >= 1_000_000_000L) "%.1f GB".format(bytes / 1e9) else "%d MB".format(bytes / 1_000_000L)

class ModelStore(private val context: Context) {
    val dir: File
        get() = (context.getExternalFilesDir("models") ?: File(context.filesDir, "models")).also { it.mkdirs() }

    fun fileFor(m: ModelInfo) = File(dir, m.file)

    fun isInstalled(m: ModelInfo): Boolean = fileFor(m).let { it.exists() && it.length() == m.bytes }

    /** Every model file on the phone (the downloaded ones and any that were picked). */
    fun installed(): List<File> = dir.listFiles { f -> f.isFile && f.name.endsWith(".gguf") }?.sortedBy { it.name } ?: emptyList()

    /** Downloads a model (continuing a partly downloaded one); null when done, or a message. [cancelled] is asked often. */
    fun download(m: ModelInfo, onProgress: (Long, Long) -> Unit, cancelled: () -> Boolean): String? {
        val target = fileFor(m)
        val part = File(dir, m.file + ".part")
        try {
            var have = if (part.exists()) part.length() else 0L
            val conn = URL(m.url).openConnection() as HttpURLConnection
            conn.connectTimeout = 15000
            conn.readTimeout = 30000
            conn.instanceFollowRedirects = true
            if (have > 0) conn.setRequestProperty("Range", "bytes=$have-")
            val code = conn.responseCode
            if (code != 200 && code != 206) return "The download server answered $code."
            if (code == 200) have = 0L // it sent the whole file again
            conn.inputStream.use { input ->
                FileOutputStream(part, have > 0).use { out ->
                    val buf = ByteArray(256 * 1024)
                    var done = have
                    var last = 0L
                    while (true) {
                        if (cancelled()) return "Download stopped. Start it again to continue."
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        done += n
                        val now = System.currentTimeMillis()
                        if (now - last > 250) {
                            last = now
                            onProgress(done, m.bytes)
                        }
                    }
                }
            }
            if (part.length() != m.bytes) return "The download stopped early. Start it again to continue."
            if (target.exists()) target.delete()
            if (!part.renameTo(target)) return "The model could not be saved."
            onProgress(m.bytes, m.bytes)
            return null
        } catch (e: Exception) {
            return e.message ?: "The download failed."
        }
    }

    /** Copies a model file the person picked into the app's folder. Returns the saved file and a message (one of them is null). */
    fun copyIn(uri: Uri, onProgress: (Long) -> Unit): Pair<File?, String?> {
        try {
            var name = "model.gguf"
            context.contentResolver.query(uri, null, null, null, null)?.use { c ->
                val i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (i >= 0 && c.moveToFirst()) name = c.getString(i) ?: name
            }
            if (!name.endsWith(".gguf", ignoreCase = true)) return Pair(null, "That is not a .gguf model file.")
            val target = File(dir, name.replace('/', '_'))
            val input = context.contentResolver.openInputStream(uri) ?: return Pair(null, "That file could not be opened.")
            input.use { src ->
                FileOutputStream(target).use { out ->
                    val buf = ByteArray(256 * 1024)
                    var done = 0L
                    var last = 0L
                    while (true) {
                        val n = src.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        done += n
                        val now = System.currentTimeMillis()
                        if (now - last > 250) {
                            last = now
                            onProgress(done)
                        }
                    }
                }
            }
            return Pair(target, null)
        } catch (e: Exception) {
            return Pair(null, e.message ?: "The file could not be copied.")
        }
    }
}
