# Bundled Whisper voice engine

Parachute runs speech recognition locally with [whisper.cpp](https://github.com/ggml-org/whisper.cpp). No audio leaves this computer and the app needs no network connection for voice commands.

## Files

- `whisper-server.exe`, `whisper.dll`, `ggml*.dll` — Windows x64 CPU build from whisper.cpp `b5454` (version 1.9.5), asset `whisper-bin-x64.zip`.
  - Archive URL: https://github.com/ggml-org/whisper.cpp/releases/download/b5454/whisper-bin-x64.zip
  - Archive SHA-256: `6ba69e3482d7826214f90a6a9c84ca07782aec1e1d0c6a7c30c994fd5d816ccb`
- `ggml-tiny.en-q5_1.bin` — quantized English Whisper tiny model.
  - Model URL: https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en-q5_1.bin
  - Model SHA-256: `c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b`

The app starts `whisper-server.exe` on `127.0.0.1` with a random free port when Parachute opens. The popup captures microphone audio in memory, detects one spoken command, sends its 16 kHz WAV to the local server, and closes the server when Parachute quits. Audio is never written to disk or sent over the network.

## License

whisper.cpp is MIT licensed; see `LICENSE.whisper.cpp.txt`. OpenAI Whisper model weights are MIT licensed.
