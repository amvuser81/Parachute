# Bundled Parakeet voice engine

Parachute runs speech recognition locally with [NVIDIA Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) through [parakeet.cpp](https://github.com/mudler/parakeet.cpp). No audio leaves this computer and the app needs no network connection for voice commands.

## Files

- `parakeet-server.exe` — Windows x64 CPU build from parakeet.cpp `v0.6.1`, asset `parakeet-v0.6.1-bin-win-cpu-x64.zip`.
  - Archive URL: https://github.com/mudler/parakeet.cpp/releases/download/v0.6.1/parakeet-v0.6.1-bin-win-cpu-x64.zip
  - Archive SHA-256: `d74b4e857f75f91ae215c5e91ec42bf15ec84ed3a369423c134dbd6422243ed8`
- `tdt-0.6b-v3-q8_0.gguf` — community Q8_0 quantized GGUF conversion of NVIDIA `parakeet-tdt-0.6b-v3` (multilingual, 25 European languages). The runtime and model file are community builds, not NVIDIA's reference release.
  - Model URL: https://huggingface.co/mudler/parakeet-cpp-gguf/resolve/main/tdt-0.6b-v3-q8_0.gguf
  - Model SHA-256: `4d69a4a6683f4f2d952bad794c1357ca6eb628027695b4699c5a9ad4cd07d757`
- `LICENSE.parakeet.cpp.txt` — MIT license for parakeet.cpp.

## How it runs

The app starts `parakeet-server.exe` on `127.0.0.1` with a random free port when Parachute opens. The popup captures microphone audio in memory, detects one spoken command, sends its 16 kHz WAV to the local server at `/v1/audio/transcriptions`, and closes the server when Parachute quits. Audio is never written to disk or sent over the network. The server loads the model on the first transcription request.

## License

parakeet.cpp is MIT licensed; see `LICENSE.parakeet.cpp.txt`. The Parakeet TDT 0.6B v3 model weights are by NVIDIA and licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/). The GGUF conversion is published in `mudler/parakeet-cpp-gguf`.
