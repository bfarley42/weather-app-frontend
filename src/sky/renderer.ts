// Draws one sky scene on a canvas: sun or moon, stars, clouds, papercut hills,
// fog, rain, snow and lightning. The sky gradient itself is CSS (SkyBackground).
// Two looks: "soft" (blurred gradients) and "papercut" (flat layered shapes).
import { areaScale, css, daylight, gloom, lerp, moonPlacement, nextQuality, PARTICLE_POOL, rainCount, skyColors, snowCount, snowDrift, snowFall, sunPlacement, type MoonState, type RGB, type SkyScene, type SkyStyle } from './scene';

type Puff = { dx: number; dy: number; r: number };
type Cloud = { x: number; y: number; size: number; depth: number; puffs: Puff[] };
type Drop = { x: number; y: number; len: number; speed: number; phase: number };

const CLOUDS = 10;
const STARS = 90;
const ADAPT_EVERY = 30;    // frames between adaptive-quality decisions
const SPRITE_H = 1.75;     // sprite height and puff baseline, in cloud sizes
const SPRITE_BASE = 1.05;

function random(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mixRGB = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export class SkyRenderer {
  private ctx: CanvasRenderingContext2D;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private t = 0;
  private flash = 0;
  private bolt: { points: [number, number][]; life: number } | null = null;
  private clouds: Cloud[];
  private drops: Drop[];
  private flakes: Drop[];
  private stars: Drop[];
  // One cached sprite per cloud, redrawn only when its color or size changes.
  private sprites = new Map<number, { key: string; canvas: HTMLCanvasElement }>();
  private rnd = random(7);
  readonly frameMs: number[] = [];
  // Adaptive particle density (1 = full); lowered when frames run long on slow devices.
  quality = 1;
  private intervals: number[] = [];
  private draws: number[] = [];

  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const r = random(42);
    this.clouds = Array.from({ length: CLOUDS }, (_, i) => {
      const count = 5 + Math.floor(r() * 3);
      const puffs = Array.from({ length: count }, (_, k) => {
        const u = k / (count - 1);
        return { dx: (u - 0.5) * 1.5, dy: -Math.sin(u * Math.PI) * (0.25 + r() * 0.2), r: 0.28 + Math.sin(u * Math.PI) * 0.22 + r() * 0.08 };
      });
      // Spread across the width; the first clouds (shown at low cover) sit higher.
      return { x: (i * 0.37 + r() * 0.2) % 1, y: 0.08 + r() * 0.34 + (i % 3) * 0.04, size: 0.16 + r() * 0.16, depth: 0.45 + r() * 0.55, puffs };
    }).sort((a, b) => a.depth - b.depth);
    const field = (n: number) => Array.from({ length: n }, () => ({ x: r(), y: r(), len: r(), speed: 0.6 + r() * 0.7, phase: r() * Math.PI * 2 }));
    this.drops = field(PARTICLE_POOL);
    this.flakes = field(PARTICLE_POOL);
    this.stars = field(STARS);
  }

  resize(width: number, height: number, dpr: number) {
    this.w = Math.max(1, width); this.h = Math.max(1, height); this.dpr = dpr;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.sprites.clear();
    this.moonCache = null;
  }

  // Frame pacing from the loop: the time since the previous drawn frame and its target.
  adapt(intervalMs: number, targetMs: number) {
    this.intervals.push(intervalMs);
    this.draws.push(this.frameMs[this.frameMs.length - 1] ?? 0);
    if (this.intervals.length < ADAPT_EVERY) return;
    this.quality = nextQuality(this.quality, this.intervals, this.draws, targetMs);
    this.intervals = []; this.draws = [];
  }

  // dt in seconds; animate=false draws a still frame (reduced motion / motion off).
  draw(scene: SkyScene, style: SkyStyle, dt: number, animate: boolean) {
    const start = performance.now();
    const { ctx, w, h } = this;
    if (animate) this.t += dt;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const day = daylight(scene.minutes, scene.sunrise, scene.sunset, scene.polar);
    const sky = skyColors(scene, style);
    const g = gloom(scene);
    const soft = style === 'soft';

    this.stars_(scene, day.light, soft);
    this.moon(scene, day.light, soft);
    this.sun(scene, soft);
    const cloudLit = this.cloudColor(scene, day.light, day.twilight, g);
    this.deck(scene, cloudLit, soft);
    this.cloudsLayer(scene, cloudLit, soft, dt, animate);
    this.sunBehind(scene, soft);
    if (!soft) this.hills(sky.bottom, day.light, g);
    else this.haze(sky.bottom);
    this.fogLayer(scene, sky.bottom, day.light, soft, dt, animate);
    this.rainLayer(scene, soft, dt, animate, day.light);
    this.snowLayer(scene, soft, dt, animate);
    this.lightning(scene, soft, dt, animate);

    this.frameMs.push(performance.now() - start);
    if (this.frameMs.length > 240) this.frameMs.shift();
  }

  private stars_(scene: SkyScene, light: number, soft: boolean) {
    const a = (1 - light) ** 2 * clamp01(1 - scene.cloudCover / 70) * (1 - scene.fog);
    if (a < 0.02) return;
    const { ctx, w, h } = this;
    for (const s of this.stars) {
      const tw = 0.55 + 0.45 * Math.sin(this.t * (1 + s.speed) + s.phase);
      const size = 0.5 + s.len * 1.2;
      ctx.fillStyle = `rgba(255,250,235,${a * tw})`;
      const x = s.x * w, y = s.y * h * 0.62;
      if (!soft && s.len > 0.8) {          // papercut: a few four-point sparkles
        ctx.beginPath();
        ctx.moveTo(x, y - size * 3); ctx.lineTo(x + size * 0.8, y); ctx.lineTo(x, y + size * 3); ctx.lineTo(x - size * 0.8, y); ctx.closePath();
        ctx.moveTo(x - size * 3, y); ctx.lineTo(x, y + size * 0.8); ctx.lineTo(x + size * 3, y); ctx.lineTo(x, y - size * 0.8); ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(x, y, size, size);
      }
    }
  }

  // Sun: wide faint glow, slow ray shimmer, warm halo and a bright core; warmer and
  // larger near the horizon. Drawn before the clouds, so passing clouds cover it.
  private sun(scene: SkyScene, soft: boolean) {
    const p = sunPlacement(scene);
    if (!p) return;
    const { ctx, w, h } = this;
    const m = Math.min(w, h);
    const x = w * p.x, y = h * p.y;
    const { low, thin, disc } = p;
    const glowA = p.glow;
    if (glowA < 0.01 && disc < 0.01) return;
    const core = mixRGB([255, 247, 222], [255, 216, 160], low);
    const halo = mixRGB([255, 228, 166], [255, 156, 84], low);
    const glow = mixRGB([255, 238, 200], [255, 128, 70], low);
    const R = m * 0.034 * (1 + 0.35 * low);
    const t = this.t;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (soft) {
      // Wide faint glow.
      const wide = ctx.createRadialGradient(x, y, 0, x, y, m * (0.55 + 0.15 * low));
      wide.addColorStop(0, css(glow, 0.3 * glowA));
      wide.addColorStop(0.35, css(glow, 0.1 * glowA));
      wide.addColorStop(1, css(glow, 0));
      ctx.fillStyle = wide; ctx.fillRect(0, 0, w, h);
      // Ray shimmer: thin tapered rays turning very slowly, each breathing on its own.
      const rays = 16;
      ctx.translate(x, y); ctx.rotate(t * 0.015);
      for (let k = 0; k < rays; k++) {
        const a = (k / rays) * Math.PI * 2 + (k % 2) * 0.09;
        const breathe = 0.5 + 0.5 * Math.sin(t * 0.55 + k * 2.1);
        const len = R * (5 + (k % 3) * 1.6) * (0.85 + 0.25 * breathe);
        const alpha = 0.07 * disc * (1 - thin * 0.6) * (0.4 + 0.6 * breathe);
        if (alpha < 0.004) continue;
        const ray = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
        ray.addColorStop(0, css(halo, alpha)); ray.addColorStop(1, css(halo, 0));
        ctx.fillStyle = ray;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.05) * R * 0.8, Math.sin(a - 0.05) * R * 0.8);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.lineTo(Math.cos(a + 0.05) * R * 0.8, Math.sin(a + 0.05) * R * 0.8);
        ctx.closePath(); ctx.fill();
      }
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      // Warm halo, wider and softer under thin cloud.
      const haloR = R * (3.2 + 2.5 * thin);
      const ring = ctx.createRadialGradient(x, y, R * 0.6, x, y, haloR);
      ring.addColorStop(0, css(halo, 0.5 * Math.max(disc, glowA * 0.6)));
      ring.addColorStop(0.4, css(halo, 0.16 * Math.max(disc, glowA * 0.6)));
      ring.addColorStop(1, css(halo, 0));
      ctx.fillStyle = ring; ctx.fillRect(x - haloR, y - haloR, haloR * 2, haloR * 2);
      // Bright core with a soft edge (softer under thin cloud).
      const edge = R * (1.15 + 0.9 * thin);
      const body = ctx.createRadialGradient(x, y, 0, x, y, edge);
      body.addColorStop(0, css([255, 253, 240], disc));
      body.addColorStop(R / edge * 0.85, css(core, disc));
      body.addColorStop(1, css(core, 0));
      ctx.fillStyle = body; ctx.fillRect(x - edge, y - edge, edge * 2, edge * 2);
    } else {
      // Papercut: flat halo rings, folded-paper rays and a layered disc.
      ctx.globalCompositeOperation = 'source-over';
      [[3.4, 0.1], [2.4, 0.16]].forEach(([r, a]) => {
        ctx.fillStyle = css(halo, a * Math.max(glowA, disc * 0.8));
        ctx.beginPath(); ctx.arc(x, y, R * r, 0, Math.PI * 2); ctx.fill();
      });
      const rays = 12;
      ctx.fillStyle = css(halo, 0.42 * disc);
      ctx.beginPath();
      for (let k = 0; k < rays; k++) {
        const a = (k / rays) * Math.PI * 2 + t * 0.03;
        const len = R * ((k % 2 ? 1.75 : 2.05) + 0.08 * Math.sin(t * 0.7 + k));
        ctx.moveTo(x + Math.cos(a - 0.14) * R * 1.2, y + Math.sin(a - 0.14) * R * 1.2);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        ctx.lineTo(x + Math.cos(a + 0.14) * R * 1.2, y + Math.sin(a + 0.14) * R * 1.2);
        ctx.closePath();
      }
      ctx.fill();
      ctx.fillStyle = css(mixRGB(halo, core, 0.5), disc);
      ctx.beginPath(); ctx.arc(x, y, R * 1.25, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = css(core, disc);
      ctx.beginPath(); ctx.arc(x - R * 0.12, y - R * 0.12, R * 0.95, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // The sun seen through the clouds: a faint, soft disk over the cloud layer, dimmer
  // and more diffuse as cover rises (sunBehindClouds in scene.ts).
  private sunBehind(scene: SkyScene, soft: boolean) {
    const p = sunPlacement(scene);
    if (!p || p.behind < 0.01) return;
    const { ctx, w, h } = this;
    const m = Math.min(w, h);
    const x = w * p.x, y = h * p.y;
    const R = m * 0.034 * (1 + 0.35 * p.low);
    const tint = mixRGB([255, 252, 238], [255, 226, 190], p.low);
    ctx.save();
    if (soft) {
      ctx.globalCompositeOperation = 'screen';
      const edge = R * (1.3 + 2.2 * p.spread);              // a sharper disk under thin cloud
      const disk = ctx.createRadialGradient(x, y, 0, x, y, edge);
      disk.addColorStop(0, css(tint, p.behind));
      disk.addColorStop(Math.max(0.05, (R / edge) * (1 - 0.6 * p.spread)), css(tint, p.behind * 0.85));
      disk.addColorStop(1, css(tint, 0));
      ctx.fillStyle = disk; ctx.fillRect(x - edge, y - edge, edge * 2, edge * 2);
      const haloR = edge * 3;
      const halo = ctx.createRadialGradient(x, y, edge * 0.5, x, y, haloR);
      halo.addColorStop(0, css(tint, p.behind * 0.45));
      halo.addColorStop(1, css(tint, 0));
      ctx.fillStyle = halo; ctx.fillRect(x - haloR, y - haloR, haloR * 2, haloR * 2);
    } else {
      ctx.fillStyle = css(tint, p.behind * 0.35);
      ctx.beginPath(); ctx.arc(x, y, R * (1.9 + p.spread), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = css(tint, p.behind * 0.8);
      ctx.beginPath(); ctx.arc(x, y, R * 1.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // Moon: real phase (lit fraction, waxing/waning) with a soft terminator and faint
  // earthshine, placed by its elevation and azimuth; only drawn while it is up.
  private moon(scene: SkyScene, light: number, soft: boolean) {
    const moon = scene.moon;
    if (!moon) return;
    const { ctx, w, h } = this;
    const m = Math.min(w, h);
    const rise = clamp01(moon.elevation / 3);                 // fade in over the first few degrees
    const clear = clamp01(1 - scene.cloudCover / 90) * (1 - scene.fog * 0.8) * (1 - Math.min(1, scene.rain + scene.snow));
    const daytime = 0.4 + 0.6 * (1 - light);                  // a pale moon in daylight
    const a = rise * clear * daytime;
    if (a < 0.02) return;
    const place = moonPlacement(moon);
    const x = w * place.x, y = h * place.y;
    const r = m * 0.032;
    if (soft && light < 0.6) {
      const g = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 6);
      g.addColorStop(0, `rgba(214,224,255,${0.22 * a * moon.fraction * (1 - light)})`);
      g.addColorStop(1, 'rgba(214,224,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
    }
    const img = this.moonSprite(moon, r, soft);
    ctx.globalAlpha = a;
    ctx.drawImage(img, x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2);
    ctx.globalAlpha = 1;
  }

  private moonCache: { key: string; canvas: HTMLCanvasElement } | null = null;

  private moonSprite(moon: MoonState, r: number, soft: boolean) {
    const key = `${Math.round(moon.angle)}:${moon.waxing}:${Math.round(r * this.dpr)}:${soft}`;
    if (this.moonCache?.key === key) return this.moonCache.canvas;
    const canvas = this.moonCache?.canvas ?? document.createElement('canvas');
    const R = Math.max(4, Math.round(r * this.dpr));
    const size = R * 2 + 2;
    canvas.width = size; canvas.height = size;
    const c = canvas.getContext('2d')!;
    const img = c.createImageData(size, size);
    const i = moon.angle * Math.PI / 180;
    const side = moon.waxing ? 1 : -1;                     // waxing: lit on the right (northern sky)
    const L = [Math.sin(i) * side, 0, Math.cos(i)];
    // A few soft darker patches: invented "seas", not a map of the real Moon.
    const seas = [[-0.3, -0.25, 0.32], [0.22, -0.32, 0.22], [0.1, 0.18, 0.3], [-0.38, 0.3, 0.18]];
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const nx = (px + 0.5 - size / 2) / R, ny = (py + 0.5 - size / 2) / R;
        const d2 = nx * nx + ny * ny;
        if (d2 > 1.08) continue;
        const edge = clamp01((1 - Math.sqrt(d2)) * R + 0.5);           // antialiased limb
        const nz = Math.sqrt(Math.max(0, 1 - d2));
        const dot = nx * L[0] + nz * L[2];
        let lit: number, rgb: RGB, dark: RGB, earth: number;
        if (soft) {
          lit = clamp01((dot + 0.06) / 0.16); lit = lit * lit * (3 - 2 * lit);   // soft terminator
          let sea = 0;
          for (const [sx, sy, sr] of seas) sea += Math.exp(-((nx - sx) ** 2 + (ny - sy) ** 2) / (sr * sr)) * 0.11;
          const shade = (0.84 + 0.16 * nz) * (1 - sea);                // limb darkening
          rgb = [246 * shade, 242 * shade, 226 * shade];
          dark = [92, 104, 132]; earth = 0.2;
        } else {
          lit = clamp01((dot + 0.015) / 0.03);                          // crisp paper edge
          const crater = seas.some(([sx, sy, sr]) => (nx - sx) ** 2 + (ny - sy) ** 2 < (sr * 0.55) ** 2);
          rgb = crater ? [232, 220, 186] : [252, 242, 208];
          dark = [74, 82, 120]; earth = 0.34;
        }
        const o = (py * size + px) * 4;
        img.data[o] = lerp(dark[0], rgb[0], lit);
        img.data[o + 1] = lerp(dark[1], rgb[1], lit);
        img.data[o + 2] = lerp(dark[2], rgb[2], lit);
        img.data[o + 3] = 255 * edge * lerp(earth, 1, lit);              // faint earthshine on the dark side
      }
    }
    c.putImageData(img, 0, 0);
    this.moonCache = { key, canvas };
    return canvas;
  }

  private cloudColor(scene: SkyScene, light: number, twilight: number, g: number): RGB {
    let lit = mixRGB([62, 72, 98], [250, 251, 253], light);
    lit = mixRGB(lit, [255, 196, 170], twilight * 0.45 * (1 - g));
    lit = mixRGB(lit, [148, 155, 168].map(v => v * (0.35 + 0.65 * light)) as RGB, g * 0.65);
    return lit.map(v => v * (1 - scene.thunder * 0.3)) as RGB;
  }

  // Overcast deck: a band across the top that thickens toward full cover.
  private deck(scene: SkyScene, lit: RGB, soft: boolean) {
    const a = clamp01((scene.cloudCover - 60) / 40);
    if (a <= 0) return;
    const { ctx, w, h } = this;
    const shade = lit.map(v => v * 0.82) as RGB;
    if (soft) {
      const grad = ctx.createLinearGradient(0, 0, 0, h * 0.75);
      grad.addColorStop(0, css(shade, 0.9 * a));
      grad.addColorStop(0.55, css(lit, 0.45 * a));
      grad.addColorStop(1, css(lit, 0));
      ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h * 0.75);
    } else {
      [[0.34, shade, 0.95], [0.26, lit, 1]].forEach(([depth, color, alpha], layer) => {
        ctx.fillStyle = css(color as RGB, (alpha as number) * a);
        ctx.beginPath(); ctx.moveTo(0, 0);
        const base = h * (depth as number), shift = this.t * (4 + scene.windMph) * (layer + 1) * 0.6;
        for (let x = 0; x <= w + 20; x += 20) ctx.lineTo(x, base + Math.sin((x + shift) / 46) * 10 + Math.sin((x - shift) / 19) * 4);
        ctx.lineTo(w, 0); ctx.closePath(); ctx.fill();
      });
    }
  }

  private sprite(cloud: Cloud, index: number, lit: RGB, size: number) {
    const key = `${lit.map(v => Math.round(v / 6)).join(',')}:${Math.round(size)}`;
    const cached = this.sprites.get(index);
    if (cached?.key === key) return cached.canvas;
    const canvas = cached?.canvas ?? document.createElement('canvas');
    const s = size * this.dpr;
    canvas.width = Math.ceil(s * 2.2); canvas.height = Math.ceil(s * SPRITE_H);
    const c = canvas.getContext('2d')!;
    const shade = lit.map(v => v * 0.8) as RGB;
    // Shaded underside first, then the lit body slightly above it.
    for (const [color, drop] of [[shade, 0.07], [lit, 0]] as const) {
      for (const p of cloud.puffs) {
        const x = canvas.width / 2 + p.dx * s * 0.7, y = s * SPRITE_BASE + (p.dy + drop) * s, r = p.r * s;
        const grad = c.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, css(color, 0.95));
        grad.addColorStop(0.6, css(color, 0.55));
        grad.addColorStop(1, css(color, 0));
        c.fillStyle = grad; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
      }
    }
    this.sprites.set(index, { key, canvas });
    return canvas;
  }

  private cloudsLayer(scene: SkyScene, lit: RGB, soft: boolean, dt: number, animate: boolean) {
    const { ctx, w, h } = this;
    const unit = Math.max(w, 360);
    // Nothing below ~6% cover; fewer and smaller clouds at low cover.
    const visible = clamp01((scene.cloudCover - 6) / 94) * CLOUDS;
    const scale = 0.6 + 0.4 * Math.round(clamp01(scene.cloudCover / 100) * 20) / 20;   // quantized: sprites re-render rarely
    const shade = lit.map(v => v * 0.78) as RGB;
    this.clouds.forEach((cloud, i) => {
      // Front clouds appear first as cover rises; each fades in over 10% of cover.
      const a = clamp01(visible - (CLOUDS - 1 - i));
      if (animate) cloud.x += dt * (6 + scene.windMph * 1.6) * cloud.depth / unit;
      if (cloud.x > 1.25) cloud.x -= 1.5;
      if (a <= 0) return;
      const size = cloud.size * unit * (0.7 + cloud.depth * 0.5) * scale;
      const x = cloud.x * (w + size * 2) - size, y = cloud.y * h;
      if (soft) {
        const img = this.sprite(cloud, i, lit, size);
        ctx.globalAlpha = a * (0.75 + cloud.depth * 0.25);
        ctx.drawImage(img, x - img.width / this.dpr / 2, y - size * SPRITE_BASE, img.width / this.dpr, img.height / this.dpr);
        ctx.globalAlpha = 1;
      } else {
        for (const [color, off] of [[shade, 5], [lit, 0]] as const) {
          ctx.fillStyle = css(color, a);
          ctx.beginPath();
          for (const p of cloud.puffs) {
            const px = x + p.dx * size * 0.7 + off, py = y + p.dy * size + off, r = p.r * size * 0.82;
            ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, Math.PI * 2);
          }
          ctx.rect(x - size * 0.62 + off, y - size * 0.05 + off, size * 1.24, size * 0.3);
          ctx.fill();
        }
      }
    });
  }

  // Papercut foreground: three flat hill layers, warm by day, indigo at night.
  private hills(bottom: RGB, light: number, g: number) {
    const { ctx, w, h } = this;
    let base = mixRGB([44, 38, 78], [104, 140, 112], light);
    base = mixRGB(base, bottom, 0.3);
    base = mixRGB(base, [110, 112, 120].map(v => v * (0.4 + 0.6 * light)) as RGB, g * 0.5);
    [[0.8, 0.035, 0.0, 1.0], [0.86, 0.03, 1.7, 0.82], [0.92, 0.025, 3.1, 0.66]].forEach(([y0, amp, seed, k]) => {
      ctx.fillStyle = css(base.map(v => v * k) as RGB);
      ctx.beginPath(); ctx.moveTo(0, h);
      for (let x = 0; x <= w + 24; x += 24) ctx.lineTo(x, h * y0 + Math.sin(x / (w * 0.21) + seed) * h * amp + Math.sin(x / (w * 0.07) + seed * 2) * h * amp * 0.25);
      ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
    });
  }

  private haze(bottom: RGB) {
    const { ctx, w, h } = this;
    const grad = ctx.createLinearGradient(0, h * 0.7, 0, h);
    grad.addColorStop(0, css(bottom, 0));
    grad.addColorStop(1, css(mixRGB(bottom, [255, 255, 255], 0.25), 0.3));
    ctx.fillStyle = grad; ctx.fillRect(0, h * 0.7, w, h * 0.3);
  }

  private fogLayer(scene: SkyScene, bottom: RGB, light: number, soft: boolean, dt: number, animate: boolean) {
    if (scene.fog < 0.02) return;
    const { ctx, w, h } = this;
    const color = mixRGB(mixRGB(bottom, [235, 238, 242], 0.6), [70, 76, 92], 1 - light);
    for (let i = 0; i < 4; i++) {
      const y = h * (0.42 + i * 0.14), band = h * (0.12 + (i % 2) * 0.06);
      const shift = (this.t * (5 + scene.windMph * 0.8) * (1 + i * 0.3)) % w;
      const a = scene.fog * (0.32 + i * 0.08);
      if (soft) {
        const grad = ctx.createLinearGradient(0, y - band, 0, y + band);
        grad.addColorStop(0, css(color, 0)); grad.addColorStop(0.5, css(color, a)); grad.addColorStop(1, css(color, 0));
        ctx.fillStyle = grad; ctx.fillRect(0, y - band, w, band * 2);
      } else {
        ctx.fillStyle = css(color, a * 0.9);
        ctx.beginPath(); ctx.moveTo(0, y + band * 0.5);
        for (let x = 0; x <= w + 30; x += 30) ctx.lineTo(x, y - band * 0.35 + Math.sin((x + shift + i * 70) / 60) * band * 0.22);
        for (let x = w + 30; x >= 0; x -= 30) ctx.lineTo(x, y + band * 0.35 + Math.sin((x - shift + i * 40) / 75) * band * 0.18);
        ctx.closePath(); ctx.fill();
      }
    }
    void dt; void animate;
  }

  // Rain: pale streaks at night (unchanged); by day more, longer, darker blue-gray
  // streaks so they read against a bright overcast.
  private rainLayer(scene: SkyScene, soft: boolean, dt: number, animate: boolean, light: number) {
    const { ctx, w, h } = this;
    const n = rainCount(scene.rain, light, areaScale(w, h), this.quality);
    if (!n) return;
    const fall = 780 * (h / 800 + 0.3), drift = scene.windMph * 11;
    const angle = Math.atan2(drift, fall);
    const night: RGB = soft ? [214, 226, 242] : [196, 222, 255];
    const dayInk: RGB = soft ? [72, 96, 128] : [84, 116, 166];
    const color = mixRGB(night, dayInk, light);
    const alpha = soft ? lerp(0.3 + scene.rain * 0.3, 0.42 + scene.rain * 0.35, light) : lerp(0.75, 0.85, light);
    ctx.strokeStyle = css(color, alpha);
    ctx.lineWidth = soft ? 1 + 0.4 * light : 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const d = this.drops[i];
      if (animate) { d.y += fall * d.speed * dt / h; d.x += drift * d.speed * dt / w; }
      if (d.y > 1.05) { d.y -= 1.1; d.x = this.rnd(); }
      if (d.x > 1.05) d.x -= 1.1; else if (d.x < -0.05) d.x += 1.1;
      const len = ((soft ? 12 : 8) + d.len * (soft ? 12 : 6)) * (1 + 0.25 * light);
      const x = d.x * w, y = d.y * h;
      ctx.moveTo(x, y); ctx.lineTo(x - Math.sin(angle) * len, y - Math.cos(angle) * len);
    }
    ctx.stroke();
  }

  // Snow: density from intensity (snowCount); the wind sets the drift angle and speed,
  // with gusts from about 20 mph; nearer (larger) flakes move faster.
  private snowLayer(scene: SkyScene, soft: boolean, dt: number, animate: boolean) {
    const { ctx, w, h } = this;
    const n = snowCount(scene.snow, areaScale(w, h), this.quality);
    if (!n) return;
    const drift = snowDrift(scene.windMph, this.t), fall = snowFall(scene.windMph);
    const sway = 16 * (1 - Math.min(1, scene.windMph / 30) * 0.5);
    const size = 0.9 + 0.35 * scene.snow;                 // bigger flakes in heavier snow
    ctx.fillStyle = soft ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const f = this.flakes[i];
      const near = 0.55 + f.len * 0.75;                     // size and speed together: parallax
      if (animate) {
        f.y += (fall + 36 * f.speed) * near * dt / h;
        f.x += (drift * f.speed * near + Math.sin(this.t * 1.3 + f.phase) * sway) * dt / w;
      }
      if (f.y > 1.03) { f.y -= 1.06; f.x = this.rnd(); }
      if (f.x > 1.03) f.x -= 1.06; else if (f.x < -0.03) f.x += 1.06;
      const r = ((soft ? 1 : 1.6) + f.len * (soft ? 2.2 : 2.6)) * size;
      ctx.moveTo(f.x * w + r, f.y * h); ctx.arc(f.x * w, f.y * h, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  private lightning(scene: SkyScene, soft: boolean, dt: number, animate: boolean) {
    if (!animate || scene.thunder < 0.05) { this.flash = 0; this.bolt = null; return; }
    const { ctx, w, h } = this;
    if (this.flash <= 0 && this.rnd() < dt * (0.08 + 0.22 * scene.thunder)) {
      this.flash = 1;
      let x = w * (0.15 + this.rnd() * 0.7), y = h * 0.08;
      const points: [number, number][] = [[x, y]];
      while (y < h * (0.55 + this.rnd() * 0.15)) { y += h * (0.04 + this.rnd() * 0.05); x += (this.rnd() - 0.5) * w * 0.08; points.push([x, y]); }
      this.bolt = { points, life: 0.22 };
    }
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(235,240,255,${this.flash * 0.32})`;
      ctx.fillRect(0, 0, w, h);
      this.flash -= dt * 3.2;
    }
    if (this.bolt) {
      ctx.strokeStyle = soft ? 'rgba(245,248,255,0.95)' : 'rgba(255,246,190,1)';
      ctx.lineWidth = soft ? 2 : 3.5;
      ctx.lineJoin = 'miter';
      if (soft) { ctx.shadowColor = 'rgba(200,215,255,0.9)'; ctx.shadowBlur = 14; }
      ctx.beginPath();
      this.bolt.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.shadowBlur = 0;
      this.bolt.life -= dt;
      if (this.bolt.life <= 0) this.bolt = null;
    }
  }
}
