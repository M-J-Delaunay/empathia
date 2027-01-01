// Empathia Fireworks (README v0.16)
// Elements, recipes and visual effects, with no dependency and no page markup,
// so the chat and the streams can reuse this file later.
//
//   const fw = EmpathiaFireworks.create(canvas, { calm: false })
//   fw.element('fire', x, y)   small burst for one element
//   fw.play('firestorm')       full combo effect
//   fw.setCalm(true)           soft version: no flash, no strobe, slow motion
//   fw.stop()                  fade everything out

const EmpathiaFireworks = (() => {
  const ELEMENTS = [
    { id: 'fire',     emoji: '🔥', colors: ['#ff4d1f', '#ff8a1f', '#ffd166'] },
    { id: 'wind',     emoji: '💨', colors: ['#bfe9f2', '#8fd3e6', '#ffffff'] },
    { id: 'electric', emoji: '⚡', colors: ['#ffe94d', '#8fb8ff', '#ffffff'] },
    { id: 'wood',     emoji: '🌿', colors: ['#3fae6a', '#7ac77a', '#a9793f'] },
    { id: 'iron',     emoji: '⚙️', colors: ['#aab7c7', '#e3ebf5', '#ff9d5c'] },
    { id: 'rock',     emoji: '🪨', colors: ['#a08a72', '#d9b46a', '#7d746c'] },
    { id: 'light',    emoji: '✨', colors: ['#fff3c4', '#ffe08a', '#ffffff'] },
    { id: 'dark',     emoji: '🌑', colors: ['#6b3fd6', '#40278f', '#a67cff'] },
    { id: 'life',     emoji: '🌱', colors: ['#8be86a', '#d3f77c', '#ff9ecb'] },
    { id: 'death',    emoji: '💀', colors: ['#d8d3ea', '#9c93bd', '#f4f0ff'] }
  ]
  const ALL = ELEMENTS.map(e => e.id)

  // The rarest recipes come first: they win when one click completes several.
  // convergence has no elements: it depends on subchats, not on a mix.
  const RECIPES = [
    { id: 'grand',         emoji: '🌌', name: 'The Grand Firework',      kind: 'grand',     elements: ALL },
    { id: 'forest',        emoji: '🌲', name: 'The Everlasting Forest',  kind: 'legendary', elements: ['wood', 'life', 'rock'] },
    { id: 'aurora',        emoji: '🌠', name: 'The Static Aurora',       kind: 'legendary', elements: ['electric', 'light', 'wind'] },
    { id: 'alchemy',       emoji: '💛', name: "The Alchemist's Heart",   kind: 'legendary', elements: ['iron', 'fire', 'light'] },
    { id: 'firestorm',     emoji: '🌪️', name: 'Firestorm',               kind: 'combo',     elements: ['fire', 'wind'] },
    { id: 'eclipse',       emoji: '🌓', name: 'Eclipse',                 kind: 'combo',     elements: ['light', 'dark'] },
    { id: 'inferno',       emoji: '💥', name: 'Inferno',                 kind: 'combo',     elements: ['wood', 'fire'] },
    { id: 'transcendence', emoji: '🌗', name: 'Transcendence',           kind: 'combo',     elements: ['life', 'death'] },
    { id: 'bridge',        emoji: '🌉', name: 'The Shadow Bridge',       kind: 'special',   elements: ['dark', 'electric'] },
    { id: 'convergence',   emoji: '🎼', name: 'The Symphonic Convergence', kind: 'special', elements: [] }
  ]

  // Recipes completed by adding `added` to the mix (a Set that already holds it).
  function completedBy(mix, added) {
    if (ALL.every(id => mix.has(id))) return [RECIPES[0]]
    return RECIPES.filter(r =>
      r.elements.includes(added) && r.elements.every(id => mix.has(id)))
  }

  const TAU = Math.PI * 2
  const rnd = (a, b) => a + Math.random() * (b - a)
  const pick = list => list[Math.floor(Math.random() * list.length)]
  const clamp = v => Math.max(0, Math.min(1, v))
  const ease = v => { v = clamp(v); return v * v * (3 - 2 * v) }
  // 0 -> 1 -> 0 over `dur`, with soft edges
  const envelope = (t, dur, fadeIn, fadeOut) => ease(t / fadeIn) * ease((dur - t) / fadeOut)
  const many = (n, make) => Array.from({ length: Math.round(n) }, (_, i) => make(i))
  const colorsOf = id => ELEMENTS.find(e => e.id === id).colors

  function create(canvas, options = {}) {
    const ctx = canvas.getContext('2d')
    const sprites = {}
    let W = 0, H = 0, S = 0, CX = 0, CY = 0
    let calm = !!options.calm
    let particles = [], effects = []
    let frame = 0, last = 0, lastFlash = -9, clock = 0
    let fading = 0 // seconds left before everything is cleared by stop()

    function resize() {
      const box = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = box.width; H = box.height
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const sky = options.skyHeight ? options.skyHeight() : H
      S = Math.min(W, sky); CX = W / 2; CY = sky - S * 0.5 // effects stand on the ground
    }

    // ---------- drawing helpers ----------

    // Soft round light, drawn once per colour and reused.
    function sprite(color) {
      if (sprites[color]) return sprites[color]
      const c = document.createElement('canvas')
      c.width = c.height = 64
      const g = c.getContext('2d')
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
      r.addColorStop(0, color); r.addColorStop(0.25, color + 'aa')
      r.addColorStop(0.6, color + '22'); r.addColorStop(1, color + '00')
      g.fillStyle = r; g.fillRect(0, 0, 64, 64)
      return (sprites[color] = c)
    }
    function glow(x, y, r, color, a) {
      if (a <= 0.004 || r <= 0) return
      ctx.globalAlpha = Math.min(1, a)
      ctx.drawImage(sprite(color), x - r, y - r, r * 2, r * 2)
    }
    function line(points, width, color, a) {
      if (points.length < 2 || a <= 0) return
      ctx.globalAlpha = Math.min(1, a)
      ctx.strokeStyle = color; ctx.lineWidth = width
      ctx.lineCap = ctx.lineJoin = 'round'
      ctx.beginPath()
      points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))
      ctx.stroke()
    }
    function ring(x, y, r, width, color, a) {
      if (r <= 0 || a <= 0) return
      ctx.globalAlpha = Math.min(1, a)
      ctx.strokeStyle = color; ctx.lineWidth = width
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke()
    }
    function shape(x, y, points, angle, scale, color, a) {
      ctx.globalAlpha = Math.min(1, Math.max(0, a))
      ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(scale, scale)
      ctx.fillStyle = color; ctx.beginPath()
      points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))
      ctx.closePath(); ctx.fill(); ctx.restore()
    }
    function leaf(x, y, size, angle, color, a) {
      ctx.globalAlpha = Math.min(1, Math.max(0, a))
      ctx.save(); ctx.translate(x, y); ctx.rotate(angle)
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, 0)
      ctx.quadraticCurveTo(size * 0.5, -size * 0.45, size, 0)
      ctx.quadraticCurveTo(size * 0.5, size * 0.45, 0, 0)
      ctx.fill(); ctx.restore()
    }
    const SHARD = [[-1, -0.5], [0.3, -1], [1, 0.2], [-0.2, 0.9]]

    // A short local light. Never in calm mode, and never more than two a second.
    function flash(x, y, r, color) {
      if (calm || clock - lastFlash < 0.55) return
      lastFlash = clock
      particles.push({ x, y, vx: 0, vy: 0, g: 0, drag: 0, life: 0.7, age: 0, size: r, color, kind: 'light' })
    }

    // ---------- particles ----------

    function burst(x, y, o) {
      const slow = calm ? 0.42 : 1
      many(o.n * (calm ? 0.5 : 1), i => {
        const angle = o.ring ? i / (o.n * (calm ? 0.5 : 1)) * TAU : rnd(0, TAU)
        const speed = o.speed * S * slow * (o.ring ? rnd(0.94, 1.04) : Math.sqrt(rnd(0.03, 1)))
        particles.push({
          x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
          g: (o.g ?? 0.18) * S * (calm ? 0.12 : 1), drag: o.drag ?? 1.5,
          life: rnd(0.65, 1) * (o.life ?? 1.8) * (calm ? 1.9 : 1), age: 0,
          size: (o.size ?? 0.011) * S * rnd(0.7, 1.3) * (calm ? 1.7 : 1),
          color: pick(o.colors), kind: o.kind || 'spark',
          turn: rnd(0, TAU), spin: rnd(-3, 3) * slow, swirl: (o.swirl || 0) * slow
        })
      })
    }

    // A light that climbs to (x1, y1), then calls done().
    function rocket(x0, y0, x1, y1, color, done, dur = 0.7) {
      particles.push({
        kind: 'rocket', x: x0, y: y0, x0, y0, x1, y1, color, done, age: 0,
        life: dur * (calm ? 1.8 : 1), size: 0.02 * S, bend: rnd(-0.06, 0.06) * S
      })
    }

    function stepParticles(dt) {
      const alive = []
      const now = particles
      particles = [] // bursts started by a rocket land here
      for (const p of now) {
        p.age += dt
        const k = p.age / p.life
        if (k >= 1) { if (p.done) p.done(p.x1, p.y1); continue }
        if (p.kind === 'rocket') {
          const e = 1 - (1 - k) * (1 - k)
          p.x = p.x0 + (p.x1 - p.x0) * e + Math.sin(k * Math.PI) * p.bend
          p.y = p.y0 + (p.y1 - p.y0) * e
          if (!calm) particles.push({
            x: p.x, y: p.y, vx: rnd(-8, 8), vy: rnd(10, 40), g: 0, drag: 1,
            life: 0.5, age: 0, size: p.size * 0.4, color: p.color, kind: 'ember', turn: 0, spin: 0
          })
        } else {
          const slow = Math.exp(-p.drag * dt)
          p.vx *= slow; p.vy = p.vy * slow + p.g * dt
          if (p.swirl) {
            const c = Math.cos(p.swirl * dt), s = Math.sin(p.swirl * dt), vx = p.vx
            p.vx = vx * c - p.vy * s; p.vy = vx * s + p.vy * c
          }
          p.x += p.vx * dt; p.y += p.vy * dt
          p.turn += p.spin * dt
        }
        alive.push(p)
      }
      particles = alive.concat(particles)
      if (particles.length > 2600) particles.splice(0, particles.length - 2600)
    }

    function drawParticles(master) {
      for (const p of particles) {
        const k = p.age / p.life
        // Calm lights breathe in and out. Full ones start bright and fade.
        const a = master * (calm ? Math.sin(Math.PI * k) * 0.6 : Math.min(1, k * 14) * (1 - k * k))
        ctx.globalCompositeOperation = 'lighter'
        if (p.kind === 'light') glow(p.x, p.y, p.size, p.color, master * 0.55 * (1 - k) * Math.min(1, k * 6))
        else if (p.kind === 'rocket') {
          glow(p.x, p.y, p.size * 1.6, p.color, master * (calm ? 0.55 : 0.9) * Math.min(1, k * 6))
        } else if (p.kind === 'leaf' || p.kind === 'shard') {
          ctx.globalCompositeOperation = 'source-over'
          if (p.kind === 'leaf') leaf(p.x, p.y, p.size * 2.4, p.turn, p.color, a * 0.95)
          else shape(p.x, p.y, SHARD, p.turn, p.size, p.color, a * 0.9)
        } else {
          if (p.kind === 'spark' && !calm) {
            line([[p.x, p.y], [p.x - p.vx * 0.07, p.y - p.vy * 0.07]], Math.max(1, p.size * 0.22), p.color, a * 0.75)
          }
          glow(p.x, p.y, p.size * (p.kind === 'mist' ? 3.4 : 1.15), p.color, a * (p.kind === 'mist' ? 0.28 : 0.95))
        }
      }
    }

    // ---------- one element ----------

    const ELEMENT_BURST = {
      fire:     { n: 70, speed: 0.42, g: -0.16, life: 1.7, size: 0.014, kind: 'ember' },
      wind:     { n: 60, speed: 0.55, g: 0, life: 1.8, swirl: 3.4 },
      electric: { n: 60, speed: 0.8, g: 0, life: 0.9, drag: 3, size: 0.009 },
      wood:     { n: 34, speed: 0.4, g: 0.14, life: 2.4, kind: 'leaf' },
      iron:     { n: 70, speed: 0.6, g: 0.75, life: 1.6, size: 0.009 },
      rock:     { n: 26, speed: 0.42, g: 0.7, life: 1.6, size: 0.013, kind: 'shard' },
      light:    { n: 64, speed: 0.62, g: 0, life: 1.8, ring: true },
      dark:     { n: 46, speed: 0.34, g: 0, life: 2.4, kind: 'mist' },
      life:     { n: 48, speed: 0.4, g: 0.03, life: 2.2, ring: true, size: 0.016, kind: 'ember' },
      death:    { n: 34, speed: 0.22, g: -0.2, life: 2.6, kind: 'mist' }
    }
    function elementBurst(id, x, y, scale = 1) {
      const o = { ...ELEMENT_BURST[id], colors: colorsOf(id) }
      o.speed *= scale; o.n *= Math.sqrt(scale)
      burst(x, y, o)
      if (id === 'light' || id === 'life') burst(x, y, { ...o, speed: o.speed * 0.5, n: o.n * 0.5 })
      if (id === 'electric') many(calm ? 0 : 4, () => {
        const a = rnd(0, TAU), r = 0.2 * S * scale
        effects.push(boltEffect(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r))
      })
      flash(x, y, 0.3 * S * scale, colorsOf(id)[0])
    }

    function boltPoints(x0, y0, x1, y1, wobble, seed, t) {
      const nx = y0 - y1, ny = x1 - x0
      return many(17, i => {
        const k = i / 16, hold = Math.sin(Math.PI * k)
        const j = (Math.sin(i * 2.7 + seed + t * 3) + Math.sin(i * 5.3 + seed * 2 - t * 4) * 0.6) * wobble * hold
        return [x0 + (x1 - x0) * k + nx * j, y0 + (y1 - y0) * k + ny * j]
      })
    }
    function boltEffect(x0, y0, x1, y1) {
      const seed = rnd(0, 99)
      return { dur: 0.6, small: true, draw(t) {
        const p = boltPoints(x0, y0, x1, y1, 0.09, seed, t), a = 1 - t / 0.6
        line(p, 5, '#8fb8ff', a * 0.3); line(p, 1.6, '#ffffff', a)
      } }
    }

    // ---------- combos ----------
    // Each maker returns { dur, at: [[seconds, fn]], draw(t) }.
    // Calm mode plays the same effect more slowly, dimmer and without bursts of light.

    const MAKERS = {
      firestorm() {
        const dots = many(calm ? 190 : 430, () => ({ h: Math.pow(Math.random(), 0.8), a: rnd(0, TAU), r: rnd(0.7, 1.12), v: rnd(0.8, 1.3), c: Math.random() }))
        const boom = scale => () => {
          burst(CX, CY - 0.1 * S, { n: 170 * scale, speed: 0.95 * scale, colors: colorsOf('fire'), life: 2 })
          burst(CX, CY - 0.1 * S, { n: 60, speed: 0.6, colors: colorsOf('wind'), swirl: 2.5, g: 0 })
          flash(CX, CY - 0.1 * S, 0.7 * S, '#ff8a1f')
        }
        return { dur: 7.5, at: calm ? [] : [[2.2, boom(0.7)], [4.6, boom(1.1)]], draw(t) {
          const e = envelope(t, 7.5, 1.4, 1.8), base = CY + 0.42 * S, tall = 0.86 * S * ease(t / 1.8)
          ctx.globalCompositeOperation = 'lighter'
          glow(CX, base - tall * 0.45, 0.5 * S, '#ff4d1f', e * 0.32)
          for (const d of dots) {
            const y = base - d.h * tall
            const r = (0.03 + 0.27 * Math.pow(d.h, 1.35)) * S * d.r
            const a = d.a + t * (5.2 - d.h * 2.6) * d.v * (calm ? 0.4 : 1)
            const sway = Math.sin(t * 1.4 + d.h * 3) * 0.05 * S * d.h
            const near = 0.5 + 0.5 * Math.sin(a)
            const color = d.c > 0.86 ? '#bfe9f2' : d.h < 0.3 ? '#ffd166' : d.c > 0.42 ? '#ff8a1f' : '#ff4d1f'
            glow(CX + sway + Math.cos(a) * r, y + Math.sin(a) * r * 0.24, (0.012 + 0.018 * near) * S * (calm ? 1.4 : 1), color, e * (0.25 + 0.7 * near) * (calm ? 0.6 : 1))
          }
        } }
      },

      eclipse() {
        const rays = many(calm ? 60 : 120, () => ({ a: rnd(0, TAU), l: rnd(0.25, 1), v: rnd(0.4, 1.2), p: rnd(0, TAU) }))
        const r = 0.17 * S
        return { dur: 9, at: calm ? [] : [[5.3, () => {
          burst(CX + r * 0.72, CY - r * 0.72, { n: 110, speed: 0.8, colors: colorsOf('light'), g: 0.05, life: 2 })
          flash(CX + r * 0.72, CY - r * 0.72, 0.5 * S, '#fff3c4')
        }]], draw(t) {
          const e = envelope(t, 9, 1.2, 1.6)
          const total = ease((t - 1.5) / 2) * ease((7.6 - t) / 2)     // how covered the sun is
          const shift = (1 - ease((t - 0.4) / 3.1)) * -2.3 + ease((t - 5.6) / 3) * 2.3
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = e * 0.72 * total; ctx.fillStyle = '#05030d'; ctx.fillRect(0, 0, W, H)
          ctx.globalCompositeOperation = 'lighter'
          glow(CX, CY, r * 3.1, '#ffb84d', e * 0.55)
          for (const q of rays) {
            const l = r * (1.15 + q.l * 1.5 * total * (0.85 + 0.15 * Math.sin(t * q.v + q.p)))
            const a = q.a + t * 0.05
            line([[CX + Math.cos(a) * r, CY + Math.sin(a) * r], [CX + Math.cos(a) * l, CY + Math.sin(a) * l]], 1.6, q.l > 0.6 ? '#a67cff' : '#ffe08a', e * total * 0.38)
          }
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = e; ctx.fillStyle = calm ? '#f0c878' : '#ffe6a3'
          ctx.beginPath(); ctx.arc(CX, CY, r, 0, TAU); ctx.fill()
          ctx.fillStyle = '#0b0718'
          ctx.save(); ctx.beginPath(); ctx.arc(CX, CY, r * 1.01, 0, TAU); ctx.clip()
          ctx.beginPath(); ctx.arc(CX + shift * r, CY - shift * r * 0.12, r * 0.985, 0, TAU); ctx.fill(); ctx.restore()
          ctx.globalCompositeOperation = 'lighter'
          ring(CX, CY, r * 1.01, 2.5, '#fff3c4', e * total * 0.9)
        } }
      },

      inferno() {
        const twigs = []
        const grow = (x, y, a, l, depth, start) => {
          const x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l
          twigs.push({ x, y, x1, y1, w: depth, start })
          if (depth > 1) many(depth > 5 ? 2 : pick([2, 2, 3]), i =>
            grow(x1, y1, a + (i - 0.5) * 0.62 + rnd(-0.2, 0.2), l * rnd(0.7, 0.83), depth - 1, start + 0.22))
        }
        grow(CX, CY + 0.42 * S, -Math.PI / 2, 0.22 * S, 7, 0)
        const tips = twigs.filter(b => b.w <= 3)
        const flames = many(calm ? 150 : 380, () => ({ b: pick(tips), k: Math.random(), p: Math.random(), v: rnd(0.35, 0.8), s: rnd(-1, 1) }))
        return { dur: 8, at: [[2.9, () => {
          burst(CX, CY - 0.12 * S, { n: 60, speed: 0.75, colors: colorsOf('wood'), kind: 'leaf', life: 2.6, g: 0.1 })
          if (!calm) burst(CX, CY - 0.12 * S, { n: 210, speed: 1.05, colors: colorsOf('fire'), life: 2.1 })
          flash(CX, CY - 0.12 * S, 0.75 * S, '#ff6a1f')
        }]], draw(t) {
          const e = envelope(t, 8, 0.4, 1.8), heat = ease((t - 1.6) / 1.5)
          ctx.globalCompositeOperation = 'source-over'
          for (const b of twigs) {
            const k = ease((t - b.start) / 0.5)
            if (k > 0) line([[b.x, b.y], [b.x + (b.x1 - b.x) * k, b.y + (b.y1 - b.y) * k]], Math.pow(b.w, 1.35) * S * 0.0021, heat > 0.5 ? '#7a2b12' : '#6b4a2a', e)
          }
          ctx.globalCompositeOperation = 'lighter'
          glow(CX, CY - 0.1 * S, 0.62 * S, '#ff4d1f', e * heat * 0.42)
          for (const b of tips) glow(b.x1, b.y1, 0.02 * S, '#7ac77a', e * (1 - heat) * ease((t - b.start) / 0.6) * 0.7)
          for (const f of flames) {
            const k = (f.p + t * f.v) % 1
            const x = f.b.x + (f.b.x1 - f.b.x) * f.k + Math.sin(k * 5 + f.p * 9) * 0.018 * S * f.s
            const y = f.b.y + (f.b.y1 - f.b.y) * f.k - k * 0.2 * S
            glow(x, y, (0.036 - 0.024 * k) * S, k < 0.25 ? '#ffd166' : k < 0.6 ? '#ff8a1f' : '#ff4d1f', e * heat * Math.sin(Math.PI * k) * (calm ? 0.4 : 0.75))
          }
        } }
      },

      transcendence() {
        const dots = many(calm ? 150 : 300, i => ({ h: Math.random(), side: i % 2, j: rnd(-1, 1), p: rnd(0, TAU) }))
        const petals = many(26, i => ({ a: i / 26 * TAU, l: rnd(0.8, 1.15) }))
        return { dur: 9, at: calm ? [] : [[5, () => {
          burst(CX, CY - 0.2 * S, { n: 130, speed: 0.7, colors: colorsOf('life'), g: 0.04, life: 2.4 })
          burst(CX, CY - 0.2 * S, { n: 50, speed: 0.35, colors: colorsOf('death'), kind: 'mist', g: -0.05, life: 2.6 })
          flash(CX, CY - 0.2 * S, 0.5 * S, '#eaffd8')
        }]], draw(t) {
          const e = envelope(t, 9, 1, 2), up = ease(t / 3.8), bloom = ease((t - 3.6) / 2)
          const base = CY + 0.45 * S, top = CY - 0.2 * S
          ctx.globalCompositeOperation = 'lighter'
          for (const d of dots) {
            const h = d.h * up, a = h * 8.5 - t * 1.5 + d.side * Math.PI
            const r = 0.17 * S * (1 - Math.pow(h, 3)) * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, h + 0.15))) + d.j * 0.012 * S
            const near = 0.5 + 0.5 * Math.sin(a)
            glow(CX + Math.cos(a) * r, base + (top - base) * h, (0.012 + 0.016 * near) * S, d.side ? '#8be86a' : '#cfc6f2', e * (0.3 + 0.6 * near))
          }
          for (const q of petals) {
            const l = 0.24 * S * bloom * q.l, a = q.a + t * 0.12
            leaf(CX + Math.cos(a) * l * 0.3, top + Math.sin(a) * l * 0.3, l * 0.75, a, q.l > 0.97 ? '#ff9ecb' : '#b9a8f0', e * bloom * 0.34)
          }
          glow(CX, top, 0.3 * S * (0.3 + 0.7 * bloom), '#f4f0ff', e * bloom * 0.5)
          ring(CX, top, 0.29 * S * bloom, 1.5, '#d3f77c', e * bloom * 0.55)
        } }
      },

      bridge() {
        const span = Math.min(W * 0.34, 0.55 * S), y = CY + 0.08 * S
        const people = [-1, 1].map(s => ({ x: CX + s * span, s }))
        const travel = many(calm ? 26 : 60, () => ({ p: Math.random(), v: rnd(0.16, 0.4), o: rnd(-1, 1), d: pick([1, -1]) }))
        const arc = (k, lift) => [CX + (k * 2 - 1) * span, y - Math.sin(Math.PI * k) * lift]
        const sparks = side => () => burst(people[side].x, y, { n: 46, speed: 0.4, colors: ['#8a4dff', '#5a2bd6', '#c9b2ff'], g: 0.1, life: 1.4 })
        return { dur: 8, at: [[1, sparks(0)], [2.4, sparks(1)], [3.8, sparks(0)], [5.2, sparks(1)]], draw(t) {
          const e = envelope(t, 8, 0.8, 1.6), k = ease((t - 0.6) / 1.6)
          ctx.globalCompositeOperation = 'lighter'
          glow(CX, y - 0.12 * S, 0.6 * S, '#40278f', e * 0.5 * k)
          for (const lift of [0.2, 0.29, 0.36]) {
            const pts = many(41, i => {
              const u = i / 40 * k, p = arc(u, lift * S)
              const j = calm ? Math.sin(u * 9 + t * 0.9 + lift * 30) * 0.008
                : (Math.sin(i * 2.4 + t * 5 + lift * 40) + Math.sin(i * 4.7 - t * 6)) * 0.013
              return [p[0], p[1] + j * S * Math.sin(Math.PI * u)]
            })
            line(pts, 9, '#6b3fd6', e * 0.25); line(pts, 2, lift > 0.3 ? '#8a4dff' : '#d9c8ff', e * 0.85)
          }
          for (const q of travel) {
            const u = (q.p + t * q.v) % 1, w = q.d > 0 ? u : 1 - u
            if (w > k) continue
            const p = arc(w, (0.28 + q.o * 0.09) * S)
            glow(p[0], p[1], 0.018 * S, '#c9b2ff', e * Math.sin(Math.PI * u) * 0.9)
          }
          for (const p of people) {
            glow(p.x, y, 0.17 * S, '#7c4dff', e * 0.6)
            ctx.globalCompositeOperation = 'source-over'
            ctx.globalAlpha = e; ctx.fillStyle = p.s < 0 ? '#7c4dff' : '#e91e8c'
            ctx.beginPath(); ctx.arc(p.x, y, 0.062 * S, 0, TAU); ctx.fill()
            ctx.save(); ctx.clip(); ctx.fillStyle = '#f3ecff'
            ctx.beginPath(); ctx.arc(p.x, y - 0.014 * S, 0.021 * S, 0, TAU); ctx.fill()
            ctx.beginPath(); ctx.ellipse(p.x, y + 0.052 * S, 0.037 * S, 0.036 * S, 0, 0, TAU); ctx.fill()
            ctx.restore(); ctx.globalCompositeOperation = 'lighter'
          }
        } }
      },

      // Stays on screen longer than any other firework, as the README asks.
      forest() {
        const floor = CY + 0.5 * S, count = Math.max(6, Math.min(12, Math.round(W / 95)))
        const vines = many(count, i => {
          const side = i % 2 ? 1 : -1, rank = Math.floor(i / 2) / (count / 2)
          const x = CX + side * (0.5 - rank * 0.36) * W, tall = (1.02 - rank * 0.5) * S * rnd(0.88, 1.06), ph = rnd(0, TAU)
          return { start: rank * 1.6 + rnd(0, 0.5), w: 0.013 - rank * 0.006, pts: many(46, j => {
            const k = j / 45
            return [x - side * Math.pow(k, 1.8) * 0.15 * W + Math.sin(k * 7 + ph) * 0.034 * S, floor - k * tall]
          }), leaves: many(24, j => ({ i: 3 + Math.floor(j * 1.75), a: (j % 2 ? 0.5 : Math.PI - 0.5) + rnd(-0.3, 0.3), s: rnd(0.034, 0.058), c: pick(['#10b981', '#34d399', '#0c8a62', '#6ee7a0']) })) }
        })
        const stones = many(Math.round(count * 1.4), i => {
          const s = rnd(0.045, 0.1) * S
          return { x: (i + 0.5) / Math.round(count * 1.4) * W + rnd(-14, 14), s, start: rnd(0.2, 1.8), top: many(6, j => [(j / 5 * 2 - 1), -Math.sin(Math.PI * (0.12 + j / 5 * 0.76)) * rnd(0.7, 1)]) }
        }).filter(s => Math.abs(s.x - CX) > 0.34 * S) // leaves the campfire visible
        const flies = many(calm ? 30 : 64, () => ({ x: Math.random(), p: Math.random(), v: rnd(0.04, 0.09), s: rnd(0, TAU) }))
        return { dur: 16, at: calm ? [] : [[4.5, () => burst(CX, CY - 0.1 * S, { n: 80, speed: 0.6, colors: ['#ffd97a', '#d9b46a', '#6ee7a0'], g: 0.05, life: 3 })],
          [7.5, () => burst(CX, CY - 0.15 * S, { n: 46, speed: 0.55, colors: ['#10b981', '#6ee7a0', '#ffd97a'], kind: 'leaf', g: 0.07, life: 3.6 })]], draw(t) {
          const e = envelope(t, 16, 0.8, 2.6)
          ctx.globalCompositeOperation = 'lighter'
          glow(CX, CY + 0.1 * S, 0.75 * S, '#0c8a62', e * 0.32 * ease(t / 4))
          ctx.globalCompositeOperation = 'source-over'
          for (const v of vines) {
            const k = ease((t - v.start) / 5), n = Math.floor(k * 45)
            line(v.pts.slice(0, n + 1), v.w * S, '#0a6b4c', e); line(v.pts.slice(0, n + 1), v.w * S * 0.35, '#34d399', e * 0.7)
            for (const l of v.leaves) {
              const open = ease((n - l.i) / 6)
              if (open > 0) leaf(v.pts[l.i][0], v.pts[l.i][1], l.s * S * open, l.a - Math.PI * 0.08 + Math.sin(t * 0.9 + l.i) * 0.07 * (l.a > 1.5 ? -1 : 1), l.c, e * 0.95)
            }
          }
          for (const s of stones) {
            const k = ease((t - s.start) / 2.2), pts = [[-1, 0.4], ...s.top, [1, 0.4]]
            shape(s.x, floor + s.s * (1 - k) * 1.6, pts, 0, s.s, '#b8873a', e * k)
            shape(s.x - s.s * 0.12, floor + s.s * (1 - k) * 1.6 - s.s * 0.06, s.top, 0, s.s * 0.8, '#f0c96b', e * k * 0.8)
          }
          ctx.globalCompositeOperation = 'lighter'
          for (const f of flies) {
            const k = (f.p + t * f.v) % 1
            glow(f.x * W + Math.sin(t * 0.5 + f.s) * 0.04 * S, floor - k * S, 0.013 * S, '#ffd97a', e * ease((t - 2) / 3) * Math.sin(Math.PI * k) * 0.85)
          }
        } }
      },

      aurora() {
        const strip = (a, b) => {
          const c = document.createElement('canvas'); c.width = 1; c.height = 128
          const g = c.getContext('2d'), l = g.createLinearGradient(0, 0, 0, 128)
          l.addColorStop(0, b + '00'); l.addColorStop(0.45, b + '66'); l.addColorStop(0.86, a + 'dd'); l.addColorStop(1, a + '00')
          g.fillStyle = l; g.fillRect(0, 0, 1, 128); return c
        }
        const curtains = [
          { img: strip('#2ff5d0', '#4d7dff'), y: 0.72, h: 0.72, v: 0.32, p: 0 },
          { img: strip('#7dff9a', '#c04dff'), y: 0.58, h: 0.6, v: -0.24, p: 2.1 },
          { img: strip('#5ce1ff', '#ff4dc4'), y: 0.9, h: 0.66, v: 0.2, p: 4.4 }
        ]
        const step = Math.max(3, Math.round(W / 260))
        const stars = many(calm ? 0 : 46, () => ({ x: Math.random(), y: Math.random(), p: rnd(0, TAU), v: rnd(0.5, 1.4) }))
        const eureka = () => {
          const x = rnd(0.25, 0.75) * W, y = CY - rnd(0, 0.2) * S
          burst(x, y, { n: 80, speed: 0.75, colors: ['#ffffff', '#5ce1ff', '#ffe94d'], g: 0, life: 1.4, drag: 2.4 })
          many(4, i => effects.push(boltEffect(x, y, x + Math.cos(i * 1.6) * 0.24 * S, y + Math.sin(i * 1.6) * 0.24 * S)))
          flash(x, y, 0.45 * S, '#aef3ff')
        }
        return { dur: 13, at: calm ? [] : [[2.6, eureka], [5.4, eureka], [8.2, eureka]], draw(t) {
          const e = envelope(t, 13, 2, 2.6), top = CY - 0.5 * S
          ctx.globalCompositeOperation = 'lighter'
          for (const c of curtains) for (let x = -step; x < W + step; x += step) {
            const u = x / W * 6
            const fold = Math.sin(u + t * c.v * 2 + c.p) + Math.sin(u * 2.3 - t * c.v * 3 + c.p) * 0.45
            const shine = 0.5 + 0.3 * Math.sin(u * 3.1 + t * c.v * 4 + c.p) + 0.2 * Math.sin(u * 13 + t * c.v * 5)
            const h = c.h * S * (0.8 + 0.25 * Math.sin(u * 1.7 + c.p + t * 0.4))
            ctx.globalAlpha = clamp(e * shine * (calm ? 0.42 : 0.68))
            ctx.drawImage(c.img, x, top + c.y * S - h + fold * 0.075 * S, step, h)
          }
          for (const s of stars) glow(s.x * W, top + s.y * S * 0.8, 0.012 * S, '#ffffff', e * (0.5 + 0.4 * Math.sin(t * s.v + s.p)))
        } }
      },

      alchemy() {
        const sides = 11, r = 0.19 * S
        const rim = many(sides, i => ({ a: i / sides * TAU, l: rnd(0.86, 1.16), p: rnd(0, TAU) }))
        const tints = many(sides, () => pick(['#ffe9b0', '#c7e9ff', '#ffd0dc', '#e9f6ff', '#ffc65c']))
        const drops = many(calm ? 24 : 54, () => ({ a: rnd(0, TAU), v: rnd(0.25, 0.5), p: Math.random() }))
        return { dur: 9, at: [[5.6, () => {
          burst(CX, CY, { n: 64, speed: 0.75, colors: tints, kind: 'shard', size: 0.017, g: 0.22, life: 2.8 })
          burst(CX, CY, { n: calm ? 70 : 230, speed: 1.05, colors: ['#ffd166', '#ffffff', '#ff8a1f', '#c7e9ff'], life: 2.3 })
          flash(CX, CY, 0.8 * S, '#fff0c9')
        }]], draw(t) {
          const cool = ease((t - 2.4) / 2.2), gone = ease((t - 5.6) / (calm ? 1.2 : 0.3)), e = ease(t / 1.1) * (1 - gone)
          ctx.globalCompositeOperation = 'lighter'
          glow(CX, CY, r * 3.4, '#ff4d1f', e * (1 - cool) * 0.6); glow(CX, CY, r * 3, '#9fd4ff', e * cool * 0.45)
          for (const d of drops) {
            const k = (d.p + t * d.v) % 1
            glow(CX + Math.cos(d.a) * r * (2.6 - 1.7 * k), CY + Math.sin(d.a) * r * (2.6 - 1.7 * k), 0.016 * S, '#ff9d5c', e * (1 - cool) * Math.sin(Math.PI * k) * 0.8)
          }
          if (e <= 0) return
          const beat = 1 + 0.035 * Math.sin(t * 2.6) * (1 - cool)
          const pts = rim.map(q => {
            const l = r * beat * (1 + (q.l - 1) * cool + Math.sin(t * 1.7 + q.p) * 0.055 * (1 - cool))
            return [CX + Math.cos(q.a) * l, CY + Math.sin(q.a) * l]
          })
          ctx.globalCompositeOperation = 'source-over'
          // molten body: a smooth curve through the rim
          const g = ctx.createRadialGradient(CX - r * 0.25, CY - r * 0.3, r * 0.05, CX, CY, r * 1.15)
          g.addColorStop(0, '#fff0b8'); g.addColorStop(0.35, '#ffb02e'); g.addColorStop(0.75, '#e2401a'); g.addColorStop(1, '#7d1512')
          const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
          ctx.globalAlpha = e * (1 - cool); ctx.fillStyle = g; ctx.beginPath()
          ctx.moveTo(...mid(pts[sides - 1], pts[0]))
          pts.forEach((p, i) => ctx.quadraticCurveTo(p[0], p[1], ...mid(p, pts[(i + 1) % sides])))
          ctx.fill()
          // crystal: a cut gem, with a flat top and two triangles per side
          const cut = rim.map((q, i) => {
            const a = q.a + Math.PI / sides
            return [CX - r * 0.06 + Math.cos(a) * r * 0.52, CY - r * 0.08 + Math.sin(a) * r * 0.52]
          })
          const facet = (corners, color, a) => {
            ctx.globalAlpha = e * cool * a; ctx.fillStyle = color; ctx.beginPath()
            corners.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p))
            ctx.closePath(); ctx.fill()
            line([...corners, corners[0]], 1, '#ffffff', e * cool * 0.5)
          }
          facet(pts, '#2b3a66', 1)
          pts.forEach((p, i) => {
            const n = (i + 1) % sides, light = 0.5 + 0.5 * Math.cos(rim[i].a + 2.3)
            facet([p, pts[n], cut[i]], tints[i], 0.35 + 0.6 * light)
            facet([pts[n], cut[i], cut[n]], tints[n], 0.2 + 0.5 * light)
          })
          facet(cut, '#fff6dc', 0.8)
        } }
      },

      convergence() {
        const spots = many(6, i => {
          const a = i / 6 * TAU - Math.PI / 2
          return { x: CX + Math.cos(a) * Math.min(W * 0.36, 0.42 * S), y: CY + Math.sin(a) * 0.36 * S, c: ELEMENTS[[0, 6, 8, 1, 7, 2][i]].colors[0] }
        })
        const boom = () => {
          many(3, i => burst(CX, CY, { n: 90, speed: 0.55 + i * 0.3, ring: true, colors: [spots[i * 2].c, spots[i * 2 + 1].c, '#ffffff'], g: 0.06, life: 2.4 }))
          flash(CX, CY, 0.8 * S, '#ffffff')
        }
        return { dur: 8.5, at: [[4.4, boom]], draw(t) {
          const e = envelope(t, 8.5, 0.8, 1.8), meet = ease((t - 2.6) / 1.8), after = clamp((t - 4.4) / 3.4)
          ctx.globalCompositeOperation = 'lighter'
          spots.forEach((s, i) => {
            many(3, j => {
              const k = ((t * 0.42 + j / 3) % 1)
              ring(s.x, s.y, k * 0.17 * S, 2, s.c, e * (1 - k) * ease(k * 4) * 0.75 * (1 - meet))
            })
            glow(s.x, s.y, 0.07 * S, s.c, e * (1 - meet) * 0.95)
            many(12, j => {
              const k = clamp(meet * 1.5 - j * 0.045), w = Math.sin(k * Math.PI) * 0.1 * S
              if (k <= 0 || k >= 1) return
              const dx = CX - s.x, dy = CY - s.y, l = Math.hypot(dx, dy) || 1
              glow(s.x + dx * k - dy / l * w, s.y + dy * k + dx / l * w, 0.03 * S * (1 - j / 16), s.c, e * (calm ? 0.35 : 0.8))
            })
          })
          if (after > 0) {
            glow(CX, CY, 0.4 * S, '#f4e8ff', e * ease(after * 5) * (1 - after) * 0.6)
            many(4, j => {
              const k = clamp(after * 1.5 - j * 0.14)
              ring(CX, CY, k * 0.75 * S, 3 - j * 0.5, spots[j].c, e * (1 - k) * ease(k * 5) * 0.8)
            })
          }
        } }
      },

      grand() {
        const stars = many(calm ? 360 : 760, i => {
          const k = Math.pow(Math.random(), 0.7), el = ELEMENTS[i % 10]
          return { k, a: (i % 5) / 5 * TAU + k * 4.6 + rnd(-0.26, 0.26), c: el.colors[i % 3], s: rnd(0.006, 0.017), y: rnd(-0.03, 0.03) }
        })
        const at = []
        ELEMENTS.forEach((el, i) => at.push([0.2 + i * 0.36, () => {
          const x = W * (0.08 + 0.84 * i / 9), up = CY - (0.12 + 0.2 * Math.sin(i / 9 * Math.PI)) * S
          rocket(x, H, CX + (x - CX) * 0.82, up, el.colors[0], (px, py) => elementBurst(el.id, px, py, 0.75), 0.9)
        }]))
        const finale = scale => () => {
          many(3, i => burst(CX, CY, { n: 120, speed: (0.6 + i * 0.35) * scale, ring: true, colors: ELEMENTS.slice(i * 3, i * 3 + 4).map(e => e.colors[0]), g: 0.07, life: 2.8 }))
          flash(CX, CY, 0.95 * S, '#ffffff')
        }
        if (!calm) at.push([6.4, finale(1)], [8.6, finale(1.25)],
          [10.2, () => burst(CX, CY, { n: 260, speed: 1.3, colors: ['#ffe08a', '#fff3c4', '#ff9ecb'], g: 0.22, life: 3.4 })])
        return { dur: 15, at, draw(t) {
          const e = envelope(t, 15, 3, 3), open = ease((t - 2.6) / 4)
          if (open <= 0) return
          const R = Math.min(W * 0.48, 0.72 * S)
          ctx.globalCompositeOperation = 'lighter'
          glow(CX, CY, R * 0.95 * open, '#7c4dff', e * 0.34); glow(CX, CY, R * 0.3 * open, '#fff3c4', e * 0.7)
          for (const s of stars) {
            const a = s.a + t * (0.55 - s.k * 0.25), l = s.k * R * open
            glow(CX + Math.cos(a) * l, CY + Math.sin(a) * l * 0.46 + Math.cos(a) * l * 0.2 + s.y * S, s.s * S * (calm ? 1.35 : 1.1), s.c, e * open * (calm ? 0.62 : 0.95))
          }
        } }
      }
    }

    // ---------- loop ----------

    function tick(now) {
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016)
      last = now; clock += dt
      const speed = calm ? 0.68 : 1
      const running = effects
      effects = [] // effects started by an event land here
      const kept = running.filter(e => {
        e.t = (e.t || 0) + dt * speed
        if (e.leaving !== undefined) e.leaving -= dt
        else while (e.at && e.at.length && e.t >= e.at[0][0]) e.at.shift()[1]()
        const over = e.t >= e.dur || e.leaving <= 0
        if (over && e.done && e.leaving === undefined) e.done()
        return !over
      })
      effects = kept.concat(effects)
      stepParticles(dt)
      let master = 1
      if (fading > 0) {
        fading -= dt; master = clamp(fading / 0.5)
        if (fading <= 0) { effects = []; particles = [] }
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.clearRect(0, 0, W, H)
      for (const e of effects) {
        ctx.save()
        layer = master * (e.leaving === undefined ? 1 : clamp(e.leaving / 0.7))
        e.draw(e.t || 0)
        ctx.restore()
      }
      layer = 1
      drawParticles(master)
      if (effects.length || particles.length) frame = requestAnimationFrame(tick)
      else { frame = 0; ctx.clearRect(0, 0, W, H) }
    }
    // Every globalAlpha written while an effect draws is scaled by `layer`,
    // which lets an effect fade out without knowing about it.
    let layer = 1
    const alpha = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'globalAlpha')
    Object.defineProperty(ctx, 'globalAlpha', {
      get() { return alpha.get.call(ctx) },
      set(v) { alpha.set.call(ctx, clamp(v) * layer) }
    })

    function wake() {
      if (fading > 0) { fading = 0; effects = []; particles = [] }
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick) }
    }

    window.addEventListener('resize', resize)
    resize()

    return {
      element(id, x0, y0) {
        wake()
        const x = Math.max(0.12 * W, Math.min(0.88 * W, x0 + (CX - x0) * 0.25))
        rocket(x0, y0, x, CY + rnd(-0.22, 0.06) * S, colorsOf(id)[0], (px, py) => elementBurst(id, px, py, 0.62))
      },
      // Plays one recipe. The effect already on screen fades out. done() runs at its natural end.
      play(id, done) {
        wake()
        for (const e of effects) if (e.leaving === undefined) e.leaving = 0.7
        const effect = MAKERS[id]()
        effect.done = done
        effects.push(effect)
        return effect.dur / (calm ? 0.68 : 1)
      },
      setCalm(on) {
        if (on === calm) return
        calm = on
        effects = []; particles = []
      },
      // A small burst on the spot, with no rocket.
      spark(id, x, y, scale = 0.35) { wake(); elementBurst(id, x, y, scale) },
      stop() { if (frame) fading = 0.5 },
      destroy() {
        window.removeEventListener('resize', resize)
        cancelAnimationFrame(frame); effects = []; particles = []
      },
      resize
    }
  }

  return { ELEMENTS, RECIPES, completedBy, create }
})()
