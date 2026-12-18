// Poisson-Geiger: satelliitin mittaama protonivuo aitoina satunnaisina klikkeinä.
// λ = J × G (klikkiä/s), rajattu ylärajaan. Odotusaika seuraavaan klikkiin on
// eksponentiaalinen: -ln(1 - U) / λ, U tasajakautunut väliltä [0, 1).
// Klikki on Web Audio API:lla syntetisoitu ~2 ms kohinapurske (ei äänitiedostoja).

export function clickRate(flux, aperture, cap) {
  if (typeof flux !== 'number' || !(flux > 0) || !(aperture > 0)) return { lambda: 0, raw: 0, capped: false };
  const raw = flux * aperture;
  return { lambda: Math.min(raw, cap), raw, capped: raw > cap };
}

export const nextWaitSeconds = (lambda, u = Math.random()) => -Math.log(1 - u) / lambda;

class Geiger {
  ctx = null;
  buffer = null;
  timer = null;
  lambda = 0;
  muted = false;
  listeners = new Set();

  get running() {
    return this.ctx !== null;
  }

  // Kutsuttava käyttäjän napautuksesta (selaimen autoplay-sääntö)
  async start() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) throw new Error('Selain ei tue Web Audio -ääntä');
    this.ctx = new Ctx();
    await this.ctx.resume();
    const n = Math.max(1, Math.round(this.ctx.sampleRate * 0.002));
    this.buffer = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = this.buffer.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-4 * i / n);
    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0.8;
    this.gain.connect(this.ctx.destination);
    this.schedule();
    this.emit();
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
    this.ctx?.close();
    this.ctx = null;
    this.emit();
  }

  setMuted(m) {
    this.muted = m;
    this.emit();
  }

  // Uusi data: λ päivitetään ja ajastus aloitetaan alusta
  setRate(lambda) {
    if (lambda === this.lambda) return;
    this.lambda = lambda;
    clearTimeout(this.timer);
    this.timer = null;
    if (this.ctx) this.schedule();
  }

  schedule() {
    if (!this.ctx || !(this.lambda > 0)) return;
    this.timer = setTimeout(() => {
      this.click();
      this.schedule();
    }, nextWaitSeconds(this.lambda) * 1000);
  }

  click() {
    if (!this.ctx) return;
    if (!this.muted) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffer;
      src.connect(this.gain);
      src.start();
    }
    for (const fn of this.listeners) fn('click');
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn('state');
  }
}

export const geiger = new Geiger();
