param([Parameter(Mandatory=$true)][string]$PipeName)
# Opt-in approvals of Claude sessions started outside EmberDeck ("Freigaben externer Claude-Sitzungen am Panel
# beantworten", off by default; registered only on PermissionRequest).
# Safe fallback: whenever EmberDeck is closed, does not take the request within a moment, gives no decision in time or
# anything fails, this script writes nothing, so Claude Code shows its own permission dialog. It never decides by itself
# and never passes on an "always allow" (updatedPermissions). The answer to a multiple-choice question (AskUserQuestion)
# comes back as "allow" with the original input plus "answers" (updatedInput), as the Claude Code hooks reference
# documents; "Im Terminal beantworten" gives no decision.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$pipe = $null
$writer = $null
$reader = $null
try {
    $inputText = [Console]::In.ReadToEnd()
    # Same limit as ClaudeAdapter.ExternalRequestLimit: a larger request could not be shown completely.
    if ($inputText.Length -gt 262144) { return }
    $hookEvent = $inputText | ConvertFrom-Json
    if ([string]$hookEvent.hook_event_name -ne 'PermissionRequest') { return }
    $selected = [ordered]@{}
    foreach ($field in @('session_id','agent_id','cwd','hook_event_name','tool_name','tool_input')) {
        if ($hookEvent.PSObject.Properties.Name -contains $field) { $selected[$field] = $hookEvent.$field }
    }
    # Asynchronous, so a read that is still waiting ends with the pipe instead of holding the script (and Claude).
    $pipe = [IO.Pipes.NamedPipeClientStream]::new('.', $PipeName, [IO.Pipes.PipeDirection]::InOut, [IO.Pipes.PipeOptions]::Asynchronous)
    $pipe.Connect(1000)
    # The request goes only to EmberDeck of this Windows account (or an elevated one), never to a pipe another account
    # created under the same, predictable name.
    $owner = $pipe.GetAccessControl().GetOwner([Security.Principal.SecurityIdentifier])
    if ($owner.Value -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value -and $owner.Value -ne 'S-1-5-32-544') { return }
    $writer = [IO.StreamWriter]::new($pipe, [Text.UTF8Encoding]::new($false), 8192, $true)
    $writer.AutoFlush = $true
    $reader = [IO.StreamReader]::new($pipe, [Text.UTF8Encoding]::new($false))
    # EmberDeck reads the request and confirms at once that it shows it; otherwise Claude asks without waiting.
    $send = $writer.WriteLineAsync(($selected | ConvertTo-Json -Compress -Depth 30))
    if (!$send.Wait(1500)) { return }
    $read = $reader.ReadLineAsync()
    if (!$read.Wait(1500) -or !$read.Result) { return }
    if ((ConvertFrom-Json $read.Result).accepted -ne $true) { return }
    $read = $reader.ReadLineAsync()
    if (!$read.Wait(115000) -or !$read.Result) { return }
    $answer = ConvertFrom-Json $read.Result
    $output = $answer.hookSpecificOutput
    if (!$output -or $output.hookEventName -ne 'PermissionRequest' -or !$output.decision) { return }
    if (@('allow', 'deny') -notcontains [string]$output.decision.behavior) { return }
    if ($output.decision.PSObject.Properties.Name -contains 'updatedPermissions') { return }
    # A changed input only ever carries the answer to a multiple-choice question (AskUserQuestion); it never changes
    # the command or file of any other tool.
    if ($output.decision.PSObject.Properties.Name -contains 'updatedInput') {
        if ([string]$hookEvent.tool_name -ne 'AskUserQuestion' -or [string]$output.decision.behavior -ne 'allow' -or !$output.decision.updatedInput.answers) { return }
    }
    [Console]::Out.WriteLine($read.Result)
} catch {
    # No output: Claude decides in its own dialog.
} finally {
    foreach ($item in @($writer, $reader, $pipe)) { if ($item) { try { $item.Dispose() } catch { } } }
}
exit 0
