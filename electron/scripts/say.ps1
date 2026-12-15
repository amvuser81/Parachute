param([string]$TextBase64 = '')

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

try {
  if ([string]::IsNullOrWhiteSpace($TextBase64)) { throw 'No text to speak.' }
  $text = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($TextBase64))
  if ([string]::IsNullOrWhiteSpace($text)) { throw 'No text to speak.' }
  Add-Type -AssemblyName System.Speech
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  try {
    $synth.Volume = 100
    $synth.Rate = 0
    $synth.Speak($text)
  } finally {
    $synth.Dispose()
  }
  [Console]::Out.WriteLine('SAY_OK')
  exit 0
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
