param([int]$ParentPid = 0)

[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

function Emit($obj) {
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 5))
  [Console]::Out.Flush()
}

function ParentAlive() {
  if ($ParentPid -le 0) { return $true }
  return [bool](Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)
}

try {
  Add-Type -AssemblyName System.Speech
  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  $engine.SetInputToDefaultAudioDevice()
  $dict = New-Object System.Speech.Recognition.DictationGrammar
  $engine.LoadGrammar($dict)
  # A short initial-silence timeout lets the loop wake up and check that the app is still running.
  $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(4)
  $engine.BabbleTimeout = [TimeSpan]::FromSeconds(3)
  $engine.EndSilenceTimeout = [TimeSpan]::FromMilliseconds(450)
  $engine.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds(650)
  Emit @{ type = 'ready' }
  while ($true) {
    if (-not (ParentAlive)) { break }
    $r = $null
    try {
      $r = $engine.Recognize()
    } catch {
      Emit @{ type = 'error'; message = $_.Exception.Message }
      break
    }
    if ($null -ne $r -and $r.Text -and $r.Text.Trim().Length -gt 0) {
      Emit @{ type = 'result'; text = $r.Text.Trim(); confidence = [Math]::Round($r.Confidence, 2) }
    }
    Start-Sleep -Milliseconds 10
  }
} catch {
  Emit @{ type = 'error'; message = $_.Exception.Message }
  Start-Sleep -Milliseconds 300
}
