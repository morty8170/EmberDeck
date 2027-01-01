param(
    [Parameter(Mandatory=$true)][string]$PipeName,
    [ValidateSet('Hook','StatusLine')][string]$Mode = 'Hook'
)
# This observer never returns a permission decision and never changes Claude's behavior.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
$pipe = $null
$writer = $null
try {
    $inputText = [Console]::In.ReadToEnd()
    if ($inputText.Length -gt 1000000) { return }
    $payload = $inputText | ConvertFrom-Json
    $selected = @{}
    $fields = if ($Mode -eq 'StatusLine') {
        @('session_id','session_name','cwd','workspace','model','context_window','rate_limits')
    } else {
        @('session_id','agent_id','cwd','hook_event_name','source','tool_name','prompt','model','session_title','last_assistant_message','notification_type','title','message','error','error_details')
    }
    foreach ($field in $fields) {
        if ($payload.PSObject.Properties.Name -contains $field) { $selected[$field] = $payload.$field }
    }
    # What still runs in the background, by type and status alone: descriptions and command lines stay with Claude.
    if ($Mode -eq 'Hook' -and $payload.PSObject.Properties.Name -contains 'background_tasks') {
        $selected['background_tasks'] = @($payload.background_tasks | Where-Object { $_ } | ForEach-Object { @{ type = [string]$_.type; status = [string]$_.status } })
    }
    $pipe = [IO.Pipes.NamedPipeClientStream]::new('.', $PipeName, [IO.Pipes.PipeDirection]::Out)
    $pipe.Connect(100)
    # Prompts and messages go only to EmberDeck of this Windows account (or an elevated one), never to a pipe another
    # account created under the same, predictable name.
    $owner = $pipe.GetAccessControl().GetOwner([Security.Principal.SecurityIdentifier])
    if ($owner.Value -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value -and $owner.Value -ne 'S-1-5-32-544') { return }
    $writer = [IO.StreamWriter]::new($pipe, [Text.UTF8Encoding]::new($false), 8192, $true)
    $writer.WriteLine((@{kind=$Mode; payload=$selected} | ConvertTo-Json -Compress -Depth 30))
    $writer.Flush()
} catch {
    # EmberDeck may be closed. No failure, output, or fallback approval reaches Claude.
} finally {
    if ($writer) { $writer.Dispose() }
    if ($pipe) { $pipe.Dispose() }
}
