---
name: use-any-app
description: "Do a task inside another program step by step: read the screen, do one thing, check what changed, go on. For clicking, typing and menus."
---

1. Say in one short line what the end result will look like ("the file is saved as notes.txt"). That is how you know you are done.
2. Is there a tool that does it without the screen? Use that instead: open_path for a file, windows_settings for a setting, system_control for sound or brightness, clipboard for text to paste.
3. Open the program with open_app, or bring it forward with switch_window. Stay in it: every step goes back to that app by itself. Give another app's name in "window" only when the task needs that app too.
4. Look with screen_read. Use the names exactly as they are written there. Never guess a name.
5. Do ONE thing: screen_click, screen_type, screen_keys or screen_mouse. To type, click the field first.
6. Read what the answer says changed.
   - What you expected: go on with the next step.
   - Nothing changed: do not do the same again. Look with screen_read, then try another way: the exact name, a menu, a shortcut, or scroll to find it.
   - It takes a while (a download, a build): use screen_read with "until" and the words that show it is done.
   - Another app came to the front: ignore it and go on.
   - A question or a warning opened: read it. If it is about losing, sending, paying or deleting something, stop and ask the user.
7. Repeat 5 and 6 until the end result of step 1 is on the screen. Look once more with screen_read before you say it is done.
8. After two different tries that did not work, stop. Say what you did, what the screen shows now, and what the user can do.

Shortcuts that work almost everywhere: ctrl+s save, ctrl+z undo, ctrl+a select all, ctrl+f find, tab next field, esc close a menu, alt opens the menu bar.

Never type a password, a card number or a code: ask the user to do that step, then go on.
