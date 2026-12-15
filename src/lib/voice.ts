/* Local voice capture for Whisper: microphone choice, speech detection and WAV encoding. */

export const WHISPER_SAMPLE_RATE = 16000;
export const FRAME_MS = 20;
export const FRAME_SAMPLES = (WHISPER_SAMPLE_RATE * FRAME_MS) / 1000;
const PREROLL_MS = 300;
const SILENCE_MS = 650;
const MAX_UTTERANCE_MS = 12000;
const MIN_VOICED_MS = 100;
const CALIBRATE_MS = 300;

export type VoicePhase = 'starting' | 'listening' | 'hearing' | 'transcribing';

export interface MicDeviceLike {
  deviceId: string;
  label: string;
}

const VIRTUAL_MIC = /(steam\s+streaming|stereo\s+mix|virtual|vb-audio|cable\s+(?:input|output)|wave\s+link|obs\s+|nvidia\s+broadcast|voicemeeter|droidcam|screen\s+capture)/i;
const PSEUDO_MIC = /^(?:default|communications)\s+-\s+/i;
const HALLUCINATIONS = new Set([
  'thank you',
  'thanks',
  'thank you for watching',
  'thanks for watching',
  'you',
  'bye',
  'bye bye',
  "you're welcome",
  'please subscribe',
  'subscribe',
]);

export function isVirtualMicLabel(label: string): boolean {
  return VIRTUAL_MIC.test(String(label || ''));
}

export function formatMicLabel(label: string): string {
  return String(label || '')
    .replace(PSEUDO_MIC, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* Pick a real microphone from the device list, skipping Windows pseudo devices and virtual inputs. */
export function choosePhysicalMicrophone(devices: MicDeviceLike[], preferred?: string): MicDeviceLike | null {
  const list = (devices || []).filter((d) => d && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
  const usable = list.filter((d) => d.label && !isVirtualMicLabel(d.label));
  if (preferred) {
    const pref = preferred.toLowerCase();
    const exact = list.find((d) => d.deviceId === preferred || d.label === preferred);
    if (exact && !isVirtualMicLabel(exact.label)) return exact;
    const partial = usable.find((d) => d.label.toLowerCase().includes(pref));
    if (partial) return partial;
  }
  return (
    usable.find((d) => /microphone\s+array/i.test(d.label)) ||
    usable.find((d) => /headset\s+microphone/i.test(d.label)) ||
    usable.find((d) => /realtek|microphone/i.test(d.label)) ||
    usable[0] ||
    null
  );
}

/* Build the picker list: real microphones first, virtual inputs last, no duplicates or Windows pseudo devices. */
export function pickableMicrophones(devices: MicDeviceLike[]): MicDeviceLike[] {
  const seen = new Set<string>();
  const list: MicDeviceLike[] = [];
  for (const d of devices || []) {
    if (!d || !d.deviceId || d.deviceId === 'default' || d.deviceId === 'communications') continue;
    const label = formatMicLabel(d.label);
    if (!label || seen.has(d.deviceId)) continue;
    seen.add(d.deviceId);
    list.push({ deviceId: d.deviceId, label });
  }
  const physical = list.filter((d) => !isVirtualMicLabel(d.label));
  const virtual = list.filter((d) => isVirtualMicLabel(d.label));
  return [...physical, ...virtual];
}

export function micErrorMessage(err: unknown): string {
  const e = (err || {}) as { name?: string; message?: string };
  const name = String(e.name || '');
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Microphone access is blocked. Allow it in Windows Settings, then click Retry.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found. Connect one, then click Retry.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone is busy or not working. Close other apps, then click Retry.';
  }
  if (name === 'OverconstrainedError') {
    return 'The selected microphone is not available. Click Retry.';
  }
  const detail = String(e.message || '').trim();
  return detail ? `Microphone could not start: ${detail}. Click Retry.` : 'Microphone could not start. Click Retry.';
}

/* Downsample with a short box filter so 48 kHz microphone audio becomes clean 16 kHz speech. */
export function resamplePcm(input: Float32Array, inRate: number, outRate = WHISPER_SAMPLE_RATE): Float32Array {
  if (!input.length) return new Float32Array(0);
  if (!inRate || inRate === outRate) return input.slice();
  const ratio = inRate / outRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    out[i] = count ? sum / count : 0;
  }
  return out;
}

export function encodeWav(samples: Float32Array, sampleRate = WHISPER_SAMPLE_RATE): Uint8Array {
  const dataLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);
  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeText(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, dataLength, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
  }
  return new Uint8Array(buffer);
}

export function rmsOf(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return samples.length ? Math.sqrt(sum / samples.length) : 0;
}

export function cleanTranscript(raw: string): string {
  return String(raw == null ? '' : raw)
    .replace(/\r?\n/g, ' ')
    .replace(/\[(?:blank_audio|silence|no_speech|music|inaudible|noise|laughter|applause)\]/gi, ' ')
    .replace(/\((?:silence|music|inaudible|no speech|noise)\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* Small English model sometimes invents short polite phrases from silence or noise. */
export function isLikelyWhisperNoise(text: string, durationMs: number): boolean {
  if (durationMs > 2400) return false;
  const norm = String(text || '')
    .toLowerCase()
    .replace(/[^a-z' ]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return !norm || HALLUCINATIONS.has(norm);
}

export interface VoiceSegment {
  samples: Float32Array;
  durationMs: number;
  voicedMs: number;
}

/* Fixed-frame energy detector. Learns room noise before arming, keeps 300 ms of
   pre-roll, and ends a phrase after 650 ms of silence. */
export class VoiceSegmenter {
  private noiseFloor = 0.008;
  private calibrating = true;
  private calibLeft = 0;
  private calibSum = 0;
  private calibCount = 0;
  private inSpeech = false;
  private preRoll: Float32Array[] = [];
  private frames: Float32Array[] = [];
  private above = 0;
  private quietMs = 0;
  private totalMs = 0;
  private voicedMs = 0;

  get speaking(): boolean {
    return this.inSpeech;
  }

  get levelFloor(): number {
    return Math.max(0.012, Math.min(0.12, this.noiseFloor * 2.2 + 0.004));
  }

  reset(): void {
    this.inSpeech = false;
    this.preRoll = [];
    this.frames = [];
    this.above = 0;
    this.quietMs = 0;
    this.totalMs = 0;
    this.voicedMs = 0;
    // Re-learn the room after every phrase so steady noise raises the threshold.
    this.calibrating = true;
    this.calibLeft = 0;
    this.calibSum = 0;
    this.calibCount = 0;
  }

  push(frame: Float32Array, sampleRate = WHISPER_SAMPLE_RATE): VoiceSegment | null {
    if (!frame.length) return null;
    const rms = rmsOf(frame);
    const frameMs = (frame.length / sampleRate) * 1000;
    const threshold = this.levelFloor;
    if (!this.inSpeech) {
      this.preRoll.push(frame);
      const maxPreRoll = Math.max(1, Math.ceil(PREROLL_MS / frameMs));
      while (this.preRoll.length > maxPreRoll) this.preRoll.shift();
      if (this.calibrating) {
        if (this.calibLeft <= 0) this.calibLeft = Math.max(1, Math.ceil(CALIBRATE_MS / frameMs));
        this.calibSum += rms;
        this.calibCount++;
        this.calibLeft--;
        if (this.calibLeft <= 0) {
          this.noiseFloor = Math.max(0.002, Math.min(0.06, this.calibSum / Math.max(1, this.calibCount)));
          this.calibrating = false;
        }
        return null;
      }
      if (rms < threshold) {
        this.noiseFloor = Math.max(0.002, Math.min(0.06, this.noiseFloor * 0.98 + rms * 0.02));
      }
      if (rms >= threshold) this.above++;
      else this.above = 0;
      if (this.above >= 2) {
        this.inSpeech = true;
        this.frames = this.preRoll.slice();
        this.preRoll = [];
        this.above = 0;
        this.quietMs = 0;
        this.voicedMs = frameMs * 2;
        this.totalMs = this.frames.length * frameMs;
      }
      return null;
    }

    this.frames.push(frame);
    this.totalMs += frameMs;
    if (rms >= threshold * 0.65) {
      this.quietMs = 0;
      if (rms >= threshold) this.voicedMs += frameMs;
    } else {
      this.quietMs += frameMs;
    }
    if (this.quietMs < SILENCE_MS && this.totalMs < MAX_UTTERANCE_MS) return null;

    const frames = this.frames;
    const voicedMs = this.voicedMs;
    const durationMs = this.totalMs;
    const hitMax = this.totalMs >= MAX_UTTERANCE_MS;
    this.reset();
    // Short commands like "quit" can be about 200 ms. A steady sound that fills the
    // whole time limit is noise, not speech; reset() has just re-learned its level.
    if (voicedMs < MIN_VOICED_MS || (hitMax && voicedMs > durationMs * 0.9)) return null;
    let length = 0;
    for (const f of frames) length += f.length;
    const samples = new Float32Array(length);
    let offset = 0;
    for (const f of frames) {
      samples.set(f, offset);
      offset += f.length;
    }
    return { samples, durationMs, voicedMs };
  }
}

export interface VoiceCaptureOptions {
  deviceId?: string;
  deviceLabel?: string;
  onPhase: (phase: VoicePhase) => void;
  onLevel: (level: number) => void;
  onMic: (label: string) => void;
  onDevices?: (devices: MicDeviceLike[]) => void;
  onPreferredResolved?: (deviceId: string, label: string) => void;
  onPreferredMissing?: (deviceId: string) => void;
  onUtterance: (wav: Uint8Array, durationMs: number) => Promise<void> | void;
  onError: (message: string) => void;
}

export class VoiceCapture {
  private opts: VoiceCaptureOptions;
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  private segmenter = new VoiceSegmenter();
  private pending: Float32Array = new Float32Array(0);
  private stopped = true;
  private busy = false;
  private phase: VoicePhase = 'starting';
  private lastLevelAt = 0;

  constructor(opts: VoiceCaptureOptions) {
    this.opts = opts;
  }

  private setPhase(phase: VoicePhase): void {
    if (this.phase === phase) return;
    this.phase = phase;
    if (!this.stopped) this.opts.onPhase(phase);
  }

  async start(): Promise<void> {
    this.stop();
    this.stopped = false;
    this.busy = false;
    this.phase = 'starting';
    this.pending = new Float32Array(0);
    this.segmenter = new VoiceSegmenter();
    this.lastLevelAt = 0;
    this.opts.onPhase('starting');

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.fail('Microphone access is not available. Open the installed Parachute app.');
        return;
      }
      const constraints = (deviceId?: string): MediaStreamConstraints => ({
        audio: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      const wanted = String(this.opts.deviceId || '');
      const wantedLabel = String(this.opts.deviceLabel || '');
      let stream: MediaStream | null = null;
      let usedPreferred = false;
      if (wanted) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints(wanted));
          usedPreferred = true;
        } catch (err) {
          const name = String((err as { name?: string } | null)?.name || '');
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') throw err;
          // The saved ID may have changed (or the device is busy). Try the saved name below.
        }
      }
      if (!stream) stream = await navigator.mediaDevices.getUserMedia(constraints());
      if (this.stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      // Permission is granted now, so device names are visible for the picker.
      let deviceList: MicDeviceLike[] = [];
      try {
        const raw = await navigator.mediaDevices.enumerateDevices();
        deviceList = raw.filter((d) => d.kind === 'audioinput').map((d) => ({ deviceId: d.deviceId, label: d.label }));
        if (!this.stopped) this.opts.onDevices?.(pickableMicrophones(deviceList));
      } catch (_err) {
        /* Keep the picker's last list. */
      }
      if (this.stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      // Chromium can give a microphone a new ID after a restart. Match the saved
      // name so the user's choice still works, then save the new ID.
      let resolved: MicDeviceLike | null = null;
      if (!usedPreferred && wantedLabel) {
        const needle = formatMicLabel(wantedLabel).toLowerCase();
        const match = pickableMicrophones(deviceList).find((d) => d.label.toLowerCase() === needle);
        if (match) {
          try {
            const alt = await navigator.mediaDevices.getUserMedia(constraints(match.deviceId));
            if (this.stopped) {
              alt.getTracks().forEach((t) => t.stop());
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            stream.getTracks().forEach((t) => t.stop());
            stream = alt;
            usedPreferred = true;
            resolved = match;
          } catch (_err) {
            /* The named microphone is busy or gone; keep the automatic stream. */
          }
        }
      }
      if (usedPreferred && resolved) {
        this.opts.onPreferredResolved?.(resolved.deviceId, resolved.label);
      } else if (!usedPreferred && (wanted || wantedLabel)) {
        this.opts.onPreferredMissing?.(wanted);
      }

      // If Windows defaulted to a virtual input (Steam, Stereo Mix, etc.), switch to a real microphone.
      try {
        const firstLabel = stream.getAudioTracks()[0]?.label || '';
        if (!usedPreferred && isVirtualMicLabel(firstLabel)) {
          const pick = choosePhysicalMicrophone(deviceList);
          const currentId = stream.getAudioTracks()[0]?.getSettings().deviceId || '';
          if (pick && pick.deviceId && pick.deviceId !== currentId) {
            const alt = await navigator.mediaDevices.getUserMedia(constraints(pick.deviceId));
            if (this.stopped) {
              alt.getTracks().forEach((t) => t.stop());
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            stream.getTracks().forEach((t) => t.stop());
            stream = alt;
          }
        }
      } catch (_err) {
        /* Keep the default stream if switching fails. */
      }
      if (this.stopped) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      this.stream = stream;
      const track = stream.getAudioTracks()[0];
      if (!track) {
        this.fail('No microphone was found. Connect one, then click Retry.');
        return;
      }
      track.onended = () => {
        if (!this.stopped) this.fail('The microphone stopped. Click Retry.');
      };
      const label = formatMicLabel(track.label) || 'Default microphone';

      const ctx = new AudioContext();
      this.ctx = ctx;
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch (_err) {
          /* Audio may still resume when frames arrive. */
        }
      }
      if (this.stopped) {
        this.cleanup();
        return;
      }
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const sink = ctx.createGain();
      sink.gain.value = 0;
      processor.onaudioprocess = (ev) => this.onAudio(ev);
      source.connect(processor);
      processor.connect(sink);
      sink.connect(ctx.destination);
      this.source = source;
      this.processor = processor;
      this.sink = sink;

      if (this.stopped) {
        this.cleanup();
        return;
      }
      this.opts.onMic(label);
      this.setPhase('listening');
    } catch (err) {
      if (!this.stopped) this.fail(micErrorMessage(err));
    }
  }

  stop(): void {
    this.stopped = true;
    this.busy = false;
    this.pending = new Float32Array(0);
    this.segmenter = new VoiceSegmenter();
    this.cleanup();
  }

  private cleanup(): void {
    if (this.processor) {
      this.processor.onaudioprocess = null;
      try {
        this.processor.disconnect();
      } catch (_err) {
        /* ignore */
      }
      this.processor = null;
    }
    if (this.source) {
      try {
        this.source.disconnect();
      } catch (_err) {
        /* ignore */
      }
      this.source = null;
    }
    if (this.sink) {
      try {
        this.sink.disconnect();
      } catch (_err) {
        /* ignore */
      }
      this.sink = null;
    }
    if (this.stream) {
      const stream = this.stream;
      this.stream = null;
      for (const track of stream.getTracks()) {
        track.onended = null;
        try {
          track.stop();
        } catch (_err) {
          /* ignore */
        }
      }
    }
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      try {
        void ctx.close();
      } catch (_err) {
        /* ignore */
      }
    }
  }

  private fail(message: string): void {
    this.stop();
    this.opts.onError(message);
  }

  private onAudio(ev: AudioProcessingEvent): void {
    if (this.stopped || this.busy || !this.ctx) return;
    const input = ev.inputBuffer.getChannelData(0);
    const pcm = resamplePcm(input, this.ctx.sampleRate, WHISPER_SAMPLE_RATE);
    if (this.pending.length) {
      const merged = new Float32Array(this.pending.length + pcm.length);
      merged.set(this.pending);
      merged.set(pcm, this.pending.length);
      this.pending = merged;
    } else {
      this.pending = pcm;
    }

    let offset = 0;
    while (this.pending.length - offset >= FRAME_SAMPLES) {
      const frame = this.pending.slice(offset, offset + FRAME_SAMPLES);
      offset += FRAME_SAMPLES;
      const level = rmsOf(frame);
      const now = performance.now();
      if (now - this.lastLevelAt >= 90) {
        this.lastLevelAt = now;
        this.opts.onLevel(Math.max(0, Math.min(1, level / 0.12)));
      }
      const wasSpeaking = this.segmenter.speaking;
      const done = this.segmenter.push(frame, WHISPER_SAMPLE_RATE);
      if (!wasSpeaking && this.segmenter.speaking) this.setPhase('hearing');
      if (done) {
        this.pending = new Float32Array(0);
        this.busy = true;
        this.setPhase('transcribing');
        const wav = encodeWav(done.samples, WHISPER_SAMPLE_RATE);
        void this.runUtterance(wav, done.durationMs);
        return;
      }
      if (wasSpeaking && !this.segmenter.speaking) this.setPhase('listening');
    }
    if (offset > 0) this.pending = this.pending.slice(offset);
  }

  private async runUtterance(wav: Uint8Array, durationMs: number): Promise<void> {
    try {
      await this.opts.onUtterance(wav, durationMs);
    } catch (_err) {
      /* The caller reports its own errors. */
    } finally {
      if (this.stopped) return;
      this.busy = false;
      this.pending = new Float32Array(0);
      this.segmenter = new VoiceSegmenter();
      this.setPhase('listening');
    }
  }
}
