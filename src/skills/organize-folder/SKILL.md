---
name: organize-folder
description: "Tidy a messy folder (like Downloads) into subfolders by type or topic, safely."
---

1. list_files the folder (depth 1), unless you already have the list.
2. Choose the folders. If the user named them, use exactly those. If not, use folders that already exist, or `Documents/`, `Images/`, `Videos/`, `Music/`, `Archives/`, `Installers/`.
   Go by the file's ending: jpg, png, heic are pictures; pdf, docx, xlsx, txt are documents; mp3, wav are music. A file that fits none of the folders stays where it is.
3. Call move_files once per folder, with every file that goes there. Do not ask first in the chat: Scorpion shows the user each move and waits for their Allow. Only ask first when more than 50 files would move.
4. Each result lists the files that are still not in a folder. Before you finish, go through that list again and move every file that fits one of the folders.
5. Never delete, rename or overwrite. If a name is already taken, move that one file with move_file and add " (2)" before the extension.
6. Skip files in use and hidden or system files (names starting with "." or "~$").
7. Finish with a short table: folder, number of files moved, and anything left in place and why.
