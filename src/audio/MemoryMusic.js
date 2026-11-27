import { LOCAL_MEMORY_AUDIO_URL, MEMORY_MUSIC } from '../config.js';
import { loadYouTubeApi } from './Music.js';

const PLAYING = 1, ENDED = 0, BUFFERING = 3;

/**
 * Koyuki's memory has its own music: Akaza's love theme (YouTube shd0ikN6JSk)
 * from 0:16, on a second hidden IFrame player (same off-screen host as the
 * castle's). Or a local file: set LOCAL_MEMORY_AUDIO_URL in config.js (mobile
 * Safari is stricter about cross-origin players).
 *
 *  • init() is called from the first user gesture (the gate click), so the
 *    browser's autoplay policy lets it start later without another click.
 *  • enter(): seek to 0:16, play, ramp the volume 0 → 75 over 1.5 s.
 *  • exit():  ramp to 0 over 0.8 s, then pause.
 */
export class MemoryMusic {
  constructor() {
    this.level = 0; // 0..1 of MEMORY_MUSIC.volume
    this.target = 0;
    this.fade = null;
    this.ready = false;
    this.player = null;
    this.audio = null;
    this.state = -1;
    this.muted = false;
  }

  init() {
    if (this.inited) return;
    this.inited = true;
    if (LOCAL_MEMORY_AUDIO_URL) {
      const a = new Audio(LOCAL_MEMORY_AUDIO_URL);
      a.loop = true;
      a.preload = 'auto';
      a.volume = 0;
      // prime it inside the gesture so a later play() is allowed (iOS)
      a.play().then(() => a.pause()).catch(() => {});
      this.audio = a;
      this.ready = true;
      return;
    }
    const host = document.getElementById('yt-audio-host');
    const mount = document.createElement('div');
    host.appendChild(mount);
    const id = MEMORY_MUSIC.videoId;
    loadYouTubeApi()
      .then((YT) => {
        this.player = new YT.Player(mount, {
          width: '200',
          height: '200',
          videoId: id,
          playerVars: { autoplay: 0, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, loop: 1, playlist: id, modestbranding: 1, playsinline: 1, rel: 0, start: MEMORY_MUSIC.startSeconds, origin: window.location.origin },
          events: {
            onReady: () => {
              this.ready = true;
              this.player.setVolume(0);
              if (this.target > 0) this.start();
            },
            onStateChange: (e) => {
              this.state = e.data;
              if (e.data === ENDED && this.target > 0) {
                this.player.seekTo(MEMORY_MUSIC.startSeconds, true);
                this.player.playVideo();
              }
            },
            onError: (e) => console.warn(`[memory music] YouTube error ${e.data}`),
          },
        });
      })
      .catch((err) => console.warn('[memory music]', err.message));
  }

  start() {
    if (!this.ready) return;
    if (this.audio) {
      this.audio.currentTime = MEMORY_MUSIC.startSeconds;
      this.audio.play().catch(() => {});
    } else {
      this.player.seekTo(MEMORY_MUSIC.startSeconds, true);
      this.player.playVideo();
    }
  }

  /** Entering Koyuki's memory. */
  enter() {
    this.target = 1;
    this.fade = { from: 0, to: 1, t: 0, d: MEMORY_MUSIC.fadeIn };
    this.level = 0;
    this.apply();
    this.start();
  }

  /** Leaving through the well. */
  exit() {
    this.target = 0;
    this.fade = { from: this.level, to: 0, t: 0, d: MEMORY_MUSIC.fadeOut };
  }

  apply() {
    const v = this.muted ? 0 : this.level;
    if (this.audio) this.audio.volume = (v * MEMORY_MUSIC.volume) / 100;
    else if (this.ready) this.player.setVolume(Math.round(v * MEMORY_MUSIC.volume));
  }

  update(dt) {
    const f = this.fade;
    if (f) {
      f.t += dt;
      const k = Math.min(1, f.t / f.d);
      this.level = f.from + (f.to - f.from) * k;
      if (k >= 1) {
        this.fade = null;
        if (this.level <= 0 && this.ready) {
          if (this.audio) this.audio.pause();
          else this.player.pauseVideo();
        }
      }
    }
    this.apply();
  }

  get playing() {
    if (this.target <= 0 || this.muted) return false;
    if (this.audio) return !this.audio.paused;
    return this.state === PLAYING || this.state === BUFFERING;
  }
}
