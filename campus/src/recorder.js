import { classes } from './classes.js';

/** Records a class for hours at a size that can be sent: about 11 MB an hour in Opus. */
const PIECE = 5000; // milliseconds of sound per write
const RATE = 24000;
const TYPES = [['audio/webm;codecs=opus', RATE], ['audio/ogg;codecs=opus', RATE], ['audio/mp4', 48000]];

export const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

export function createRecorder({ changed, notice }) {
  let now = null; // { row, tape, stream, wake, since, last, meter, writes }

  const ran = () => now.row.seconds + (now.since ? (performance.now() - now.since) / 1000 : 0);
  const awake = async () => { try { now.wake = await navigator.wakeLock?.request('screen'); } catch { /* the notice on the page asks to keep the screen on */ } };
  document.addEventListener('visibilitychange', () => { if (now && document.visibilityState === 'visible') awake(); });
  addEventListener('beforeunload', (event) => { if (now) event.preventDefault(); });

  function listen(stream) {
    try {
      const sound = new AudioContext(), ear = sound.createAnalyser(), data = new Uint8Array(256);
      ear.fftSize = 256;
      sound.createMediaStreamSource(stream).connect(ear);
      return { level() { ear.getByteTimeDomainData(data); return Math.min(1, Math.max(...data.map((v) => Math.abs(v - 128))) / 70); }, close: () => sound.close() };
    } catch { return { level: () => 0, close() {} }; }
  }
  function end() {
    now.stream.getTracks().forEach((track) => track.stop());
    now.wake?.release().catch(() => {});
    now.meter.close();
  }

  return {
    get row() { return now?.row ?? null; },
    get paused() { return now?.tape.state === 'paused'; },
    get seconds() { return now ? ran() : 0; },
    level: () => (now && now.tape.state === 'recording' ? now.meter.level() : 0),

    async start({ campus, course, topic }) {
      if (now) return;
      // Far from the lecturer: one channel, with the phone's own gain and noise control.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, autoGainControl: true, noiseSuppression: true, echoCancellation: false }, video: false });
      const [type, rate] = TYPES.find(([t]) => MediaRecorder.isTypeSupported(t)) ?? ['', RATE];
      const tape = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: rate });
      const row = { id: crypto.randomUUID(), campus, course, topic, time: Date.now(), type: (tape.mimeType || type).split(';')[0], seconds: 0, bytes: 0, state: 'recording' };
      try { await classes.save(row); } catch (error) { stream.getTracks().forEach((track) => track.stop()); throw error; }
      navigator.storage?.persist?.().catch(() => {});
      now = { row, tape, stream, wake: null, since: performance.now(), meter: listen(stream), writes: Promise.resolve() };
      const mine = now;
      tape.addEventListener('dataavailable', ({ data }) => {
        if (!data.size) return;
        row.bytes += data.size;
        const snapshot = { ...row, seconds: mine === now ? ran() : row.seconds };
        mine.writes = mine.writes.then(() => classes.add(snapshot, data)).catch(() => {
          if (mine !== now || mine.full) return;
          mine.full = true;
          notice('Storage is full. The recording stopped and is kept up to this point.', 'off');
          this.stop();
        });
      });
      // The phone can take the microphone away, for example for a call.
      stream.getAudioTracks()[0].addEventListener('ended', () => { if (mine === now) { notice('The microphone was taken by another app. The recording is saved up to here.', 'off'); this.stop(); } });
      tape.start(PIECE);
      awake();
      changed();
    },
    pause() {
      if (!now) return;
      if (now.tape.state === 'recording') { now.row.seconds = ran(); now.since = 0; now.tape.pause(); } else { now.since = performance.now(); now.tape.resume(); }
      changed();
    },
    async stop() {
      if (!now) return null;
      const mine = now, { row, tape } = mine;
      row.seconds = ran();
      if (tape.state !== 'inactive') await new Promise((done) => { tape.addEventListener('stop', done, { once: true }); tape.stop(); });
      end();
      now = null;
      await mine.writes;
      row.state = 'kept';
      await classes.save(row).catch(() => {});
      changed();
      return row;
    },
  };
}
