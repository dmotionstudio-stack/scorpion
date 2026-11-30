package tech.scorpionai.phone

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/** Scorpion on the phone: chat, voice and the orb, with the model running on the phone itself. */
class MainActivity : Activity() {
    private lateinit var store: ModelStore
    private lateinit var voice: Voice
    private lateinit var prefs: SharedPreferences
    private lateinit var orb: OrbView
    private lateinit var statusText: TextView
    private lateinit var list: LinearLayout
    private lateinit var scroll: ScrollView
    private lateinit var input: EditText
    private lateinit var sendBtn: Button
    private lateinit var micBtn: Button
    private lateinit var progress: ProgressBar

    private val worker = Executors.newSingleThreadExecutor()
    private val history = mutableListOf<Pair<String, String>>() // role to text, oldest first

    private var generating = false
    private var modelLoading = false
    private var listening = false
    private var speaking = false
    private var speakNext = false
    private var downloading: ModelInfo? = null
    @Volatile
    private var cancelDownload = false

    private val systemPrompt = "You are Scorpion, a helpful AI assistant that runs privately on this phone. Be clear and concise, and answer in the language the person writes in."

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = ModelStore(this)
        prefs = getSharedPreferences("scorpion", MODE_PRIVATE)
        buildUi()
        voice = Voice(
            this,
            onPartial = { s ->
                input.setText(s)
                input.setSelection(s.length)
            },
            onHeard = { s ->
                input.setText("")
                speakNext = true
                send(s)
            },
            onListening = { on ->
                listening = on
                micBtn.text = if (on) "Stop" else "Talk"
                refreshOrb()
            },
            onProblem = { msg -> toast(msg) },
        )
        loadChat()
        if (history.isEmpty()) {
            addBubble("Hi, I'm Scorpion. I run on this phone, so what we say stays here. Open Menu, then Models, to download a model once (use Wi-Fi); after that nothing needs the internet.", false)
        }
        val saved = prefs.getString("model", null)
        if (saved != null && File(saved).exists()) loadModel(File(saved)) else setStatus("No model yet: open Menu, then Models.")
        updateButtons()
    }

    override fun onDestroy() {
        voice.close()
        Brain.stop()
        super.onDestroy()
    }

    // ---------------------------------------------------------------- screen

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun buildUi() {
        val root = LinearLayout(this)
        root.orientation = LinearLayout.VERTICAL
        root.setBackgroundColor(0xFF0B0F1A.toInt())
        root.setOnApplyWindowInsetsListener { v, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime())
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            } else {
                @Suppress("DEPRECATION")
                v.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            }
            insets
        }

        val header = LinearLayout(this)
        header.orientation = LinearLayout.HORIZONTAL
        header.gravity = Gravity.CENTER_VERTICAL
        header.setPadding(dp(12), dp(8), dp(12), dp(4))
        orb = OrbView(this)
        orb.setOnClickListener { micClicked() }
        header.addView(orb, LinearLayout.LayoutParams(dp(84), dp(84)))
        val titles = LinearLayout(this)
        titles.orientation = LinearLayout.VERTICAL
        titles.setPadding(dp(8), 0, dp(8), 0)
        val title = TextView(this)
        title.text = "Scorpion"
        title.textSize = 22f
        title.setTextColor(0xFFFFFFFF.toInt())
        statusText = TextView(this)
        statusText.textSize = 13f
        statusText.setTextColor(0xFF9FB0D9.toInt())
        titles.addView(title)
        titles.addView(statusText)
        header.addView(titles, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        val menu = Button(this)
        menu.text = "Menu"
        menu.setOnClickListener { showMenu() }
        header.addView(menu)
        root.addView(header)

        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal)
        progress.max = 1000
        progress.visibility = View.GONE
        root.addView(progress, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(6)))

        scroll = ScrollView(this)
        list = LinearLayout(this)
        list.orientation = LinearLayout.VERTICAL
        list.setPadding(dp(12), dp(4), dp(12), dp(8))
        scroll.addView(list)
        root.addView(scroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

        val bar = LinearLayout(this)
        bar.orientation = LinearLayout.HORIZONTAL
        bar.gravity = Gravity.CENTER_VERTICAL
        bar.setPadding(dp(8), dp(4), dp(8), dp(8))
        input = EditText(this)
        input.hint = "Ask anything"
        input.setHintTextColor(0xFF6F7FA8.toInt())
        input.setTextColor(0xFFFFFFFF.toInt())
        input.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
        input.maxLines = 4
        bar.addView(input, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        micBtn = Button(this)
        micBtn.text = "Talk"
        micBtn.setOnClickListener { micClicked() }
        bar.addView(micBtn)
        sendBtn = Button(this)
        sendBtn.text = "Send"
        sendBtn.setOnClickListener {
            if (generating) Brain.stop() else send(input.text.toString())
        }
        bar.addView(sendBtn)
        root.addView(bar)

        setContentView(root)
    }

    private fun addBubble(text: String, mine: Boolean): TextView {
        val tv = TextView(this)
        tv.text = text
        tv.textSize = 16f
        tv.setTextColor(0xFFEAF0FF.toInt())
        tv.setTextIsSelectable(true)
        tv.setPadding(dp(14), dp(10), dp(14), dp(10))
        val shape = GradientDrawable()
        shape.cornerRadius = dp(16).toFloat()
        shape.setColor(if (mine) 0xFF2B3A67.toInt() else 0xFF1A2236.toInt())
        tv.background = shape
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        lp.gravity = if (mine) Gravity.END else Gravity.START
        lp.topMargin = dp(6)
        lp.bottomMargin = dp(6)
        if (mine) lp.marginStart = dp(48) else lp.marginEnd = dp(48)
        list.addView(tv, lp)
        scrollDown()
        return tv
    }

    private fun scrollDown() {
        scroll.post { scroll.fullScroll(View.FOCUS_DOWN) }
    }

    private fun setStatus(s: String) {
        statusText.text = s
    }

    private fun toast(s: String) {
        Toast.makeText(this, s, Toast.LENGTH_LONG).show()
    }

    private fun refreshOrb() {
        orb.state = when {
            listening -> OrbState.LISTENING
            generating || modelLoading -> OrbState.THINKING
            speaking -> OrbState.SPEAKING
            else -> OrbState.IDLE
        }
    }

    private fun updateButtons() {
        sendBtn.text = if (generating) "Stop" else "Send"
        sendBtn.isEnabled = !modelLoading
        refreshOrb()
    }

    // ---------------------------------------------------------------- chatting

    private fun send(raw: String) {
        val text = raw.trim()
        if (text.isEmpty() || generating || modelLoading) return
        val path = Brain.loadedPath
        if (path == null) {
            toast("Choose or download a model first: Menu, then Models.")
            return
        }
        voice.stopSpeaking()
        speaking = false
        generating = true
        input.setText("")
        history.add(Pair("user", text))
        addBubble(text, true)
        saveChat()
        val view = addBubble("...", false)
        updateButtons()

        val messages = buildMessages(path)
        val written = StringBuilder()
        worker.execute {
            Brain.reply(
                messages,
                emit = { piece ->
                    written.append(piece)
                    val shown = Brain.clean(written.toString())
                    runOnUiThread {
                        view.text = if (shown.isEmpty()) "..." else shown
                        scrollDown()
                    }
                },
                finish = { problem ->
                    val finalText = Brain.clean(written.toString())
                    runOnUiThread { finishReply(view, finalText, problem) }
                },
            )
        }
    }

    private fun finishReply(view: TextView, text: String, problem: String?) {
        generating = false
        if (text.isEmpty()) {
            view.text = if (problem != null) "Sorry, something went wrong: $problem" else "(no answer)"
        } else {
            view.text = text
            history.add(Pair("assistant", text))
            saveChat()
        }
        val aloud = speakNext && text.isNotEmpty() && prefs.getBoolean("voice", true)
        speakNext = false
        updateButtons()
        if (aloud) {
            speaking = true
            refreshOrb()
            voice.speak(text) {
                speaking = false
                refreshOrb()
            }
        }
    }

    /** The system prompt and as much of the conversation as fits the model's memory (newest first). */
    private fun buildMessages(modelPath: String): List<Pair<String, String>> {
        val picked = ArrayList<Pair<String, String>>()
        var size = 0
        for (i in history.indices.reversed()) {
            size += history[i].second.length
            if (size > 6000 && picked.isNotEmpty()) break
            picked.add(0, history[i])
        }
        if (modelPath.contains("Qwen3", ignoreCase = true) && picked.isNotEmpty() && picked.last().first == "user") {
            // Qwen3 can "think" for a long time first: on a phone, answer straight away.
            picked[picked.size - 1] = Pair("user", picked.last().second + " /no_think")
        }
        return listOf(Pair("system", systemPrompt)) + picked
    }

    private fun saveChat() {
        try {
            val a = JSONArray()
            for ((r, t) in history) a.put(JSONObject().put("r", r).put("t", t))
            File(filesDir, "chat.json").writeText(a.toString())
        } catch (_: Exception) { /* the conversation is just not kept */ }
    }

    private fun loadChat() {
        try {
            val f = File(filesDir, "chat.json")
            if (!f.exists()) return
            val a = JSONArray(f.readText())
            for (i in 0 until a.length()) {
                val o = a.getJSONObject(i)
                history.add(Pair(o.getString("r"), o.getString("t")))
                addBubble(o.getString("t"), o.getString("r") == "user")
            }
        } catch (_: Exception) { /* start fresh */ }
    }

    // ---------------------------------------------------------------- voice

    private fun micClicked() {
        if (listening) {
            voice.stopListening()
            return
        }
        if (speaking) {
            voice.stopSpeaking()
            speaking = false
            refreshOrb()
            return
        }
        if (generating || modelLoading) return
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC)
            return
        }
        voice.listen()
    }

    @Deprecated("Deprecated in Java")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_MIC && grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) voice.listen()
        else if (requestCode == REQ_MIC) toast("Without the microphone I can't hear you, but typing works.")
    }

    // ---------------------------------------------------------------- models

    private fun loadModel(file: File) {
        modelLoading = true
        setStatus("Loading ${file.name} ...")
        updateButtons()
        worker.execute {
            val ok = try { Brain.load(file.absolutePath) } catch (_: Throwable) { false }
            runOnUiThread {
                modelLoading = false
                if (ok) {
                    prefs.edit().putString("model", file.absolutePath).apply()
                    setStatus("Ready: ${file.name.removeSuffix(".gguf")}, running on this phone")
                } else {
                    setStatus("That model could not be loaded. Try a smaller one.")
                }
                updateButtons()
            }
        }
    }

    private fun confirmDownload(m: ModelInfo) {
        AlertDialog.Builder(this)
            .setTitle("Download ${m.name}?")
            .setMessage("${sizeText(m.bytes)} from huggingface.co. Use Wi-Fi. This is the only time Scorpion uses the internet; after it, chats and answers stay on the phone.")
            .setPositiveButton("Download") { _, _ -> startDownload(m) }
            .setNegativeButton("Not now", null)
            .show()
    }

    private fun startDownload(m: ModelInfo) {
        if (downloading != null) {
            toast("A download is already running.")
            return
        }
        downloading = m
        cancelDownload = false
        progress.progress = 0
        progress.visibility = View.VISIBLE
        setStatus("Downloading ${m.name} ...")
        Thread {
            val problem = store.download(
                m,
                { done, total ->
                    runOnUiThread {
                        progress.progress = (done * 1000 / total).toInt()
                        setStatus("Downloading ${m.name}: ${sizeText(done)} of ${sizeText(total)}")
                    }
                },
                { cancelDownload },
            )
            runOnUiThread {
                downloading = null
                progress.visibility = View.GONE
                if (problem == null) loadModel(store.fileFor(m)) else setStatus(problem)
            }
        }.start()
    }

    private fun pickFile() {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
        intent.addCategory(Intent.CATEGORY_OPENABLE)
        intent.type = "*/*"
        @Suppress("DEPRECATION")
        startActivityForResult(intent, REQ_PICK)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        val uri: Uri = data?.data ?: return
        if (requestCode != REQ_PICK || resultCode != RESULT_OK) return
        setStatus("Copying the model file ...")
        progress.progress = 0
        progress.visibility = View.VISIBLE
        Thread {
            val (file, problem) = store.copyIn(uri) { done ->
                runOnUiThread { setStatus("Copying the model file: ${sizeText(done)}") }
            }
            runOnUiThread {
                progress.visibility = View.GONE
                if (file != null) loadModel(file) else setStatus(problem ?: "The file could not be copied.")
            }
        }.start()
    }

    private fun showModels() {
        val labels = ArrayList<String>()
        val actions = ArrayList<() -> Unit>()
        for (m in CATALOG) {
            if (store.isInstalled(m)) {
                labels.add("Use ${m.name} (on this phone)")
                actions.add({ loadModel(store.fileFor(m)) })
            } else {
                labels.add("Download ${m.name}: ${sizeText(m.bytes)}, ${m.note}")
                actions.add({ confirmDownload(m) })
            }
        }
        val known = CATALOG.map { it.file }.toSet()
        for (f in store.installed()) {
            if (f.name !in known) {
                labels.add("Use ${f.name}")
                actions.add({ loadModel(f) })
            }
        }
        labels.add("Pick a .gguf file from this phone")
        actions.add({ pickFile() })
        if (downloading != null) {
            labels.add("Stop the download")
            actions.add({ cancelDownload = true })
        }
        AlertDialog.Builder(this)
            .setTitle("Models")
            .setItems(labels.toTypedArray()) { _, i -> actions[i]() }
            .show()
    }

    private fun showMenu() {
        val voiceOn = prefs.getBoolean("voice", true)
        val labels = arrayOf("Models", if (voiceOn) "Voice replies: on (tap to turn off)" else "Voice replies: off (tap to turn on)", "Clear the conversation", "About")
        AlertDialog.Builder(this)
            .setItems(labels) { _, i ->
                when (i) {
                    0 -> showModels()
                    1 -> prefs.edit().putBoolean("voice", !voiceOn).apply()
                    2 -> {
                        history.clear()
                        list.removeAllViews()
                        saveChat()
                        addBubble("Cleared. What shall we talk about?", false)
                    }
                    3 -> AlertDialog.Builder(this)
                        .setTitle("Scorpion")
                        .setMessage("The model runs on this phone with llama.cpp. Chats are kept only in this app. Tap the orb to talk to it.")
                        .setPositiveButton("OK", null)
                        .show()
                }
            }
            .show()
    }

    companion object {
        private const val REQ_MIC = 1
        private const val REQ_PICK = 2
    }
}
