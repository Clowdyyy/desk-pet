# Runs on a real Windows: installs the old version, clicks, types, carries him, then lets him update himself.
param([string]$Old, [string]$Out)
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Only for the throw-away machines of GitHub: it moves the mouse and installs programs.' }
New-Item -ItemType Directory -Force $Out | Out-Null
$log = Join-Path (Resolve-Path $Out) 'pet.log'
$env:GHOSTLING_LOG = $log
[Environment]::SetEnvironmentVariable('GHOSTLING_LOG', $log, 'User') # the installer starts him through the Explorer, which has its own copy
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class U {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public static int Owner(int x, int y) { P p; p.X = x; p.Y = y; uint id; GetWindowThreadProcessId(WindowFromPoint(p), out id); return (int)id; }
}
'@
[U]::SetProcessDPIAware() | Out-Null
$failed = 0
function Check($name, $ok, $more = '') { if (-not $ok) { $script:failed++ }; Write-Host "$(if ($ok) {'PASS'} else {'FAIL'}) $name $more" }
function Lines { if (Test-Path $log) { @(Get-Content $log -Encoding utf8) } else { @() } }
function WaitFor($pattern, $seconds, $from = 0) {
  for ($i = 0; $i -lt $seconds * 5; $i++) {
    $hit = Lines | Select-Object -Skip $from | Where-Object { $_ -match $pattern } | Select-Object -First 1
    if ($hit) { return $hit }
    Start-Sleep -Milliseconds 200
  }
  return $null
}
function Shot($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $bmp.Save((Join-Path (Resolve-Path $Out) "$name.png")); $g.Dispose(); $bmp.Dispose()
}
function Press($down) { [U]::mouse_event($(if ($down) { 2 } else { 4 }), 0, 0, 0, [UIntPtr]::Zero) }
function Go($x, $y) { [U]::SetCursorPos($x, $y) | Out-Null; Start-Sleep -Milliseconds 300 }
function Owner($x, $y) { (Get-Process -Id ([U]::Owner($x, $y)) -ErrorAction SilentlyContinue).ProcessName }

Start-Process $Old -ArgumentList '/S' -Wait
$exe = Join-Path $env:LOCALAPPDATA 'Ghostling\ghostling.exe'
Check 'installed for this user' (Test-Path $exe)
$conf = Join-Path $env:APPDATA 'io.github.clowdyyy.ghostling\settings.json'; New-Item -ItemType Directory -Force (Split-Path $conf) | Out-Null
[IO.File]::WriteAllText($conf, '{"lastVersion":"0.0.1"}') # as somebody who already knows him; the first meeting is further down
Go 200 200
$front = [U]::GetForegroundWindow()
Start-Process $exe
$ready = WaitFor '^ready' 60
Check 'started' $ready $ready
if (-not $ready) { Shot 'failed'; exit 1 }
$null = $ready -match 'ready (\S+) at (-?\d+),(-?\d+)'; $first = $Matches[1]; $x = [int]$Matches[2]; $y = [int]$Matches[3]
Start-Sleep 2; Shot '1-hello'
Check 'did not take the keyboard' ([U]::GetForegroundWindow() -eq $front)
Go ($x - 250) ($y - 250)
Check 'clicks beside him reach the desktop' ((Owner ($x - 250) ($y - 250)) -notmatch 'ghostling|msedgewebview2') (Owner ($x - 250) ($y - 250))
Go $x $y
Check 'the pointer is on him' ((Owner $x $y) -match 'ghostling|msedgewebview2') (Owner $x $y)
Press $true; Press $false
Check 'a click opens the question' (WaitFor '^ask open' 5)
Check 'wakes up when somebody is here' (-not (Lines | Where-Object { $_ -match '^frame sleep' }) -or (WaitFor '^awake' 5))
Start-Sleep -Milliseconds 500
[System.Windows.Forms.SendKeys]::SendWait('what time is it'); Start-Sleep -Milliseconds 300; Shot '2-ask'
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Check 'answers by himself' (WaitFor '^say It is \d\d:\d\d' 5); Start-Sleep -Milliseconds 400; Shot '3-answer'
Press $true; Start-Sleep -Milliseconds 100
1..20 | ForEach-Object { [U]::SetCursorPos($x - 20 * $_, $y - 10 * $_) | Out-Null; Start-Sleep -Milliseconds 25 }
Start-Sleep -Milliseconds 300; Press $false
$drop = WaitFor '^dropped' 5
$null = $drop -match '(-?\d+),(-?\d+)'
Check 'carried by the mouse' ($drop -and [Math]::Abs([int]$Matches[1] - ($x - 400)) -lt 12 -and [Math]::Abs([int]$Matches[2] - ($y - 200)) -lt 12) "$drop from $x,$y"
Go 300 300
function Ours { Get-Process ghostling, msedgewebview2 -ErrorAction SilentlyContinue }
$a = (Ours | Measure-Object CPU -Sum).Sum; Start-Sleep 8; $now = Ours | Measure-Object CPU -Sum
Write-Host ("LOAD {0:n1}% of one core, {1:n0} MB private in {2} processes" -f (($now.Sum - $a) / 8 * 100), ((Ours | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB), $now.Count)

$offer = WaitFor '^offer' 45
Check 'flies up with the news' $offer $offer; Start-Sleep -Milliseconds 400; Shot '4-offer'
if ($offer) {
  $n = (Lines).Count
  $null = $offer -match 'offer (-?\d+),(-?\d+)'
  Go ([int]$Matches[1]) ([int]$Matches[2]); Press $true; Press $false
  Check 'loads the new version' (WaitFor '^loaded' 60); Shot '5-bar'
  $again = WaitFor '^ready' 90 $n
  Check 'came back as the new version' ($again -and $again -notmatch "ready $([regex]::Escape($first)) ") $again
  Check 'says so' (WaitFor '^say I am updated' 10 $n); Start-Sleep -Milliseconds 600; Shot '6-updated'
}
Check 'keeps his settings' ((Get-Content (Join-Path $env:APPDATA 'io.github.clowdyyy.ghostling\settings.json') -Raw) -match '"pos"')

# what he does on the computer without the internet; every deed is checked by looking at the computer, not at his words
Get-Process ghostling -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 1
[IO.File]::WriteAllText($conf, '{"lang":"en","lastVersion":"9.9.9","updates":false,"wander":false}')
Start-Process notepad; Start-Sleep 3
$n = (Lines).Count; Start-Process $exe
$at = WaitFor '^ready' 30 $n; Check 'starts for the deeds' $at $at; Start-Sleep 2
if ($at) {
  $null = $at -match ' at (-?\d+),(-?\d+)'; $hx = [int]$Matches[1]; $hy = [int]$Matches[2]
  function Ask($text, $answer = '^say ', $seconds = 8) {
    Go $hx $hy; $script:n = (Lines).Count; Press $true; Press $false
    if (-not (WaitFor '^ask open' 4 $script:n)) { Press $true; Press $false; $null = WaitFor '^ask open' 4 $script:n }
    Start-Sleep -Milliseconds 400; [System.Windows.Forms.SendKeys]::SendWait($text); Start-Sleep -Milliseconds 200; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
    $said = WaitFor $answer $seconds $script:n; Start-Sleep -Milliseconds 500; return $said
  }
  function Pad { Get-Process notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1 }
  function Light { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -ErrorAction SilentlyContinue).AppsUseLightTheme }
  $said = Ask 'square root of 144'; Check 'counts by himself' ($said -eq 'say 12') $said
  $said = Ask 'sine of 30 degrees'; Check 'knows angles' ($said -eq 'say 0.5') $said
  $pad = (Pad).MainWindowHandle; Check 'there is a window to try on' $pad
  $said = Ask 'minimize all windows'; Check 'minimises all windows' ([U]::IsIconic($pad)) $said; Shot 'd-1-minimised'
  $said = Ask 'restore windows'; Check 'brings them back' (-not [U]::IsIconic($pad)) $said
  $said = Ask 'minimize notepad'; Check 'minimises one program' ([U]::IsIconic($pad)) $said
  $said = Ask 'switch to notepad'; Check 'switches to a program' (-not [U]::IsIconic($pad) -and [U]::GetForegroundWindow() -eq $pad) $said
  $said = Ask 'dark theme'; Check 'dark theme' ((Light) -eq 0) $said; Start-Sleep 1; Shot 'd-2-dark'
  $said = Ask 'light theme'; Check 'light theme' ((Light) -eq 1) $said
  $shots = Join-Path ([Environment]::GetFolderPath('MyPictures')) 'Screenshots'
  $said = Ask 'take a screenshot'; Start-Sleep 1; Check 'takes a screenshot' (Get-ChildItem $shots -Filter *.png -ErrorAction SilentlyContinue) $said
  $said = Ask 'write down buy milk'; Check 'writes a note' (Select-String -Path (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Ghostling notes.txt') -Pattern 'Buy milk' -ErrorAction SilentlyContinue) $said
  $said = Ask 'system status'; Check 'tells about the computer' ($said -match '\d+ ?%|GB') $said
  Set-Clipboard 'nothing'; $said = Ask 'make a password'; Check 'puts a password on the clipboard' ((Get-Clipboard -Raw).Trim().Length -ge 12) $said
  $said = Ask 'play music' '^say ' 25; Write-Host "NOTE music without a player: $said"
  $said = Ask '3 second timer'; Check 'the timer rings' (WaitFor '^say .*are up' 8 $n) $said
  $said = Ask 'close notepad'; Start-Sleep 1; Check 'closes a program' (-not (Pad)) $said; Shot 'd-3-end'
}

# called by name, with a voice this Windows makes itself; the speech model comes from the internet as for everybody
$dir = (New-Item -ItemType Directory -Force (Join-Path $env:TEMP 'voice')).FullName
powershell -NoProfile -Command "Add-Type -AssemblyName System.Speech; `$v = New-Object System.Speech.Synthesis.SpeechSynthesizer; `$f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, 'Sixteen', 'Mono'); foreach (`$t in @{call='Hey Casper'; time='what time is it'; talk='the weather is nice today'}.GetEnumerator()) { `$v.SetOutputToWaveFile('$dir\' + `$t.Key + '.wav', `$f); `$v.Speak(`$t.Value) }; `$v.Dispose()"
Get-Process ghostling -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 1
$env:GHOSTLING_MIC = Join-Path $dir 'mic.raw'
[IO.File]::WriteAllText($conf, '{"lang":"en","name":"Casper","wake":true,"lastVersion":"0.9.1","updates":false}')
$n = (Lines).Count; Start-Process $exe
$heard = WaitFor '^voice ready' 120 $n; Check 'loads the speech model and listens' $heard $heard; Start-Sleep 2
$a = (Ours | Measure-Object CPU -Sum).Sum; Start-Sleep 5; $now = Ours | Measure-Object CPU -Sum
Write-Host ("LOAD with voice {0:n1}% of one core, {1:n0} MB private" -f (($now.Sum - $a) / 5 * 100), ((Ours | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB))
function Hear { $script:n = (Lines).Count; python app/tests/raw.py $env:GHOSTLING_MIC 1 @args 3 }
Hear "$dir/talk.wav"; Check 'other talk does not call him' (-not (WaitFor '^voice wake' 6 $n))
Hear "$dir/call.wav" 1.2 "$dir/time.wav"; Check 'comes when called' (WaitFor '^voice wake' 8 $n); Start-Sleep -Milliseconds 800; Shot '7-listen'
Check 'does what was said' (WaitFor '^say It is' 10 $n); Start-Sleep -Milliseconds 400; Shot '8-voice'
Hear "$dir/call.wav" 7; Check 'and once more, with nothing to say' (WaitFor '^voice silence' 14 $n)
Get-Process ghostling -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 1; $env:GHOSTLING_MIC = $null; $n = (Lines).Count; Start-Process $exe
Write-Host "NOTE the real microphone here: $(WaitFor '^voice (ready|nomic|error)' 15 $n)"

# the very first start: flies in, says hello, asks for a name
foreach ($lang in 'en', 'ru') {
  Get-Process ghostling -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 1
  (New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 1
  [IO.File]::WriteAllText($conf, "{`"lang`":`"$lang`",`"updates`":false}")
  $n = (Lines).Count; Start-Process $exe
  $card = WaitFor '^meeting card hi' 30 $n; Check "flies in and says hello ($lang)" $card $card; Start-Sleep 1; Shot "m-1-hi-$lang"
  if (-not ($card -match '(-?\d+),(-?\d+)$')) { continue }
  Go ([int]$Matches[1]) ([int]$Matches[2]); Press $true; Press $false
  $card = WaitFor '^meeting card name' 5 $n; Check 'asks for a name' $card $card; Start-Sleep -Milliseconds 600
  if (-not ($card -match '(-?\d+),(-?\d+)$')) { continue }
  Go ([int]$Matches[1]) ([int]$Matches[2]); Press $true; Press $false; Start-Sleep -Milliseconds 900
  [System.Windows.Forms.SendKeys]::SendWait('Casper'); Start-Sleep -Milliseconds 400; Shot "m-2-name-$lang"
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Check 'goes on to the look' (WaitFor '^meeting card look' 5 $n); Start-Sleep -Milliseconds 600; Shot "m-3-look-$lang"
  Check 'has the new name' ((Get-Content $conf -Raw) -match '"name": *"Casper"')
}

# pictures of the real windows, for the project page
foreach ($lang in 'en', 'ru') {
  Get-Process ghostling -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 1
  (New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 1
  [IO.File]::WriteAllText($conf, "{`"lang`":`"$lang`",`"lastVersion`":`"0.9.1`",`"updates`":false}")
  $n = (Lines).Count; Start-Process $exe
  $at = WaitFor '^ready' 30 $n
  if (-not $at) { Check "starts in $lang" $false; continue }
  $null = $at -match ' at (-?\d+),(-?\d+)'; $x = [int]$Matches[1]; $y = [int]$Matches[2]
  Go $x $y; [U]::mouse_event(8, 0, 0, 0, [UIntPtr]::Zero); [U]::mouse_event(16, 0, 0, 0, [UIntPtr]::Zero); Check 'a right click opens the menu' (WaitFor '^menu open' 5 $n); Start-Sleep 1; Shot "p-menu-$lang"
  [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Check 'Esc closes the menu' (WaitFor '^menu closed' 5 $n); Start-Sleep -Milliseconds 500
  Press $true; Press $false; Check 'a click works after the menu' (WaitFor '^ask open' 5 $n); Start-Sleep 1; Shot "p-ask-$lang"
  [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
  foreach ($page in 'look', 'behaviour', 'flames', 'assistant', 'updates') { Start-Process $exe "--settings=$page"; Start-Sleep 3; Shot "p-$page-$lang" }
}
Write-Host '--- log'; Lines | Where-Object { $_ -notmatch '^frame' } | Write-Host
exit $failed
