---
name: powershell-helper
description: "Tested Windows PowerShell commands for everyday jobs: files, disk space, network, programs, zips. Copy one instead of guessing."
---

1. Use a tool instead of a command when there is one: processes, startup_apps, services, scheduled_tasks, restore_point, system_info, pc_cleaner, install_app, list_files.
2. Otherwise find the job below, copy its command and change only the words in CAPITALS. Keep the single quotes around a path; a ' inside it is written twice.
3. Run it with run_command. Use command_session when it takes more than a minute or asks something.
4. Look before you change: run the command that lists first, tell the user what it found, then the one that changes. Never delete with a command: use recycle_path.
5. Read the output before you answer. If it failed, change one thing and try once more, then say what went wrong.

This is Windows PowerShell 5.1: join commands with ; and not &&. There is no grep, head or sudo.

Files
- Biggest files: `Get-ChildItem -LiteralPath 'FOLDER' -Recurse -File -ErrorAction SilentlyContinue | Sort-Object Length -Descending | Select-Object -First 20 @{n='MB';e={[math]::Round($_.Length/1MB,1)}}, FullName | Format-Table -AutoSize -Wrap`
- Size of a folder in GB: `[math]::Round((Get-ChildItem -LiteralPath 'FOLDER' -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum/1GB,2)`
- Changed in the last 7 days: `Get-ChildItem -LiteralPath 'FOLDER' -Recurse -File | Where-Object LastWriteTime -gt (Get-Date).AddDays(-7) | Select-Object LastWriteTime, FullName`
- Find words in files: `Get-ChildItem -LiteralPath 'FOLDER' -Recurse -File -Include *.txt,*.md | Select-String -SimpleMatch 'WORDS' | Select-Object Path, LineNumber, Line`
- Make a zip: `Compress-Archive -LiteralPath 'FOLDER' -DestinationPath 'NAME.zip'`
- Open a zip: `Expand-Archive -LiteralPath 'NAME.zip' -DestinationPath 'NEW FOLDER'`
- Checksum: `(Get-FileHash -LiteralPath 'FILE').Hash`

Computer
- Free space: `Get-PSDrive -PSProvider FileSystem | Select-Object Name, @{n='FreeGB';e={[math]::Round($_.Free/1GB,1)}}`
- Installed version of a program: `Get-Package -Name '*NAME*' -ErrorAction SilentlyContinue | Select-Object Name, Version`
- Recent errors: `Get-WinEvent -FilterHashtable @{LogName='System';Level=1,2;StartTime=(Get-Date).AddDays(-1)} -MaxEvents 15 -ErrorAction SilentlyContinue | Select-Object TimeCreated, ProviderName, Message | Format-List`

Network
- Is it connected: `Test-NetConnection -ComputerName '1.1.1.1' -Port 443 | Select-Object TcpTestSucceeded`
- Do names work: `Resolve-DnsName 'example.com' | Select-Object Name, IPAddress`
- Own addresses: `Get-NetIPConfiguration | Select-Object InterfaceAlias, IPv4Address, IPv4DefaultGateway`
- Forget old names: `Clear-DnsClientCache`
- What uses a port: `Get-NetTCPConnection -LocalPort PORT -ErrorAction SilentlyContinue | Select-Object State, OwningProcess`
