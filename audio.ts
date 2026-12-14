export type SoundName = "swing" | "heavy" | "hit" | "clash" | "parry" | "death" | "capture" | "horn" | "arrow" | "heal" | "slam" | "click";

export class BattleAudio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private muted = false;
  private beat = 0;

  ensure() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : .42;
      this.master.connect(this.ctx.destination);
      const length = this.ctx.sampleRate * 1.5;
      this.noise = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(value: boolean) {
    this.muted = value;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(value ? 0 : .42, this.ctx.currentTime, .03);
  }

  private tone(freq: number, duration: number, volume: number, type: OscillatorType = "sine", slide = 1) {
    if (!this.ctx || !this.master || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, now); osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), now + duration);
    gain.gain.setValueAtTime(volume, now); gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    osc.connect(gain); gain.connect(this.master); osc.start(now); osc.stop(now + duration + .02);
  }

  private burst(duration: number, volume: number, lowpass: number, highpass = 30) {
    if (!this.ctx || !this.master || !this.noise || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), hp = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
    src.buffer = this.noise; filter.type = "lowpass"; filter.frequency.value = lowpass; hp.type = "highpass"; hp.frequency.value = highpass;
    gain.gain.setValueAtTime(volume, now); gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    src.connect(filter); filter.connect(hp); hp.connect(gain); gain.connect(this.master); src.start(now); src.stop(now + duration + .02);
  }

  play(name: SoundName, intensity = 1) {
    this.ensure();
    switch (name) {
      case "swing": this.burst(.16, .1 * intensity, 2500, 500); this.tone(180, .12, .025, "sine", 2); break;
      case "heavy": this.burst(.28, .18 * intensity, 1500, 180); this.tone(110, .24, .05, "sawtooth", .45); break;
      case "hit": this.burst(.13, .22 * intensity, 900); this.tone(85, .13, .09, "triangle", .5); break;
      case "clash": this.burst(.18, .16, 6500, 1400); this.tone(1280, .27, .055, "square", .42); this.tone(1830, .16, .025, "sine", .7); break;
      case "parry": this.play("clash"); this.tone(2350, .36, .06, "sine", .65); break;
      case "death": this.tone(105, .48, .09, "sawtooth", .32); this.burst(.28, .1, 500); break;
      case "capture": this.tone(392, .45, .055, "triangle", 1); setTimeout(() => this.tone(523, .6, .06, "triangle", 1), 120); break;
      case "horn": this.tone(146, 1.25, .1, "sawtooth", 1.5); this.tone(220, 1.1, .045, "triangle", 1.25); break;
      case "arrow": this.burst(.12, .08, 5000, 1700); this.tone(420, .09, .025, "sine", .45); break;
      case "heal": this.tone(440, .5, .04, "sine", 1.5); this.tone(660, .65, .025, "sine", 1.3); break;
      case "slam": this.burst(.65, .38, 480); this.tone(52, .6, .18, "sine", .35); break;
      case "click": this.tone(550, .06, .025, "triangle", .8); break;
    }
  }

  tick(dt: number, intensity: number) {
    if (!this.ctx || this.muted || intensity <= 0) return;
    this.beat -= dt;
    if (this.beat <= 0) {
      this.beat = intensity > .6 ? .48 : .82;
      this.tone(intensity > .6 ? 62 : 52, .16, .025 + intensity * .025, "sine", .45);
      if (intensity > .45) this.burst(.07, .016, 1100, 500);
    }
  }

  dispose() { if (this.ctx) void this.ctx.close(); this.ctx = undefined; }
}
