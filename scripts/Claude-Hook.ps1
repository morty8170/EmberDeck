param([Parameter(Mandatory=$true)][string]$PipeName, [switch]$FailClosed, [switch]$Interactive)
# -FailClosed (EmberDeck's headless sessions): there PreToolUse is the only approval channel, so without an answer from
# EmberDeck the tool is denied instead of falling back to Claude's own rules.
# -Interactive (sessions in the Claude terminal): without an answer from EmberDeck there is no decision at all, so
# Claude shows its own permission dialog in the terminal.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$eventJson = [Console]::In.ReadToEnd()
$eventName = ''
try {
    $hookEvent = $eventJson | ConvertFrom-Json
    $eventName = [string]$hookEvent.hook_event_name
    $pipe = [IO.Pipes.NamedPipeClientStream]::new('.', $PipeName, [IO.Pipes.PipeDirection]::InOut)
    $pipe.Connect(3000)
    # Only EmberDeck of this Windows account (or an elevated one) may receive the event and answer approvals.
    $owner = $pipe.GetAccessControl().GetOwner([Security.Principal.SecurityIdentifier])
    if ($owner.Value -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value -and $owner.Value -ne 'S-1-5-32-544') { throw 'Pipe not owned by this user' }
    $writer = [IO.StreamWriter]::new($pipe, [Text.UTF8Encoding]::new($false), 8192, $true)
    $writer.AutoFlush = $true
    $reader = [IO.StreamReader]::new($pipe, [Text.UTF8Encoding]::new($false))
    $writer.WriteLine(($hookEvent | ConvertTo-Json -Compress -Depth 30))
    $read = $reader.ReadLineAsync()
    if (!$read.Wait(550000)) { throw 'EmberDeck response timeout' }
    if (!$read.Result) { throw 'EmberDeck connection closed' }
    [Console]::Out.WriteLine($read.Result)
} catch {
    # The event could not even be read: take its name from the raw text.
    if (!$eventName -and $eventJson -match '"hook_event_name"\s*:\s*"(\w+)"') { $eventName = $Matches[1] }
    if ($Interactive) {
        [Console]::Out.WriteLine('{}')
    } elseif ($eventName -eq 'PermissionRequest') {
        [Console]::Out.WriteLine('{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"deny","message":"EmberDeck is unavailable; no approval granted."}}}')
    } elseif ($FailClosed -and $eventName -eq 'PreToolUse') {
        [Console]::Out.WriteLine('{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"EmberDeck is unavailable; no approval granted."}}')
    } else { [Console]::Out.WriteLine('{}') }
} finally {
    # Writer first: it flushes into the pipe, which the reader closes. A failing clean-up must not turn the answer
    # already written above into a hook error (exit code 1 makes Claude ignore it).
    foreach ($item in @($writer, $reader, $pipe)) { if ($item) { try { $item.Dispose() } catch { } } }
}
exit 0
