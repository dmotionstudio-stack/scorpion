# Scorpion

An offline AI assistant and agent for Windows, macOS and Linux, and a whole
operating system of its own: **Scorpion OS** (built on Ubuntu 24.04 LTS, boots
from a USB stick, installs alongside Windows). Scorpion runs open-weight GGUF models
on your own computer with llama.cpp. You don't need an API key, an account, or an
internet connection to chat.

| Run it as | For | Get it |
|---|---|---|
| An app (installed) | Windows 10/11, macOS, Linux | [Install](#install) |
| Portable, from a USB stick | Windows | [Portable Windows](#portable-windows-usb-stick) |
| The Windows desktop | Windows (Scorpion in place of the taskbar and Start) | Settings → General → Windows desktop |
| A whole operating system | Any 64-bit PC, alone or alongside Windows | [Scorpion OS](#scorpion-os) |

- **Home screen** (the Scorpion shell): Scorpion opens on a home screen with an ask box
  and all its tools as holographic tiles (each with a live status line) that fill the
  screen. The sidebar can be hidden for more room (the button in its corner, or
  Ctrl+B). The header above the tools can be dragged smaller (the bar under it) to show more tools;
  double-click the bar to hide it or bring it back. Everything underneath is the same local AI.
  Home is never far: a big, bold **Home** button heads the sidebar and also sits at the left of the top bar in the chat, in every Settings page and in Library, Apps and Files, so it is one click away even with the sidebar hidden (**Alt+Home** works anywhere).
- **Chat** with local models (Qwen3.5 4B and Qwen3 1.7B come from the catalog; any GGUF file works), with streaming and Markdown. A **Thinking** switch in the chat turns a model's reasoning up, down or off, and the Models page estimates how fast each model will answer on your computer. Scorpion can pick the best model for your computer's speed by itself (and Scorpion OS does so at first start).
  While an answer is being written, the chat shows what it is doing: the model's reasoning open and growing with a blinking bar and a running time ("Thinking… 12 s"), and under the answer a moving bar with what it is doing (Starting, Thinking, Working: a tool, Writing) and how long it has been. Afterwards the reasoning stays open as "Thought for 46 s" (click its title to close one; it stays closed), so you can always read how an answer, a search or a build was reached. Before the first word the line also says what Scorpion is busy with in the background: loading the model, remembering earlier chats, searching your documents, summarizing a long chat, reading your message and its tools; and a tool at work is open, with what it was asked to do.
- **Agent**: Scorpion reads, writes and edits files and runs terminal commands. On
  Windows and macOS it can reach every file on the computer (see *Full file access*
  below); where that is off (Scorpion OS, or if you turn it off) it works inside a
  workspace folder you choose and asks first for files anywhere else: *Allow*,
  *Don't allow*, or *Always allow this folder* (you can remove those in Settings).
  Changes and commands wait for your approval unless you turn on Auto-approve.
  The message box has one drop-down for how Scorpion works: **Chat**, **Plan** or
  **Build**, and **Auto-approve**, grouped together (the drop-down shows the mode, and
  a badge while Auto-approve is on). The Preview, Terminal and Plan panels beside the
  chat each have an edge you can drag to resize (double-click it for the usual size);
  the conversation always keeps its room, and in a narrow window the panels go under it.
- **Multi-step planning**: for bigger tasks the agent writes a plan, then updates it
  live as it works. Plan mode is read-only: it explores and plans but can't change anything.
- **Specialist agents**: run one from the chat box with a slash. Type `/` to see the
  agents, then for example `/coder fix the failing test`; `/coder` on its own makes
  Coder answer the rest of the chat, and `/scorpion` goes back to the general
  assistant. The specialists are Coder, Researcher, Writer, Data Analyst, File
  Organizer, PC Cleaner (Windows) and Reviewer. You can also create your own agents
  with their own instructions and tools; they run by name (`/my-agent`).
- **PC Cleaner** (Windows): finds junk in a fixed list of safe places (your temp
  folder, crash dumps, npm/pip/uv caches, Edge and Chrome caches, thumbnail
  caches, and with administrator rights Windows' own temp and log folders), shows
  what each takes, and deletes only the categories you pick, after you confirm.
  It never touches Claude or Scorpion session folders, skips files in use, and
  only reports the Recycle Bin and old installers in Downloads (you empty and
  delete those yourself). Every clean writes a log under `logs/cleaner` in
  Scorpion's data folder. For a nightly sweep, make a schedule for this agent
  (the category "safe" covers what is fit for an unattended run).
- **Agents working together**: any agent can hand a subtask to a specialist with
  `ask_agent`, for example "write this, then have the Reviewer check it". The
  helper's steps appear nested in the chat.
- **Scheduled agents**: an agent can run on a timer, every day at a set time, or
  when files in a folder change. Each run posts a report to the agent's own chat
  and shows a notification. These agents are read-only unless you allow changes.
  Scorpion keeps running in the system tray, and can start at login.
- **Tools**: files, shell commands, run code (JavaScript always works offline;
  Python works if installed), an exact calculator, spreadsheets (.xlsx/.csv), and
  reading PDF and Word files.
- **Memory across chats**: Scorpion saves lasting facts about you, such as your name, preferences and projects, and knows them in every new chat. Ask it to forget something, or view, edit and delete memories on the Memory page. It also recalls relevant parts of earlier conversations, and you can turn either feature off in Settings.
- **Chat with documents**: you add PDF, Word or text files. Scorpion indexes them on your
  machine and the agent searches them and names its sources.
- **Voice**: talk to Scorpion and hear it answer. the microphone button speaks one message, the conversation button starts a
  hands-free conversation (talk, it answers aloud, then listens again; say "stop" to
  end), and the speaker button reads every reply aloud. Spoken replies are short and quick, like
  talking to a person, and you can interrupt Scorpion with Space. Listening uses
  Whisper and speaking uses Kokoro (English, French, Spanish, Italian, Portuguese, Hindi and
  Haitian Creole) or Meta's MMS voices (the other languages with a voice of their own), all on your
  computer: a one-time ~230 MB download (Settings → Voice → Install) plus ~38 MB
  per MMS language voice. Kokoro's other languages need no extra download.
- **Languages** (38): Scorpion listens in the language you choose and replies in it, typed or spoken.
  - **Natural voices, built in** (Kokoro, no download): English, **French**, **Spanish**, **Italian**, **Portuguese** and **Hindi**,
    each with its own voices (Settings → Voice → Voice, for the languages that have several). Kokoro knows only English spelling, so for
    the others Scorpion turns the letters into sounds itself with its own rules (`src/main/g2p/`: one file per language, with numbers
    spoken as words), and tells the model how to say them. Tested by speaking sentences and listening to them again: French,
    Spanish, Italian and Portuguese come back word for word.
  - **Haitian Creole** has no voice anywhere, so it is read with Kokoro's French voice saying Creole sounds (its spelling is nearly
    phonetic: an en on are nasal vowels, ch is sh, r is the back r), not French spelling as before. Understandable, with a French
    accent. Qwen3.5 4B writes the best Creole of the models here.
  - **Meta's MMS voices** (one ~38 MB download each): German, Russian, Arabic, Vietnamese, Korean, Romanian and Yoruba.
  - **Your computer's own voice** (when it has one for the language): Chinese, Japanese, Dutch, Polish, Turkish, Ukrainian, Indonesian,
    Swahili, and the newly added Greek, Hebrew, Thai, Bengali, Urdu, Persian, Czech, Swedish, Danish, Norwegian, Finnish, Hungarian,
    Catalan, Tamil, Filipino and Malay.
  - **Better listening** (Settings → Voice → Listening): Whisper Small, a one-time ~260 MB download beside the built-in Base. On noisy
    French, Spanish, Italian and Portuguese speech it makes about a quarter of the mistakes (2% of words wrong against 8%), and takes
    about three times as long to understand a sentence (3 s on a fast computer, against 1 s), so it is a choice.
  - Licenses worth knowing: Kokoro (the model behind the natural voices) is Apache-2.0; Meta's MMS voices (German, Russian, Arabic,
    Vietnamese, Korean, Romanian and Yoruba) are CC BY-NC, non-commercial.
- **Interact**: a holographic orb that takes over the whole screen for talking face
  to face (Interact in the sidebar, or Ctrl+I). The orb shows what Scorpion is
  doing (standby, listening, thinking, speaking) and pulses with your voice and its
  own. Captions show what you said and the reply. Drag to spin, scroll to zoom,
  Space to talk or interrupt, Esc to leave. The screen is just the orb, its
  conversation text (docked to the orb's tile, below or above it, or hidden: Settings → General →
  Orb), a typing box with Talk, and Scorpion's own taskbar (see below). The title
  (S.C.O.R.P.I.O.N.) can be at the top left, center or right, or hidden: drag it, or choose in Settings. The orb is always on it:
  Scorpion's own pages (Home, the chat, Settings…) open as a tile beside the orb, like
  an app, so you never leave it (the tile's ✕, or Esc, closes the page and the orb has
  the whole screen again); the
  language, the voice, the wake word, the camera features and the zoom are in
  Settings → General → Orb. Its colours follow your theme. Optional [hand gestures](#hand-gestures) spin and zoom
  the orb with your webcam.
- **Face recognition** (optional, Settings → People): add people from photos or
  the camera. Interact then tracks faces, turns the orb toward the person and
  knows who is talking (it greets them and answers them by name); the agent can
  find people in your photos and group a folder of photos by person; and face
  lock opens Scorpion only for its owner (with a PIN fallback). Modelled on
  SeetaFace2's pipeline, with open models: a one-time ~39 MB download.
- **Online mode** (off by default): the agent can search the web (DuckDuckGo, with
  Wikipedia as a fallback) and read pages for current information, and names its
  sources. Turn it on in Settings or by clicking the Offline badge in the sidebar.
- **Scorpion can look through your files** (with Full file access on): in Chat and in the orb it can find files by name anywhere ("find my tax return", "*.pdf"), list folders, search inside files and read them (PDF, Word, spreadsheets and text), and open any file or folder, without switching to Build; changing files and running commands still need Build. It is told where your Downloads, Pictures, Documents, Desktop, Music and Videos or Movies really are (even when moved to OneDrive), so "my downloads" just works; a file that is not text (a picture, a song, a video) is described and can be opened. On a Mac, macOS asks the first time for Downloads, Documents and other disks, and Scorpion says exactly what to switch on if it was refused.
- **Full file access** (on by default on Windows and macOS): Settings → File access
  lets the agent read, create, edit and move files anywhere on the computer without
  asking which folder; choose *Ask before using folders outside the workspace* to
  limit it. Changes and commands still need your OK unless Auto-approve is on, and
  system folders (Windows, Program Files, /System, /usr…) stay read-only. The Files
  screen shows your folders and every drive: on a Mac the startup disk and what is
  mounted under /Volumes. macOS also asks before an app reads Desktop, Documents,
  Downloads or other disks; Settings has a button that opens Full Disk Access, where
  switching Scorpion on lets it reach everything.
- **Scorpion runs your Mac** (macOS): the agent can list the apps installed on the Mac (Applications, Utilities,
  ~/Applications), open them, list the open windows and bring one forward, minimize, zoom or close it, open System Settings
  panes, show a file in Finder, move files to the Trash, and use the system controls (volume, mute, dark mode, screenshot,
  lock, sleep, restart, shut down, music play/pause in Music or Spotify). The first time, macOS asks to let Scorpion control
  System Events (Automation) and to turn Scorpion on under Privacy & Security → Accessibility; until then Scorpion says
  exactly what to switch on. Nothing leaves the Mac.
- **Skills** (Settings → Skills): folders with a `SKILL.md` that teach the agent how
  to do a kind of job your way. Only names and one-line descriptions sit in the
  prompt; the agent reads a whole skill when a task matches. Four come built in,
  the agent can write new ones ("make a skill from this"), every change can be
  undone, and OpenClaw or Claude skill folders import as they are.
- **Personality and check-ins** (Settings → Personality): a `SOUL.md` you write sets
  Scorpion's tone. Check-ins run your `HEARTBEAT.md` checklist on a timer during the
  hours you choose, read-only, and only notify you when something needs you.
- **Smarter memory**: long chats are summarized instead of cut off (the full chat
  stays saved); once a day, while the computer is idle, *dreaming* turns what you
  said into lasting memories (with a diary, using only a model on your computer or
  network); and *standing intents* remember "when X comes up, remind me of Y".
- **Models already on your computer** (Settings → Models → *Scan this computer for
  models…*): looks in the usual places (Downloads, Documents, Desktop, LM Studio,
  GPT4All, Jan, the Hugging Face cache, Ollama and a `Models` folder on any drive),
  or across the whole computer, and lists every model file it finds (a file counts
  only if it really is a GGUF model). *Use here* adds a find where it is, so nothing
  is copied; *Copy in* puts a copy in Scorpion's folder. *Remove from list* stops
  using a found model and never deletes the file. The search only reads folder
  listings.
- **Settings keep themselves**: a change is saved the moment you make it, and a
  "✓ Saved" note shows in the Settings bar (custom instructions save as you type;
  the summon shortcut applies when you press Enter or click away). General has a
  tab for each part: Look, Desktop, Privacy, Chat, Voice and hands, System.
- **More model sources** (Settings → Connections): Ollama, LM Studio, or any
  OpenAI-compatible server, on your computer or in the cloud with your own key
  (stored encrypted), with a fallback model if the chosen one fails.
- **MCP tool servers**: plug in tools from other programs (stdio, Streamable HTTP or
  SSE). Read-only tools run freely; the others ask first unless you trust the server.
- **Scorpion's browser**: in Online mode the agent can use Scorpion's own browser (the
  panel beside the chat, or the chat's tile in the orb; never a window of its own) to click,
  type and fill forms. Typing, and buttons like Buy, Send or Delete,
  ask you first; downloads and pop-ups are blocked.
- **Its own music player**: Scorpion plays the music files on your computer (the Library and
  your Music folder) inside Scorpion, with a small player on the screen (in the orb too: drag it
  by its title). Say or type "play some music", "play Bob Marley", "play some jazz", "pause the
  music", "next song", "stop the music", "what song is this", "shuffle on". The agent can do the
  same (the music_player tool), and it goes quiet while Scorpion listens or speaks. Nothing is
  streamed and nothing leaves the computer.
- **Switches by command**: "turn off the camera", "turn on Wi-Fi", "Bluetooth off", "turn on
  airplane mode", "do not disturb on", "night light off", "turn off the microphone" (the agent's
  system_control tool, the command palette, or your voice in the orb). Windows flips camera and
  microphone access, Wi-Fi, Bluetooth, airplane mode and do not disturb itself; a Mac does Wi-Fi,
  the microphone's input level and (with blueutil) Bluetooth; Scorpion OS does Wi-Fi, Bluetooth,
  airplane mode, the microphone and do not disturb. A switch a system gives Scorpion no way to flip
  (the Mac's camera, night light on Windows) is said plainly, with its Settings page opened. Turning
  the camera or microphone back on, or Wi-Fi, Bluetooth or airplane mode off or on in a way that
  could cut you off, asks first when the agent does it.
- **Chat from your phone**: through your own Telegram bot, by text or voice message.
  Strangers must be approved with a pairing code, and changes and commands ask with
  Allow / Deny buttons on the phone.
- **Safety guards**: a task stops when the same step fails three times in a row, and
  "Always allow this command" lets safe repeat commands run without asking.
- **Runs Windows for you** (Windows only, in any mode, by typing or voice): open,
  switch, minimize, maximize and close apps and windows (desktop and Store apps); open
  files in their app or folders in File Explorer; copy files and folders, or move them to
  the Recycle Bin; open any Windows Settings page; control volume, media, brightness,
  dark/light mode, screenshots, lock and sleep; restart or shut down; and report CPU,
  memory, disks, battery and network. Anything that changes something asks first;
  restart, shut down and emptying the Recycle Bin always ask (even with Auto-approve),
  restart and shut down wait 30 seconds and can be cancelled, apps are closed like
  pressing their X (never force-quit), and Windows' own system folders stay read-only.
- **Scorpion as the Windows desktop** (Windows only, Settings → General → Windows
  desktop): Scorpion starts in place of the Windows taskbar and Start menu when you sign
  in, with its own taskbar (open windows, network, battery, volume, clock, power menu),
  an Apps screen and a Files screen. The switch changes only your own account and is
  yours to press. Without it, "Use Scorpion's holographic taskbar" (same place, on by
  default) puts Scorpion's taskbar in place of the Windows one whenever Scorpion runs,
  on top even when Scorpion is full screen (its screens end above it): the Windows
  taskbar is only hidden, comes back when Scorpion quits (or at its next start after a
  crash), and restarting Explorer also brings it back. If Scorpion
  fails to start three times in a row, the Windows desktop starts instead, and
  Ctrl+Alt+Delete → Task Manager → Run new task → `explorer.exe` always brings it back.
- **Apps screen and taskbar** (Windows): the Apps screen shows every installed app with
  its own icon (from the program, its Start menu shortcut, or a Store app's logo),
  pinned apps first, then A to Z in letter sections with a letter bar to jump; search
  shows the best matches. Right-click an app there, or a window on the taskbar, to pin
  it to the taskbar. The taskbar shows the pinned apps and the open windows with their
  icons (a pinned app's windows share its button: a dot while it runs, a lit bar when
  it is in front). Right-click an empty part of the taskbar to customize it: app names
  or icons only, centered, small, normal or large, a holographic, neon, glass or solid
  look, and which of network, battery, volume and clock show.
- **Edge rail** (the taskbar's layout, by default): the taskbar is a
  glass rail down the right edge of the screen to glance at: Scorpion, Apps and Files one under the other, the clock and date,
  battery, network, notifications, mail and chat with Scorpion, then the pinned apps and
  open windows as icons, and volume and power. Right-click an empty part of the rail → **Layout** to go back to the bar
  along the bottom.
- **Performance** (Settings → General): **Full** is everything as designed.
  **Balanced** draws the orb at 40 frames a second (24 while Scorpion writes, 10
  behind other windows), checks the taskbar's windows every 2.5 s instead of 1.5 s,
  and looks at fewer camera frames for hand tracking while no hand is in view.
  **Light**, for a slower PC or a laptop on battery, goes further: the orb in lower
  detail at 24 frames a second, no frosted-glass blur, the taskbar's windows every
  4 s, hand tracking on every other frame, background media work (Library, faces) on
  fewer cores, and runs Scorpion on the smaller, faster model: while Light is on, also when
  it is on only because you are on battery, Scorpion loads no other model, even one you
  chose (Settings asks before turning it on, and a notice says which model is used).
  Full or Balanced brings your chosen model back. **Light while
  running on battery** switches to Light when you unplug and back when you plug in.
- **The orb humanoid** (a second form of the orb: Settings → General → Orb look, or just say "transform into the
  humanoid"; the orb sphere is the default): a 3D hologram figure that sits on the bottom edge of the screen, one
  continuous body of glowing lines in your theme's colour (head, neck and shoulders bend as one), with a soft breathing glow
  in its face, branching veins down to a spinning, beating heart orb on its chest, and a constellation of stars joined by
  glowing veins behind it. It is alive:
  - It **introduces itself** ("Hello, I'm Scorpion…", aloud when the voice is installed) and **enters in one of eight ways at
    random** (out from its heart, dissolving, a spiral, a spin-in, a jelly pop, a fly-in, assembling itself from scattered
    points, or growing from a seed of light).
  - It follows your pointer, hand or face; alone it glances slowly around and blinks. It sways its head hello to an open
    palm, nods to a thumbs-up and to a command that goes well, shakes its head at an alert, bows when you say "goodbye", and
    turns to look at an app as it opens. While it **listens** it turns the opposite colour of your theme, leans toward you and
    rings of sound close in on its head; while it **speaks** light runs up its body in time with the voice.
  - **Transformation:** "transform into the humanoid" / "show me your humanoid", and "transform into the orb" / "show me the
    orb" (spoken or typed in the orb) change the form in slow motion: the orb folds into a point of light and the humanoid
    grows from it, and the other way round.
  - Settings → General → Orb look: **Humanoid style** (Hologram, Glass or Wireframe), **Glow** (Soft, Normal, Bright),
    **Background lines** (Subtle, Full or Off) and **Soft sounds** (a short cue when it starts listening, a chime when it
    finishes thinking). With apps open in the orb it frames its whole figure inside its own tile. If frames keep dropping it
    turns its glow off and then draws at fewer pixels by itself.
  - Voice, hand gestures, apps inside the orb and the orb shortcut (Super+Space; Settings → General → Orb) work the same as
    with the orb sphere. The constellation launcher it replaced is gone.
- **Scorpion switches itself.** In the orb, say or type "turn off hand gestures", "turn on face tracking", "turn off talk
  mode", "turn off spoken replies", "turn off text" (the typing box), "turn the wake word on", "turn off soft sounds",
  "disable the background lines" or "block background noises" (and the opposites); it says what it did, or what it needs
  first (the voice or face download). English only.
- **The orb as a voice chat** (on by default once the voice is installed; Settings →
  Voice and hands → *The orb*): the orb's screen is just the orb, the captions and
  Talk. Say "Scorpion" and ask; the answer is spoken, as a conversation (no file or
  command tools). There is no typing box, shortcut ring, apps or camera on it, and it
  listens for its name whenever it is open. Turn the setting off for the full orb below.
- **Unrestricted mode** (off by default; a switch in the sidebar under web search, or
  Settings): per chat or for every chat, Scorpion goes online and runs without asking
  for each step, so it can download models, agents and apps. Approvals offer *Allow for
  this chat* or *Always*, and everything it does in this mode is written to an activity log.
- **Build** (the Build page): trusted folders where Scorpion writes files and runs
  commands without asking, local dev servers it starts and watches, a preview of the
  page and a terminal beside the chat.
- **Scorpion's own browser**: the Preview panel beside the chat is a browser. Type a web address or a search in its address bar
  (back, forward, reload, Inspect; **Open outside** sends the page to your own browser), and every web link you click in
  Scorpion (in a chat, on the orb, on the taskbar) opens there instead of an outside browser. A page's own pop-ups and links
  stay in it; mail links go to your mail program, and local files are never opened by address. What the agent opens by itself
  stays on localhost.
- **Taskbar groups and drives**: taskbar icons group under dropdowns (windows of one
  app, tray items, USB and external drives with eject, a Files and Desktop menu); right-click
  the desktop or a folder to create a new folder or document. Settings has a date and
  time section: automatic from the internet or set by hand.
- **The orb as the system**: in Interact (and as the desktop) there is nothing around the
  orb but its taskbar: Scorpion's own, with everything the Windows desktop one has. Scorpion
  (Home), Apps and Files, your pinned apps and every open
  window (an app's windows under one icon, groups, right-click menus; a click puts the
  window in a tile of the orb), then USB drives, network, battery, notifications, mail,
  chat, volume, the clock, the Orb settings button and power. It is customized as before (right-click an
  empty part: layout, position, hiding, names, centered, size, look, what shows): it can be
  on any edge (the edge rail down the right by default, or a bar), **drag an empty part of
  it to another edge** to move it, **drag its inner edge** to make it thicker or thinner,
  and it can **hide by itself** until the pointer reaches its edge. Its **Show** menu can also hide
  the USB drives icon and the Orb settings button; the grouped status dropdown lists every icon in it. It is hidden when
  Scorpion's own taskbar window is already on the screen, so there are never two. Say a place or a window ("files",
  "switch to Outlook") or use the taskbar; with Gestures on, sweep your hand sideways to
  switch windows; say "back" or push your open hand toward the screen to put the front app
  away. Spoken requests run Windows through the agent, and anything that changes
  something is asked out loud ("Should I close Word? Say yes or no"). The orb shows
  what it's doing (listening, thinking, working, waiting for you), pulses for low
  battery, finished downloads, schedules and check-ins (and says them, if you turn that
  on), greets you by name at sign-in when face recognition is installed, and with the
  wake word on, saying "Scorpion" starts listening (speech is turned into text on your
  computer; nothing is kept).
- **The orb has its own conversation.** What you say or type to the orb goes to a conversation of its own (a hidden chat,
  never listed with your chats), and what you type in a chat never shows or speaks in the orb. The orb stays for voice
  and its own conversation; chats stay in Scorpion's page.
  To answer fast, the orb thinks first only if you ask (Settings → General → Orb → Thinking: Off, Quick or Normal; Off is the
  default), carries a short prompt and only the computer tools (apps, windows, settings, system controls, calculator, web when
  Online is on), and never sees snippets of your chats. The same tab shows where the time went after each answer.
  Its prompt and tools are read ahead of time when it opens, a short pause already ends a short question or command, the time,
  the date and the volume ("what time is it", "louder", "mute"), "open Safari" (any installed app), a screenshot, dark or light mode
  and the battery are done at once without the model, and an answer that
  takes a while shows "Working on it…" (and says "One moment." in English after three seconds).
  When your chat model is a big one (over 3.2 GB), the orb answers with a clearly smaller installed model that runs fast and
  handles tools (Qwen3.5 4B, LFM3 1.7B), and Settings → General → Orb says which one; Settings → Voice → Voice model
  ("Same as chat") keeps the chat model for the orb.
  While you talk, a short pause already starts the transcription, so when you really stop the words are ready sooner.
- **The taskbar is yours to arrange** (Windows, macOS and the orb): right-click an empty part of it. **Show** turns every button on or off (Scorpion, Apps, Files, Power, network, battery, volume, clock, notifications, mail, chat, USB drives, Orb settings); **Add a folder or file…** keeps folders and files on the bar (a folder opens in Files, a file in its program; right-click one to show it, move it or remove it); pinned apps and these can be moved left or right from their right-click menu. On a Mac the notification, network and battery icons open System Settings and the app icons come from the Mac.
- **Apps open inside the orb** (Windows): every app you open while the orb is open (from
  the orb, the taskbar, by voice, or a file opened from Files) loses its title bar and gets
  a tile on the orb's screen, up to six at once, side by side like Windows Snap. Each window is
  placed inside its tile with nothing cut off: Scorpion asks it for the smallest size it allows and
  makes its tile at least that big, and the title bar and buttons some apps draw themselves (Calculator
  and other Store apps) are hidden, so the only title bar and buttons are Scorpion's. Apps that draw their own
  title bar (ChatGPT, Claude and other Chromium apps, which often also stay on top of other windows) open inside
  the orb too: only the corner with their own minimize, maximize and close buttons is hidden, and the ▔ button in
  the tile's title bar changes that (nothing, the buttons, or the whole strip of 32, 40 or 48 points); it is remembered
  per app. An app that cannot be placed says why ("That app opened as a normal window, not inside the orb: ..."). An
  app whose smallest size is bigger than its tile is cut off at the tile edge instead of spilling over the orb or the
  taskbar. The orb
  always keeps a tile of its own and moves to the room the apps leave: an app that opened on
  the left of the screen goes left, one that opened on the right goes right, so the orb ends
  up between them (or beside them, on the other side). **Resize** by dragging the bar between
  two tiles, sideways or, for tiles above and below each other, up and down. The orb's tile has a
  layout button (▦) that goes through *automatic*, *side by side*, *one above the other* and *a
  grid of two rows* (also in Settings → General → Orb). **Move** a tile with the arrows in its title bar, or drag its title bar onto
  another tile to swap them; the orb has the same arrows, so it can go anywhere. Each tile's
  title bar also tucks the app away (–), gives it its normal window back (⧉) or closes it
  (✕, it can still ask to save). Saying "back" tucks the front app away. Leaving the orb or
  quitting Scorpion gives every app its normal window back, and so does the next start if
  Scorpion ever stops unexpectedly. Apps running as administrator can't be framed and open
  normally. Turn it off in Settings → General → Windows desktop.
- **Full screen** (Settings → General → Full screen, on by default): Scorpion starts
  filling the whole screen, over every other window, with no title bar or window
  buttons. Leave it with **Ctrl+Esc** or **Esc pressed twice** (both work even while an
  app inside the orb has the keyboard, and Ctrl+Esc doesn't open the Start menu while
  Scorpion is full screen); **F11** goes back. Apps you open from Scorpion show inside
  the orb, on top of it. Windows itself (Ctrl+Alt+Delete, sign-in, its alerts) can still
  come in front.
- **Private by design**: Scorpion stores data only in your OS app-data folder, makes no
  network calls while you chat unless you turn on Online mode, has a sandboxed UI and
  a locked-down IPC bridge.

Architecture notes, and what Scorpion learned from studying [Jan](https://github.com/janhq/jan),
are in [docs/JAN_STUDY.md](docs/JAN_STUDY.md). Skills, SOUL.md, check-ins, dreaming,
standing intents, the agent browser, MCP servers, model sources, phone chats and the
loop guard follow ideas from [OpenClaw](https://github.com/openclaw/openclaw) (MIT),
written fresh for Scorpion.

## Install

### Get the installer

Windows and Mac installers for each version are on the repository's
[**Releases**](https://github.com/dmotionstudio-stack/scorpion/releases) page.
For the newest build between versions, or for Linux and Scorpion OS:

1. Sign in to GitHub and open this repository's **Actions** tab.
2. Click the newest successful **Release** run, then **Summary** in the left sidebar.
3. Scroll to **Artifacts** at the bottom and download the one for your computer:

| Your computer | Download | File inside the zip |
|---|---|---|
| Windows 10 or 11 (64-bit) | `scorpion-windows-latest` | `Scorpion Setup x.y.z.exe` |
| Mac with Apple Silicon (M1, M2, M3, M4) | `scorpion-macos-apple-silicon` | `Scorpion-x.y.z-arm64.dmg` |
| Mac with an Intel processor | `scorpion-macos-15-intel` | `Scorpion-x.y.z.dmg` |
| Linux (64-bit) | `scorpion-linux`, from a **Scorpion OS** run | `scorpion_x.y.z_amd64.deb`, `Scorpion-x.y.z.AppImage` |
| A USB stick to boot or install Scorpion OS | `scorpion-os-iso`, from a **Scorpion OS** run | `scorpion-os-x.y-amd64.iso` |

Not sure which Mac you have? Apple menu → **About This Mac**: it says **Chip**
(Apple Silicon) or **Processor** (Intel).

### Windows

1. Unzip the download and double-click **Scorpion Setup x.y.z.exe**.
2. If Windows shows *"Windows protected your PC"*, click **More info → Run anyway**.
   This appears because the installer isn't signed with a paid certificate.
3. Choose where to install (the default is fine). The next page asks how Scorpion
   keeps its data: **Installed** (in your Windows profile) or **Portable** (in a
   `scorpion-data` folder inside the install folder; pick a folder on a USB stick
   and Scorpion runs from it on any Windows PC). Then click **Install**.
4. Open **Scorpion** from the Start menu or the desktop shortcut.

To uninstall: **Settings → Apps → Installed apps → Scorpion → Uninstall**.
Your chats, memories and models stay in `%APPDATA%\Scorpion` until you delete
that folder.

### Portable Windows (USB stick)

Nothing is installed and nothing is written to the computer: everything
Scorpion saves (models, chats, settings, memory) stays in a `scorpion-data`
folder next to Scorpion.exe.

- **From the installer**: on its second page, choose **Portable** and an install
  folder on the USB stick.
- **As a .zip**: `npm run dist:portable` makes `release/Scorpion-x.y.z-portable.zip`.
  Unzip it anywhere (a USB stick too) and run **Scorpion.exe**. Copy `.gguf` models
  into `scorpion-data\models` to use them without downloading.
- **One stick for Windows and Mac**: `node scripts/make-usb.mjs` assembles a stick
  with both and one shared `scorpion-data` folder.
- **One stick that also boots Scorpion OS**: put [Ventoy](https://www.ventoy.net) on
  the stick, then copy the Scorpion OS ISO and the portable folder onto it.

### Linux

Debian, Ubuntu and similar:

```bash
sudo apt install ./scorpion_x.y.z_amd64.deb
```

Any other distribution: make the AppImage executable and run it:

```bash
chmod +x Scorpion-x.y.z.AppImage && ./Scorpion-x.y.z.AppImage
```

Chat, agents, voice, faces, hand gestures and the models work anywhere. Running
the computer for you (apps, windows, volume, Wi-Fi, power) uses Wayland and
freedesktop tools: `wlrctl` and `lswt` for windows (on wlroots desktops such as
labwc and Sway), PipeWire (`wpctl`), `playerctl`, `brightnessctl`,
NetworkManager (`nmcli`), `grim` and `gio`. Scorpion OS has them all. Data is
kept in `~/.config/Scorpion`.

### Mac

1. Unzip the download and double-click the **.dmg** file.
2. In the window that opens, drag **Scorpion** onto the **Applications** folder.
3. Open **Scorpion** from Applications. The first time, macOS says *"Apple could
   not verify Scorpion is free of malware"*. Click **Done** (not Move to Trash).
4. Open **System Settings → Privacy & Security**, scroll to **Security**, click
   **Open Anyway** next to *"Scorpion" was blocked*, and enter your Mac password.
5. Open Scorpion again and click **Open Anyway**. From now on it opens normally.

On macOS 14 or older, steps 3 to 5 are simpler: right-click **Scorpion** in
Applications, choose **Open**, then click **Open**.

If you prefer Terminal, or macOS says the app *"is damaged"*, run this once and
then open Scorpion normally:

```bash
xattr -dr com.apple.quarantine /Applications/Scorpion.app
```

To uninstall: drag **Scorpion** from Applications to the Trash. Your chats,
memories and models stay in `~/Library/Application Support/Scorpion` until you
delete that folder.

### Updates

Scorpion looks for new versions on this repository's GitHub releases a couple of
minutes after it starts (when a look is due) and then every N days, weeks or
months, as you choose (**Settings → General → Updates**: the number and the unit,
**Check now**, a switch to stop it looking by itself, and a switch for the
notification that says a new version is available and, once it is downloaded,
that Scorpion needs a restart). The check only asks GitHub for the newest
version number.

- **Windows (installed):** the new installer downloads in the background and
  installs when Scorpion restarts, or right away with **Restart and update**.
  Chats, models and settings stay as they are.
- **Mac (0.1.65 and newer):** the app is signed with an Apple Developer ID and
  notarized, so it updates itself like Windows (docs/signing-mac.md). A Mac with
  an older version installs the newest by hand once.
- **Portable Windows copies:** Scorpion says a new version is out, and
  **Download** opens it.
- **Scorpion OS:** the app updates with the system (Settings → This computer).

### First start: get a model

Scorpion needs one model file. You need internet once for this, or none at all
if you copy the file from another computer.

- **Download**: open **Settings → Models** and click **Download** next to
  **Qwen3.5 4B** (2.7 GB, the recommended model).
- **Already on this computer**: **Settings → Models → Scan this computer for models…**
  finds model files you downloaded for other tools.
- **Copy from another computer**: copy a `.gguf` file onto a USB drive, then use
  **Settings → Models → Import .gguf file…**. On Windows, Scorpion keeps its
  models in `%APPDATA%\Scorpion\models`; on a Mac, in
  `~/Library/Application Support/Scorpion/models`; on Linux, in
  `~/.config/Scorpion/models` (portable: `scorpion-data\models`).

After that Scorpion works fully offline.

## Downloads and the website

The public site, **scorpionai.tech**, runs on Cloudflare (a Worker for its checkout, sign-in and downloads, a bucket for the
big files). Windows and Mac installers are free to download there (the newest GitHub release, always); the editions add
Scorpion OS, the offline model pack and USB sticks. Pushing a `v*` tag builds the installers, publishes the GitHub release,
copies them to the bucket and redeploys the site by itself; the Scorpion OS workflow does the same for the OS image. How it is
wired, and the secrets to set once, are in [docs/cloudflare-downloads.md](docs/cloudflare-downloads.md); the site itself is in
[website/README.md](website/README.md).

## Scorpion OS

Scorpion as a whole operating system: Ubuntu 24.04 LTS underneath (its kernel,
drivers and firmware for Wi-Fi, Ethernet, sound, Bluetooth, graphics and printers),
the labwc window manager, and Scorpion as the desktop, taskbar and launcher.
It runs live from a USB stick without installing, and its installer puts it on a
computer alone or alongside Windows, with a boot menu to choose. It comes with a model
and the voice built in, so Scorpion works from the first minute offline; a USB
stick can keep your changes (chats, models, settings) from boot to boot; and new
versions of Scorpion arrive through Software Updater from Scorpion's own signed
apt repository, which works on any Debian or Ubuntu system too. How to build it,
make the stick and install: [os/README.md](os/README.md). How it fits together:
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run from source

Requirements: Node.js 20+.

```bash
npm install
```

```bash
npm start
```

Open **Models** and download a model, or import a `.gguf` file you already have.
Choose a workspace folder (the folder button in the top bar), then try:
*"List the files in my workspace and summarize the project."*

## Voice

1. Open **Settings → Voice** and click **Install voice** (about 230 MB, once).
2. Click the microphone button below the message box and speak. Scorpion sends
   your message when you pause. Click it again to send early.
3. For a conversation, click the conversation button (the sound wave). Scorpion
   listens, answers aloud, then listens again. Say "stop" or click it to end.
4. The speaker button reads every reply aloud. While it's speaking, click it to stop.

### Type what I say (Windows)

Whatever you say is typed into the app in front: an email, a document, a chat,
a search box. Click where the words should go, then press **Win+Alt+T** (or
**Ctrl+Alt+T** when Windows keeps that one), or, with hand gestures on, put your
thumb and little finger out while another app is in front. A small pill at the
bottom of the screen shows it's listening. Say "new line" or "new paragraph"
for a break, "delete that" to take back the last sentence, and "stop typing" to
finish (it also stops after 20 seconds of quiet, or with the same key or sign).
It types in the language chosen in **Settings → Voice**, and nothing you say
leaves the computer. Apps running as administrator don't accept it.

### Wake it with a clap or a snap

With the orb open, **two claps** in a row (a quarter to a second apart), or one loud **finger snap**, wake it like saying its name: the humanoid sways its head hello, greets you and listens. It is plain arithmetic on the microphone's samples (`src/renderer/clap-detector.js`: a very short, loud, hissy burst that dies away at once), so nothing is downloaded. Speech, a fan, music, typing and long noises do not wake it, and one clap alone does not. The microphone is opened with its filters off while the orb is open (they would remove a clap). Say "turn off clapping" or "turn on finger snapping" to switch it, or use the switch in Settings. It needs the voice installed. plain arithmetic on the microphone's samples (: a very short, loud, hissy burst that dies away at once), so nothing is downloaded. Speech, a fan, music, typing and long noises do not wake it, and one clap alone does not. The microphone is opened with its filters off while the orb is open (they would remove a clap). Say "turn off clapping" or "turn on finger snapping" to switch it, or use the switch in Settings. It needs the voice installed.

### It waits for you, and listens for your voice

- **It waits until you are done.** A pause to think does not end your turn: Scorpion answers after at least a second and a
  half of quiet, longer the longer you have been speaking, and longer again when your sentence trails off ("and",
  "because", a comma). (Before, well under a second was enough.)
- **Voice focus** (on by default; "block background noises" / "stop blocking background noise", or Settings): the microphone's
  noise suppression is always on, the rumble below 90 Hz and the hiss above 6 kHz are cut, and a turn of listening only
  starts on a human voice and goes on while there is one. Fans, keyboards, hum and hiss no longer start a turn or hold one open.
  It is tuned for steady noises: music and a TV can still get through, and a very quiet whisper may be missed.
- **"What's that noise?"** (or "identify the background noises", "what do you hear?"): the only time Scorpion listens to the
  room itself. It listens for a few seconds with every filter off and says what it hears: voices, a low hum, clicks or
  typing, hiss, music or a beep, or very quiet. The categories are coarse (from the shape of the sound, with no sound model),
  and nothing is kept.

Choose your language, the voice and the speed in **Settings → Voice** (or the
language menu in Interact). Picking a language with an MMS voice downloads that
voice once (~38 MB); French, Spanish, Italian, Portuguese, Hindi and Haitian Creole use Kokoro and need nothing. The microphone is only used while the microphone or conversation button is listening.
Audio never leaves the computer. The page can't use the camera (except for
Interact's hand gestures, while you have them on) or the screen.

Spoken turns are answered in one to three short sentences, and Scorpion starts
talking as soon as the first phrase is ready. For the quickest replies use a small
model such as Qwen3 1.7B, or turn Thinking off.

If Scorpion says the microphone is muted or blocked: on Windows, check the mic
key on your keyboard and **Settings → Privacy & security → Microphone** ("Let
desktop apps access your microphone"); on a Mac, allow Scorpion in **System
Settings → Privacy & Security → Microphone**.

## The Store

**Home → Store** (or Apps → Store) is Scorpion's own app store, and it shows only the apps of the computer it runs on:

- **Windows**: apps from winget (Microsoft's package manager, part of Windows 10 and 11's App Installer). Browsers, music and video, chat,
  work, developer tools, utilities and games, with search, an app's page, Install, Remove and Update.
- **Mac**: Mac apps from Homebrew casks, installed into Applications. If Homebrew isn't there yet, the Store says so and *Set it up…*
  opens Terminal with Homebrew's own installer (it asks for the password there).
- **Scorpion OS**: apps from Flathub (popular, new and categories, a page for each app), a **Windows** tab for Windows
  programs that run with Wine, and **Installed** and **Updates** tabs. "Install VLC" or "get 7-Zip for Windows" works by voice,
  and right-clicking an app in Apps → My apps offers **Uninstall**. Details: [os/README.md](os/README.md).

Scorpion never goes to the internet for the store itself: winget, Homebrew or Flathub does (search, install, remove, update). Some apps
ask for administrator rights while they install; that prompt is the system's own. Scorpion remembers nothing about what you install.

## Interface size

**Settings → Look → Interface size** makes Scorpion's screens bigger or smaller as a whole: menus, buttons and pictures, not only the
text. Choose 100% to 250%, or **Automatic**: on Scorpion OS it fits the screen (150% on 1080p, 175% on 1440p, 200% on 4K), and on
Windows and Mac it stays at 100%, since the system's own display scaling already does that. Accessibility → Bigger text adds 25% on
top. On Scorpion OS the system's own apps and the terminal follow the same size.

## Hand gestures

**Hand gestures work on the orb, inside the apps it opens and in Scorpion's own screens, while Scorpion is open** (Settings → General
→ Hand gestures). They never move the real mouse pointer. Sweeps switch apps, a push goes back, thumbs answer questions, and signs open things (below). A
**held fist pauses** everything until you hold a fist again. A **closed hand thrown forward**, toward the screen (it looks bigger,
fast, staying about where it is), **swaps the orb and the humanoid**, as many times as you like, in the same slow transformation as
the voice command. Turn the camera off with
**G** in the orb, **Off** by the status line, or the switch in Settings. Your hand
isn't drawn on screen; a small status line says how many hands it sees and names each
gesture as it happens. With no hand in view the tracker checks only every third camera
frame, to save power.

On a Mac (no hand-as-mouse), the same gestures work on the orb, inside the apps it opens (your hand moves the
real mouse pointer) and in the places that open over it (Files, Apps, Library,
Settings…, with a hand cursor). Press **?** or **H** (or **Gesture guide** by the
status line) for the gestures on screen:

| Gesture | On the orb | Inside an app / a place |
|---|---|---|
| Point (index finger up) | Aim at a shortcut; **hold 1 s to open it** | Move the pointer / hand cursor |
| Quick pinch, thumb + index | Open the shortcut | Click |
| Quick pinch, thumb + middle | | Right-click |
| Pinch, hold and move | Spin the orb | Drag |
| Fist, then open wide ("zoom in") | Open the shortcut | Double-click (open a file or folder) |
| Both hands pinched, spread | Aimed at a shortcut: **fly into it and open it**; else zoom in | Files: **open the folder**; apps: zoom in |
| Both hands pinched, close | Zoom out | Files: **up a folder**; apps: zoom out |
| Two fingers up, move up or down | Turn the shortcut rings | Scroll |
| Three fingers up | Files | Files |
| Open hand, sweep left or right | Previous / next app | Previous / next app |
| Open hand, sweep up | Home | Home (the orb; the app waits, minimized) |
| Open hand, sweep down | Apps | Apps |
| Open hand, push toward the screen | Back | Back |
| Thumb + little finger out | Talk / stop talking | same |
| Thumb up or down, held | Yes / No to a question | same |
| Open palm, held still | Stop (Scorpion stops speaking) | same |
| Fist, held | Pause / resume your hands | same |

Inside an app the hand moves the real mouse pointer, but only within that app's
panel: a gesture can never click anything else. On Scorpion's screens: point to move the hand cursor, quick pinch to click, fist-then-open to double-click (open a file in Files), thumb + middle for the right-click menu, two fingers to scroll; sweeping left or right brings your other apps forward. Press **G** again to turn
gestures and the camera off.

The camera's picture isn't shown; a small status line says how many hands Scorpion sees
and what they're doing. Hand tracking uses
Google's MediaPipe hand landmarker, which runs inside Scorpion. The first time you
turn gestures on, Scorpion downloads its hand model once (about 8 MB); after that
it works offline.

The camera is off by default. It is only on while gestures are on, and goes off
when you leave Interact. Video stays on your computer and is never recorded or
sent anywhere. If the preview says the camera is blocked: on Windows, allow
**Settings → Privacy & security → Camera** ("Let desktop apps access your
camera"); on a Mac, allow Scorpion in **System Settings → Privacy & Security →
Camera**.

## Face recognition

Scorpion's face features follow the pipeline of [SeetaFace2](https://github.com/seetafaceengine/SeetaFace2):
detect faces, find 5 landmarks, align the face, turn it into a face print, and
compare prints, plus tracking and a quality check. Instead of compiling
SeetaFace2's C++ (and its 2020 models), it uses open models on the ONNX engine
Scorpion already ships, so it works the same on Windows and Mac:

| SeetaFace2 module | In Scorpion |
|---|---|
| FaceDetector + 5-point FaceLandmarker | YuNet (OpenCV Zoo, MIT) |
| FaceRecognizer | SFace (OpenCV Zoo, Apache-2.0): 128-number face prints, same person above 0.363 cosine similarity |
| FaceTracker | Keeps each face's id and name steady between camera frames |
| QualityAssessor | Size, light, sharpness and pose checks; poor photos are skipped with the reason |

1. Open **Settings → People** and click **Install face recognition** (~39 MB, once).
2. Type a name and click **Add from photos…** (2–5 clear photos) or **Add with
   camera** (five shots a moment apart). The first person added is the owner.
3. In **Interact**, press **FACE** (or F). Scorpion tracks faces, turns the orb
   toward you, shows who is talking, greets people it knows and answers them by
   name.
4. In a Build or Plan chat, ask things like *"Group the photos in Pictures/2024
   by person"* or *"Which photos in this folder show Dor?"*. Scorpion can then
   sort them into folders with your approval.
5. **Face lock**: set a PIN, then tick *Lock Scorpion until it recognizes the
   owner*. Scorpion opens locked; it unlocks for the owner's face or the PIN.
   Ctrl+L locks it right away. While locked, the app refuses every request for
   your data, not just the screen. It does not encrypt files on disk, and a
   printed photo of the owner might fool it.

People are stored as face prints (and a small thumbnail) in `faces.json` in
Scorpion's data folder. Photos are never copied or uploaded, and the camera is
only on while FACE, gestures, enrolling or the lock screen is using it.

## Getting a model with no internet at all

Scorpion keeps its own model library and doesn't share models with other apps,
so any model can be uninstalled (Models → Uninstall) and installed again at any
time. Partly downloaded files are cleaned up automatically.

Scorpion needs a model file once. You can get one in any of three ways:

1. **Download inside the app**: a one-time download from Hugging Face.
2. **Import**: on another computer, download a `.gguf` and copy it over on a USB
   drive, then use **Models → Import .gguf file**.
3. **Bundle it in the installer**: put `.gguf` files in `resources/models/` before you
   build. The installer then ships with the model, and Scorpion picks it automatically
   the first time it starts.
   ```bash
   node scripts/fetch-models.mjs resources/models qwen3.5-4b
   ```

| Catalog id | Use | Size |
|---|---|---|
| `qwen3.5-4b` | Recommended chat + agent model; best Qwen for Haitian Creole | 2.7 GB |
| `qwen3-1.7b` | Only for slow computers: fast, chat only | 1.1 GB |
| `lfm3-1.7b` | Liquid AI LFM3: a small multilingual model (16 languages, not Haitian Creole), quick with Thinking off | 1.1 GB |

The two Qwen models and LFM3 are the ones that ship (the Scorpion OS ISO bundles them and picks
the best-fitting one for the computer). The catalog also lists models you download
in the app, from the Ollama registry, with their size and checksum checked; Scorpion
never picks these by itself and they are never bundled:

| Catalog id | Use | Size |
|---|---|---|
| `gemma4-e4b` | Google Gemma 4 E4B, chat and tools | 5.1 GB |
| `deepseek-v4.1-flash-9b` | DeepSeek V4.1 Flash 9B, reasoning | 5.2 GB |
| `mimo-v2.6` | Xiaomi MiMo V2.6, reasoning | 5.2 GB |
| `embeddinggemma-2` | EmbeddingGemma 2, for Chat with documents | 290 MB |

Any other `.gguf` model works too: import it or scan for it.

Documents (chat with your files) need an embedding model: import a `.gguf` embedding file in **Models**.

## Build installers

| Platform | Command | Output |
|---|---|---|
| Windows | `npm run dist:win` | `release/Scorpion Setup x.y.z.exe` (asks: installed or portable) |
| Windows, portable | `npm run dist:portable` | `release/Scorpion-x.y.z-portable.zip`: unzip anywhere, even a USB stick, and run Scorpion.exe; nothing is installed |
| Linux | `npm run dist:linux` (on Linux) | `release/scorpion_x.y.z_amd64.deb` and an AppImage |
| Scorpion OS | GitHub **Actions → Scorpion OS → Run workflow** | `scorpion-os-x.y-amd64.iso`: boots from a USB stick, installs alone or alongside Windows ([os/README.md](os/README.md)) |
| macOS | `npm run dist:mac` (on a Mac) | `release/Scorpion-x.y.z-arm64.dmg` (Apple Silicon) or `release/Scorpion-x.y.z.dmg` (Intel) |

You can only build a macOS installer on a Mac. The included GitHub Actions workflow
(`.github/workflows/release.yml`) builds Windows, Apple Silicon and Intel Mac
installers in the cloud. Run it from the Actions tab and, if you want, list model
ids to bundle.

Unsigned builds show a warning on first launch. On Windows that's SmartScreen:
choose *More info → Run anyway*. On macOS that's Gatekeeper: drag Scorpion to
Applications, open it once, then go to *System Settings → Privacy & Security* and
click *Open Anyway* (on macOS 14 and older, right-click the app and choose *Open*).
The Mac app is ad-hoc signed, so it runs on Apple Silicon without a certificate. To
remove these warnings you need an Apple Developer ID certificate.

## Hardware acceleration

llama.cpp binaries come prebuilt, and Scorpion picks one automatically:

- macOS: Metal (Apple Silicon)
- Windows: Vulkan (NVIDIA, AMD and Intel graphics) or CPU
- Linux and Scorpion OS: Vulkan (Mesa for Intel and AMD; NVIDIA's driver from
  **Additional drivers**) or CPU

The Windows build ships without the CUDA libraries (about 545 MB): Vulkan
already drives NVIDIA cards, and the installer is 121 MB instead of 392 MB.
The Linux build leaves CUDA out for the same reason. Models far bigger than the
graphics card run on the CPU build, which measured faster than splitting them.
Flash attention is on wherever the model supports it. **Settings → General →
Performance → Light** calms the orb and background work and runs the smaller, faster model
instead of the one you chose (Settings warns before you turn it on).

The Models page shows the active backend, how many layers are on the GPU,
and a tag on every model: *Fast here* (fits in graphics memory), *Slower here*
(part runs on the CPU), or *Too big*.

### Speed tips

- Pick a model tagged *Fast here*. On a 4 GB laptop GPU, a 4B model at 4-bit writes
  about 45 tokens/second; an 8-bit 4B model that doesn't fit managed about 6.
- "Thinking" models write hidden reasoning before every answer, so they feel
  much slower to start. Use the **Thinking** switch in the chat to turn it down or off.
- `node scripts/bench.mjs <model.gguf>` measures speed on your machine, and
  `node scripts/prompt-size.mjs <model.gguf>` shows how much every new chat
  has to read before answering.

## Tests

```bash
npm test
```

The unit tests run on any OS, including the Linux system layer's parsers
(`test/linux-control.test.js`). The release workflow also starts each packaged
app and checks it (`scripts/smoke-test.mjs`), and Scorpion OS's workflow boots
the ISO in QEMU and checks the session, crash recovery, the lock screen and
waking from sleep (`os/test/boot-test.mjs`). What runs where, and what to
check by hand: [docs/TESTING.md](docs/TESTING.md).

```bash
node scripts/e2e-agent.mjs path/to/chat.gguf path/to/embed.gguf
```

```bash
node scripts/e2e-memory.mjs path/to/chat.gguf
```

```bash
node scripts/e2e-team.mjs path/to/chat.gguf
```

### How helper agents share memory

A helper agent needs a context of its own. If your GPU or RAM has room, Scorpion
keeps a second context sequence for helpers, so they run alongside the main chat.
If not (common on laptops with integrated graphics), the helper borrows the main
chat's context while the main chat waits. The main chat then re-reads its history
when it continues. This works on any machine; it's just slower.

## Security model

- File tools resolve every path and follow symlinks, so the agent can only reach
  the workspace and folders you allowed. Any other folder needs your *Allow*
  first, and scheduled agents never ask: they only get the workspace and the
  folders you marked *Always allow*. With *Full access* every drive is allowed.
- Operating-system folders (Windows, Program Files, ProgramData; /System, /usr,
  /bin, /etc, /Library…) can be read but never changed, whatever the setting.
- Online mode is off until you turn it on. Web pages are treated as untrusted
  data, and addresses on your own computer or local network (localhost, router,
  NAS, 192.168.x.x and the like) are refused, including through redirects.
- `write_file`, `edit_file` and `run_command` need your approval unless you turn on
  Auto-approve. Plan mode hides those tools from the model completely.
- `run_command` and `run_code` run real programs. Approval is the only safeguard,
  so read them before you allow them.
- Each agent sees only the tools it is allowed to use, and helper agents can't
  delegate further. A scheduled agent runs with nobody watching, so its file
  changes and commands are refused unless you tick "Allow it to change files" for
  that schedule.
- Face lock: while locked, the main process refuses every request except the lock
  screen's own; the PIN is stored only as a salted scrypt hash in `lock.json`.
- The UI runs with `contextIsolation`, `sandbox` and a strict CSP, and has no Node access.

## License

Apache-2.0.

The Interact orb is adapted from [ULTRON Orb UI](https://github.com/SAGAR-TAMANG/ultron-by-sagar-builds)
by Sagar Tamang (MIT, see `src/renderer/ORB-LICENSE.txt`). It uses
[three.js](https://threejs.org) (MIT); the few add-ons it needs are copied in
`src/vendor/three-addons` because installers leave out `node_modules` example folders.
Its hand gestures follow the same project's hand tracker and use
[MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision)
(Apache-2.0, © Google), whose hand model is downloaded from Google on first use.

Face recognition uses YuNet (MIT, © Shiqi Yu) and SFace (Apache-2.0) from the
OpenCV Model Zoo, downloaded from Hugging Face on first use; its design follows
SeetaFace2 (BSD-2, © SeetaTech / ICT CAS), whose code is not included.

Scorpion's design was informed by studying Jan (Apache-2.0, © Menlo Research).
Scorpion contains none of Jan's source code.
