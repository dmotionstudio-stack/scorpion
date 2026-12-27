// Looking after a Windows PC, for the tools processes, startup_apps, services, scheduled_tasks and restore_point (tools.js): what runs and
// what it uses, what starts with Windows, services, tasks, and a restore point before something risky. Everything goes through Windows' own
// commands with quoted values. What Windows or its protection needs is never ended, stopped or switched off, whatever the model asks.
// What needs administrator rights goes through Windows' own question (UAC): Scorpion never has those rights itself, and the elevated
// part answers with an exit code only. Tested in test/pc-manage.test.js.
import path from 'node:path';
import { runPs, psQuote as q } from './windows-control.js';

const json = (text) => { const v = text ? JSON.parse(text) : []; return Array.isArray(v) ? v : [v]; };
const clean = (v, max = 120) => String(v ?? '').replace(/[\r\n\t\0]+/g, ' ').trim().slice(0, max);

// ---------- administrator ----------
const encode = (s) => Buffer.from(s, 'utf16le').toString('base64');
// Runs `script` as administrator after Windows asked the person. The script ends with an exit code; that code is all that comes back.
export async function runElevated(script, { run = runPs, timeout = 5 * 60_000 } = {}) {
  const inner = encode(`$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; try { ${script} } catch { exit 1 }; exit 0`);
  try {
    return Number(await run(`$p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand','${inner}'; $p.ExitCode`, { timeout }));
  } catch (err) {
    if (/took too long/.test(err.message)) throw err;
    throw new Error("Windows' administrator question was not answered with Yes, so nothing was changed. Do not try again unless the user asks.");
  }
}

// ---------- processes ----------
// Ending one of these stops or logs off Windows, or switches its protection off.
const CORE = new Set(['system', 'idle', 'registry', 'secure system', 'memory compression', 'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'lsaiso', 'svchost', 'dwm', 'fontdrvhost', 'sihost', 'ctfmon', 'logonui', 'userinit', 'conhost', 'runtimebroker', 'dllhost', 'wudfhost', 'spoolsv', 'audiodg', 'msmpeng', 'mpdefendercoreservice', 'nissrv', 'securityhealthservice', 'mssense', 'taskhostw', 'startmenuexperiencehost', 'shellexperiencehost']);
export const isCoreProcess = (name) => CORE.has(String(name || '').toLowerCase().replace(/\.exe$/, ''));

export async function listProcesses({ by = 'memory', run = runPs } = {}) {
  // Two looks, 700 ms apart: how much processor time each used in between.
  const rows = json(await run(`$a = @{}; Get-Process | ForEach-Object { if ($_.CPU -ne $null) { $a[$_.Id] = $_.CPU } }; $t = Get-Date; Start-Sleep -Milliseconds 700; $now = Get-Process; $s = ((Get-Date) - $t).TotalSeconds * [Environment]::ProcessorCount
@($now | Where-Object { $_.Id -gt 4 } | Group-Object ProcessName | ForEach-Object {
  $c = 0; foreach ($p in $_.Group) { if ($a.ContainsKey($p.Id) -and $p.CPU -ne $null) { $c += $p.CPU - $a[$p.Id] } }
  [pscustomobject]@{ name = $_.Name; count = $_.Count; mb = [math]::Round(($_.Group | Measure-Object WorkingSet64 -Sum).Sum / 1MB); cpu = [math]::Round(100 * $c / $s, 1); about = ($_.Group | Where-Object { $_.Description } | Select-Object -First 1).Description; frozen = [bool]($_.Group | Where-Object { $_.MainWindowHandle -ne 0 -and -not $_.Responding }) }
}) | ConvertTo-Json -Compress`));
  const key = by === 'cpu' ? 'cpu' : 'mb';
  return rows.sort((x, y) => Number(y.frozen) - Number(x.frozen) || y[key] - x[key]);
}

// name: a program's name as listed (chrome) or its number (pid). own: Scorpion's own process numbers.
export async function endProcess(target, { own = [process.pid, process.ppid], ownName = path.basename(process.execPath, '.exe'), run = runPs } = {}) {
  const t = clean(target, 80).replace(/\.exe$/i, '');
  if (!t || /[*?[\]]/.test(t)) throw new Error('Give the exact name of one program, as processes lists it.');
  const pick = /^\d+$/.test(t) ? `Get-Process -Id ${t} -ErrorAction SilentlyContinue` : `Get-Process | Where-Object { $_.ProcessName -eq ${q(t)} }`;
  const found = json(await run(`@(${pick} | Select-Object Id, ProcessName) | ConvertTo-Json -Compress`));
  if (!found.length) throw new Error(`No program called "${t}" is running. Call processes with action "list" for the names.`);
  const name = found[0].ProcessName;
  if (found.some((p) => isCoreProcess(p.ProcessName) || p.Id <= 4)) throw new Error(`${name} is a part of Windows that has to keep running, so I do not end it.`);
  if (name.toLowerCase() === 'explorer') throw new Error('explorer is the Windows desktop and taskbar. To restart it the user can sign out and in again.');
  if (found.some((p) => own.includes(p.Id)) || name.toLowerCase() === ownName.toLowerCase() || /^scorpion/i.test(name)) throw new Error('That is Scorpion itself.');
  const ids = found.map((p) => p.Id).join(',');
  const left = json(await run(`Stop-Process -Id ${ids} -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 600; @(Get-Process -Id ${ids} -ErrorAction SilentlyContinue | Select-Object Id) | ConvertTo-Json -Compress`));
  if (left.length === found.length) throw new Error(`Windows did not let me end ${name}: it probably runs as administrator.`);
  return { name, ended: found.length - left.length, left: left.length };
}

// ---------- what starts with Windows ----------
const APPROVED = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved';
const RUN_KEYS = [
  { id: 'user', run: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', approved: `HKCU:\\${APPROVED}\\Run`, admin: false },
  { id: 'all', run: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', approved: `HKLM:\\${APPROVED}\\Run`, admin: true },
  { id: 'all32', run: 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run', approved: `HKLM:\\${APPROVED}\\Run32`, admin: true },
];
const FOLDERS = [
  { id: 'folder', dir: "[Environment]::GetFolderPath('Startup')", approved: `HKCU:\\${APPROVED}\\StartupFolder`, admin: false },
  { id: 'folderAll', dir: "[Environment]::GetFolderPath('CommonStartup')", approved: `HKLM:\\${APPROVED}\\StartupFolder`, admin: true },
];
const PLACES = Object.fromEntries([...RUN_KEYS, ...FOLDERS].map((p) => [p.id, p]));
const PROTECTS = /securityhealth|windows ?defender|antivirus|anti-virus|malware|bitdefender|kaspersky|norton|mcafee|avast|\bavg\b|\beset\b|sophos/i;

// Windows' own mark: an even first byte (2, 6) is on, an odd one (3, 7) is off, none is on.
export async function listStartup({ run = runPs } = {}) {
  const on = '$v = if ($ap) { $ap.GetValue($n) }; $on = -not ($v -and ($v[0] % 2));';
  const keys = RUN_KEYS.map((k) => `$ap = Get-Item -LiteralPath ${q(k.approved)} -ErrorAction SilentlyContinue; $k = Get-Item -LiteralPath ${q(k.run)} -ErrorAction SilentlyContinue; if ($k) { foreach ($n in $k.GetValueNames()) { if ($n) { ${on} $r += [pscustomobject]@{ name = $n; command = [string]$k.GetValue($n); on = $on; place = '${k.id}' } } } }`);
  const dirs = FOLDERS.map((f) => `$ap = Get-Item -LiteralPath ${q(f.approved)} -ErrorAction SilentlyContinue; $d = ${f.dir}; if ($d -and (Test-Path -LiteralPath $d)) { foreach ($i in Get-ChildItem -LiteralPath $d -File) { if ($i.Name -ne 'desktop.ini') { $n = $i.Name; ${on} $r += [pscustomobject]@{ name = $n; command = $i.FullName; on = $on; place = '${f.id}' } } } }`);
  return json(await run(`$r = @(); ${[...keys, ...dirs].join('\n')}\n@($r) | ConvertTo-Json -Compress`));
}

export function findStartup(items, wanted) {
  const norm = (s) => String(s || '').toLowerCase().replace(/\.(lnk|exe|url)$/, '').trim();
  const w = norm(wanted);
  if (!w) return { items: [] };
  const exact = items.filter((i) => norm(i.name) === w);
  const some = exact.length ? exact : items.filter((i) => norm(i.name).includes(w));
  return { items: some };
}

// Turned off the way Task Manager does it: the entry stays, so it can be turned on again.
export async function setStartup(wanted, on, { run = runPs, elevate = runElevated } = {}) {
  const items = await listStartup({ run });
  const { items: found } = findStartup(items, clean(wanted));
  if (!found.length) throw new Error(`Nothing called "${clean(wanted)}" starts with Windows here. The list: ${items.map((i) => i.name).join(', ') || 'empty'}. Store apps are only in Settings (windows_settings, page startup).`);
  if (found.length > 1) throw new Error(`Several match: ${found.map((i) => i.name).join(', ')}. Say which, with the whole name.`);
  const [item] = found;
  if (!on && (PROTECTS.test(item.name) || PROTECTS.test(item.command))) throw new Error(`${item.name} protects this PC, so I do not turn it off.`);
  if (item.on === on) return { name: item.name, on, already: true };
  const place = PLACES[item.place];
  const bytes = on ? '([byte[]](2,0,0,0,0,0,0,0,0,0,0,0))' : '([byte[]]((3,0,0,0) + [BitConverter]::GetBytes([DateTime]::UtcNow.ToFileTimeUtc())))';
  const script = `if (-not (Test-Path -LiteralPath ${q(place.approved)})) { New-Item -Path ${q(place.approved)} -Force | Out-Null }; New-ItemProperty -LiteralPath ${q(place.approved)} -Name ${q(item.name)} -PropertyType Binary -Value ${bytes} -Force | Out-Null`;
  if (place.admin) await elevate(script, { run }); else await run(script);
  const now = (await listStartup({ run })).find((i) => i.place === item.place && i.name === item.name);
  if (!now || now.on !== on) throw new Error(`Windows did not keep the change for ${item.name}.`);
  return { name: item.name, on, already: false };
}

// ---------- services ----------
const CORE_SERVICES = new Set(['rpcss', 'rpceptmapper', 'dcomlaunch', 'lsm', 'samss', 'keyiso', 'vaultsvc', 'windefend', 'wdnissvc', 'mdcoresvc', 'sense', 'securityhealthservice', 'wscsvc', 'mpssvc', 'bfe', 'eventlog', 'cryptsvc', 'plugplay', 'power', 'profsvc', 'usermanager', 'schedule', 'gpsvc', 'brokerinfrastructure', 'systemeventsbroker', 'timebrokersvc', 'coremessagingregistrar', 'staterepository', 'winmgmt', 'nsi', 'dhcp', 'dnscache', 'wlansvc', 'netprofm', 'nlasvc', 'trustedinstaller', 'appinfo', 'uxsms', 'themes', 'fontcache', 'tokenbroker']);
export const isCoreService = (name) => CORE_SERVICES.has(String(name || '').toLowerCase().replace(/_[0-9a-f]{4,}$/, ''));

export async function listServices(filter = '', { run = runPs } = {}) {
  const f = clean(filter, 60);
  return json(await run(`$f = ${q(f)}; @(Get-CimInstance Win32_Service | Where-Object { -not $f -or $_.Name.IndexOf($f, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or ([string]$_.DisplayName).IndexOf($f, [StringComparison]::OrdinalIgnoreCase) -ge 0 } | ForEach-Object { [pscustomobject]@{ name = $_.Name; title = $_.DisplayName; state = $_.State; start = $_.StartMode } }) | ConvertTo-Json -Compress`));
}

export async function controlService(action, wanted, { run = runPs, elevate = runElevated } = {}) {
  if (!['start', 'stop', 'restart'].includes(action)) throw new Error('action must be list, start, stop or restart.');
  const w = clean(wanted, 80).toLowerCase();
  if (!w) throw new Error('Give the name of the service.');
  const all = await listServices(w, { run });
  const s = all.find((x) => x.name.toLowerCase() === w) || all.find((x) => String(x.title).toLowerCase() === w) || (all.length === 1 ? all[0] : null);
  if (!s) throw new Error(all.length ? `Several match: ${all.slice(0, 12).map((x) => `${x.name} (${x.title})`).join(', ')}. Give one exact name.` : `There is no service called "${clean(wanted)}".`);
  if (action !== 'start' && isCoreService(s.name)) throw new Error(`${s.title} (${s.name}) is needed by Windows or protects it, so I do not stop it.`);
  if (action === 'start' && s.start === 'Disabled') throw new Error(`${s.title} is disabled in Windows, so it cannot be started.`);
  if ((action === 'start' && s.state === 'Running') || (action === 'stop' && s.state === 'Stopped')) return { ...s, already: true };
  // Never more than the one named: a service others depend on is not stopped (no -Force).
  const n = q(s.name);
  const code = await elevate({ start: `Start-Service -Name ${n}`, stop: `Stop-Service -Name ${n}`, restart: `Restart-Service -Name ${n}` }[action], { run });
  const now = (await listServices(s.name, { run })).find((x) => x.name === s.name);
  const good = now?.state === (action === 'stop' ? 'Stopped' : 'Running');
  if (code !== 0 || !good) throw new Error(`Windows did not ${action} ${s.title} (it is ${now?.state || 'unknown'} now). Another service may depend on it.`);
  return { ...now, already: false };
}

// ---------- scheduled tasks ----------
const FOLDER = '\\Scorpion\\'; // the tasks made here; only these can be deleted
const DAYS = { sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };
// "daily 09:00", "weekly mon 09:00", "once 2027-01-05 09:00" -> the trigger, in words and in PowerShell.
export function parseWhen(when, now = new Date()) {
  const m = /^\s*(?:(daily|every day)|(?:weekly|every)\s+(sun|mon|tue|wed|thu|fri|sat)[a-z]*|once\s+(\d{4})-(\d{2})-(\d{2}))\s+(?:at\s+)?(\d{1,2}):(\d{2})\s*$/i.exec(String(when || ''));
  if (!m) throw new Error('Say when as "daily 09:00", "weekly mon 09:00" or "once 2027-01-05 09:00" (24-hour clock).');
  const [h, min] = [Number(m[6]), Number(m[7])];
  if (h > 23 || min > 59) throw new Error(`${m[6]}:${m[7]} is not a time.`);
  const time = `${String(h).padStart(2, '0')}:${m[7]}`;
  if (m[1]) return { words: `every day at ${time}`, ps: `New-ScheduledTaskTrigger -Daily -At '${time}'` };
  if (m[2]) { const day = DAYS[m[2].toLowerCase()]; return { words: `every ${day} at ${time}`, ps: `New-ScheduledTaskTrigger -Weekly -DaysOfWeek ${day} -At '${time}'` }; }
  const [y, mo, d] = [Number(m[3]), Number(m[4]), Number(m[5])];
  const at = new Date(y, mo - 1, d, h, min);
  if (at.getMonth() !== mo - 1 || at.getDate() !== d) throw new Error(`${m[3]}-${m[4]}-${m[5]} is not a date.`);
  if (at <= now) throw new Error('That time has already passed.');
  return { words: `once, on ${m[3]}-${m[4]}-${m[5]} at ${time}`, ps: `New-ScheduledTaskTrigger -Once -At ([datetime]::new(${y},${mo},${d},${h},${min},0))` };
}
// The command as Task Scheduler shows it: readable, so the person can see there what it runs.
const taskArgument = (command) => `-NoProfile -WindowStyle Hidden -Command "${command.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;

export async function listTasks(filter = '', { run = runPs } = {}) {
  const f = clean(filter, 60);
  return json(await run(`$f = ${q(f)}; @(Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\\Microsoft\\*' -and (-not $f -or $_.TaskName.IndexOf($f, [StringComparison]::OrdinalIgnoreCase) -ge 0) } | ForEach-Object { $i = $_ | Get-ScheduledTaskInfo -ErrorAction SilentlyContinue; [pscustomobject]@{ name = $_.TaskName; folder = $_.TaskPath; state = [string]$_.State; next = [string]$(if ($i.NextRunTime) { $i.NextRunTime.ToString('yyyy-MM-dd HH:mm') }); last = [string]$(if ($i.LastRunTime -and $i.LastRunTime.Year -gt 2000) { $i.LastRunTime.ToString('yyyy-MM-dd HH:mm') }); runs = [string](@($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join '; ') } }) | ConvertTo-Json -Compress`));
}

export async function createTask({ name, command, when }, { run = runPs } = {}) {
  const n = clean(name, 60);
  if (!n || /[\\/:*?"<>|]/.test(n)) throw new Error('Give the task a short name without \\ / : * ? " < > |');
  const c = String(command || '').replace(/[\r\n]+/g, '; ').trim();
  if (!c) throw new Error('Give the PowerShell command the task runs.');
  if (c.length > 4000) throw new Error('That command is too long for a task: save it as a script file and run the file.');
  const t = parseWhen(when);
  await run(`if (Get-ScheduledTask -TaskPath ${q(FOLDER)} -TaskName ${q(n)} -ErrorAction SilentlyContinue) { throw 'There is already a task with that name. Delete it first or use another name.' }
$a = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ${q(taskArgument(c))}
$t = ${t.ps}
$s = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskPath ${q(FOLDER)} -TaskName ${q(n)} -Action $a -Trigger $t -Settings $s -Description 'Made by Scorpion' | Out-Null`);
  const made = (await listTasks(n, { run })).find((x) => x.name === n && x.folder === FOLDER);
  if (!made) throw new Error('Windows did not keep the task.');
  return { ...made, words: t.words };
}

export async function controlTask(action, wanted, { run = runPs } = {}) {
  const w = clean(wanted, 100).toLowerCase();
  if (!w) throw new Error('Give the name of the task.');
  const all = await listTasks('', { run });
  const same = all.filter((t) => t.name.toLowerCase() === w || `${t.folder}${t.name}`.toLowerCase() === w);
  const found = same.length ? same : all.filter((t) => t.name.toLowerCase().includes(w));
  if (!found.length) throw new Error(`There is no task called "${clean(wanted)}" (Windows' own tasks are left alone).`);
  if (found.length > 1) throw new Error(`Several match: ${found.slice(0, 12).map((t) => t.folder + t.name).join(', ')}. Give one whole name.`);
  const [t] = found;
  if (action === 'delete' && t.folder !== FOLDER) throw new Error(`${t.name} was not made by Scorpion, so I do not delete it. It can be turned off with "disable".`);
  if (action === 'disable' && (PROTECTS.test(t.name) || PROTECTS.test(t.runs))) throw new Error(`${t.name} protects this PC, so I do not turn it off.`);
  const verb = { run: 'Start-ScheduledTask', enable: 'Enable-ScheduledTask', disable: 'Disable-ScheduledTask', delete: 'Unregister-ScheduledTask -Confirm:$false' }[action];
  if (!verb) throw new Error('action must be list, create, run, enable, disable or delete.');
  try { await run(`${verb} -TaskPath ${q(t.folder)} -TaskName ${q(t.name)} | Out-Null`); } catch (err) {
    throw new Error(/denied/i.test(err.message) ? `Windows only lets an administrator change ${t.name}. The user can do it in Task Scheduler.` : err.message);
  }
  return t;
}

// ---------- restore point ----------
export async function createRestorePoint(name, { run = runPs, elevate = runElevated } = {}) {
  const n = clean(name, 60) || 'Scorpion';
  const code = await elevate(`$last = { (Get-ComputerRestorePoint | Select-Object -Last 1).SequenceNumber }; $before = & $last; try { Checkpoint-Computer -Description ${q(n)} -RestorePointType MODIFY_SETTINGS -WarningAction SilentlyContinue } catch { exit 4 }; if ((& $last) -eq $before) { exit 3 }`, { run });
  if (code === 0) return `Restore point "${n}" made. To go back to it: restore_point with action "open".`;
  if (code === 3) return 'Windows made no new restore point, because there is already one from the last 24 hours. That one can be used to go back.';
  throw new Error(code === 4 ? 'Windows could not make a restore point. System Protection is probably off: the user can turn it on in Control Panel → System → System Protection. Do not go on with a risky change without telling the user.' : 'Windows did not make a restore point.');
}
// Going back is the person's own decision, in Windows' own window.
export async function openRestore({ run = runPs } = {}) {
  try { await run('Start-Process rstrui.exe'); } catch { throw new Error("Windows' System Restore was not opened (its administrator question was not answered with Yes)."); }
  return "Windows' System Restore is open. The user chooses the point there; the PC restarts.";
}
