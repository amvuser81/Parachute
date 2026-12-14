function Emit($obj) {
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 5))
  [Console]::Out.Flush()
}

try {
  Add-Type -AssemblyName System.Speech
  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  $engine.SetInputToDefaultAudioDevice()
  $dict = New-Object System.Speech.Recognition.DictationGrammar
  $engine.LoadGrammar($dict)
  Emit @{ type = 'ready' }
  while ($true) {
    $r = $engine.Recognize()
    if ($null -ne $r) {
      if ($r.Text -and $r.Text.Trim().Length -gt 0) {
        Emit @{ type = 'result'; text = $r.Text.Trim(); confidence = [Math]::Round($r.Confidence, 2) }
      }
    }
  }
} catch {
  Emit @{ type = 'error'; message = $_.Exception.Message }
  Start-Sleep -Milliseconds 400
}
