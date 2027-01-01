// Element fireworks inside a discussion (README v0.16).
//
// Every emote carries an element: 🔥 is fire, and so is a heart. People write
// them in their messages as they always do. A combo needs two people: one sends
// an emote, someone else answers with another. Each answer extends the chain
// (the idea comes from the skillchains of Final Fantasy XI):
//   two messages in a row         Firestorm, Eclipse, Inferno, Transcendence, Shadow Bridge
//   two or three                  the legendary trios
//   at least four                 the Grand Firework, all ten elements
// Messages without emotes don't break the chain. Everything is worked out from
// the saved messages, so everyone gets the same result, now or when they read the
// discussion again. Nothing assumes only two people: a group plays the same way.

const ChatCombos = (() => {
  const { ELEMENTS, RECIPES, create } = EmpathiaFireworks
  const LABELS = { fire: 'Fire', wind: 'Wind', electric: 'Electric', wood: 'Wood', iron: 'Iron', rock: 'Rock', light: 'Light', dark: 'Darkness', life: 'Life', death: 'Death' }

  // Familiar emotes and the element each one carries. To link another emote,
  // add it to a line. The first ones of each line are offered in the page.
  const EMOTES = {
    fire:     '❤️ 😍 🥰 😘 💕 💜 🧡 💛 💚 💙 🤍 🖤 🤎 🩷 🩵 🩶 💗 💖 💞 💓 💘 💝 💟 ❣️ ❤️‍🔥 😻 🌹 😡 🌶️ 🎇',
    wind:     '👋 🎶 🦋 🕊️ 🎈 🍃 🌬️ 🌪️ 🎵 😌 🪁 🐦 😮‍💨 ✈️',
    electric: '😂 🤣 🤯 💡 🚀 😲 😮 😆 🎉 🎆 ⚡️ 🌩️ 🤩 😱',
    wood:     '🤔 🍀 🌳 📚 🍂 🌲 🌴 🍁 🌾 🎋 📖 🎄',
    iron:     '💪 🛡️ 🔧 ✊ 🤖 🛠️ 🔩 ⚔️ 🔨 🗡️ ⛓️ 🦾',
    rock:     '👍 🤝 💎 ⛰️ 💯 🙌 🏔️ 🗿 🧱 👌 🏠',
    light:    '😊 🙏 👏 ⭐ ☀️ 🙂 😁 😄 😃 😀 🌟 💫 😇 🥳 🌞 🕯️ 😅 🌈 🏆',
    dark:     '😢 😭 💔 😔 🌧️ 😞 🥺 😟 😰 🌙 🌚 ☹️ 🙁 😕 😣 🌌',
    life:     '🤗 🌸 🐣 🌷 🌍 🌻 🌺 🌼 💐 👶 🎂 🍎 🌎 🌏 🐾 🧬 💧',
    death:    '☠️ 👻 🥀 🪦 ⚰️ 😵 🦴 😴 🍷'
  }
  const MAX = 3 // elements counted in one message, so flooding emotes brings nothing
  const plain = text => String(text).replace(/[\uFE0F\u{1F3FB}-\u{1F3FF}]/gu, '')
  const BY_EMOTE = new Map()
  for (const el of ELEMENTS) for (const e of [el.emoji, ...EMOTES[el.id].split(' ')]) BY_EMOTE.set(plain(e), el)
  // one whole emoji, with its skin tone or joined parts
  const EMOJI = /\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*)*/gu

  const BOOK = RECIPES.filter(r => r.elements.length)
  const element = id => ELEMENTS.find(e => e.id === id)

  // ---- the chain ----
  let chain = [] // [{ ids, author, name, emotes, used }], one link per turn

  // Looks back from the last link for a recipe whose elements are spread over at
  // least two links. Neighbouring links always come from different people.
  // RECIPES lists the rarest first. Returns { recipe, links } or null.
  function comboOf(links) {
    for (const recipe of BOOK) {
      const missing = new Set(recipe.elements), found = []
      for (let i = links.length - 1; i >= 0 && (missing.size || found.length < 2); i--) {
        const brings = links[i].ids.filter(id => recipe.elements.includes(id))
        if (!brings.length || (links[i].used || []).includes(recipe.id)) break // a link counts once per recipe
        brings.forEach(id => missing.delete(id))
        found.unshift(links[i])
      }
      if (!missing.size && found.length > 1) return { recipe, links: found }
    }
    return null
  }
  // Writing again before anyone answers adds to your own link.
  function extend(links, link) {
    const last = links[links.length - 1]
    if (!last || last.author !== link.author) return [...links, link].slice(-10)
    const fresh = last.used ? [] : last.ids.filter(id => !link.ids.includes(id))
    return [...links.slice(0, -1), { ...link, ids: [...fresh, ...link.ids].slice(-MAX), emotes: [...(last.used ? [] : last.emotes), ...link.emotes] }]
  }

  // ---- the page ----
  const main = document.getElementById('chat-main')
  const messages = document.getElementById('messages-wrap')
  const make = (tag, className, text) => {
    const el = document.createElement(tag)
    if (className) el.className = className
    if (text) el.textContent = text
    return el
  }
  const button = (text, onclick, className) => {
    const b = make('button', className, text)
    b.type = 'button'; b.onclick = onclick
    return b
  }
  const toEnd = () => { messages.scrollTop = messages.scrollHeight }

  const input = document.getElementById('chat-input')
  let isOpen = false
  // Someone else can start an effect on your screen, so the calm version stays
  // on until you choose the full one yourself.
  let calm = true
  try { calm = localStorage.getItem('empathia-calm') !== '0' } catch {}

  // Small sparks around an element, over the discussion and without hiding it.
  const sky = make('div', 'combo-sky'), canvas = make('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  sky.append(canvas); main.append(sky)
  const sparks = create(canvas, { calm })

  // ---- bar ----
  const bar = make('div', 'combo-bar'), row = make('div', 'combo-row'), links = make('div', 'combo-chain')
  const status = make('div', 'combo-status'), grid = make('div', 'combo-elements')
  const book = make('div', 'combo-book'), emotes = make('div', 'combo-book')
  bar.hidden = book.hidden = emotes.hidden = true
  status.setAttribute('role', 'status')

  // Folded, the bar is a thin strip. The choice is remembered; phones start folded.
  let folded = matchMedia('(max-width: 700px)').matches
  try { const saved = localStorage.getItem('empathia-combos-folded'); if (saved) folded = saved === '1' } catch {}
  const toggle = button('🎆', () => {
    folded = !folded; book.hidden = emotes.hidden = true
    try { localStorage.setItem('empathia-combos-folded', folded ? '1' : '0') } catch {}
    draw(); toEnd()
  }, 'combo-fold')
  toggle.append(make('i'))
  const emoteButton = button('Emotes', () => { emotes.hidden = !emotes.hidden; book.hidden = true; draw() })
  const recipes = button('Recipes', () => { book.hidden = !book.hidden; emotes.hidden = true; draw() })
  const calmButton = button('', () => {
    calm = !calm
    stopScenes(); sparks.setCalm(calm)
    try { localStorage.setItem('empathia-calm', calm ? '1' : '0') } catch {}
    draw()
  })
  row.append(toggle, links, status, emoteButton, recipes, calmButton)

  // Puts an emote in the message being written, at the cursor.
  function write(emote) {
    if (!isOpen) return
    const at = input.selectionStart ?? input.value.length, before = input.value.slice(0, at)
    input.setRangeText((before && !/\s$/.test(before) ? ' ' : '') + emote, at, input.selectionEnd ?? at, 'end')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    // ready for Enter, without opening the keyboard of a phone
    if (matchMedia('(hover: hover)').matches) input.focus()
  }

  for (const el of ELEMENTS) {
    const b = button('', () => write(el.emoji))
    const icon = make('span', '', el.emoji)
    icon.setAttribute('aria-hidden', 'true')
    b.append(icon, LABELS[el.id])
    grid.append(b)

    const line = make('div', 'combo-emotes', `${el.emoji} ${LABELS[el.id]}`), set = make('p')
    for (const emote of EMOTES[el.id].split(' ').slice(0, 6)) {
      const one = button(emote, () => write(emote))
      one.setAttribute('aria-label', `${emote} ${LABELS[el.id]}`)
      set.append(one)
    }
    line.append(set)
    emotes.append(line)
  }
  emotes.prepend(make('p', '', 'The emotes you already use carry an element too. Tap one to add it to your message.'))
  book.append(make('p', '', `A combo needs two people. One sends an emote, the other answers with another. Words can come in between, and up to ${MAX} elements count in one message.`))
  for (const r of BOOK) {
    const line = make('div', '', `${r.emoji} ${r.name}`)
    line.append(make('small', '', r.kind === 'grand' ? 'All ten elements, one answer after another' : r.elements.map(id => LABELS[id]).join(' + ')))
    book.append(line)
  }
  bar.append(book, emotes, row, grid)
  main.querySelector('.chat-input-wrap').before(bar)

  const sizes = new ResizeObserver(() => {
    sky.style.top = messages.offsetTop + 'px'; sky.style.left = messages.offsetLeft + 'px'
    sky.style.width = messages.offsetWidth + 'px'; sky.style.height = messages.offsetHeight + 'px'
    document.documentElement.style.setProperty('--combo-height', bar.offsetHeight + 'px')
    sparks.resize()
  })
  sizes.observe(messages); sizes.observe(bar)

  function draw() {
    const last = chain[chain.length - 1], myTurn = !!last && last.author !== 'me'
    links.textContent = chain.slice(-3).map(link => link.emotes.slice(-MAX).join('')).join(' › ')
    status.textContent = !last ? 'Add an emote to a message. A combo needs two of you.'
      : myTurn ? `${last.name} sent ${last.ids.map(id => LABELS[id]).join(' + ')}. Answer with an emote.`
      : `You sent ${last.ids.map(id => LABELS[id]).join(' + ')}. An answer can light it.`
    ;[...grid.children].forEach((b, i) => {
      const found = myTurn && comboOf(extend(chain, { ids: [ELEMENTS[i].id], author: 'me', emotes: [] }))
      b.classList.toggle('answers', !!found)
      b.title = found ? found.recipe.name : ''
    })
    grid.hidden = emoteButton.hidden = recipes.hidden = calmButton.hidden = folded
    links.hidden = !chain.length || (folded && !myTurn)
    status.hidden = folded && !myTurn
    bar.classList.toggle('folded', folded)
    toggle.setAttribute('aria-expanded', !folded)
    toggle.setAttribute('aria-label', folded ? 'Show the fireworks bar' : 'Hide the fireworks bar')
    toggle.title = toggle.getAttribute('aria-label')
    recipes.setAttribute('aria-expanded', !book.hidden)
    emoteButton.setAttribute('aria-expanded', !emotes.hidden)
    calmButton.textContent = calm ? 'Calm: on' : 'Calm: off'
    calmButton.setAttribute('aria-pressed', calm)
  }

  // ---- effects, in the flow of the discussion ----
  const scenes = new Set()
  const stopScenes = () => [...scenes].forEach(end => end())

  // Follows a combo at the end of the discussion while its space opens.
  const opening = new ResizeObserver(entries => {
    if (entries.some(entry => entry.target === messages.lastElementChild)) toEnd()
  })

  // A line that says which combo happened. It opens to play the effect, then
  // closes again, so the words around it are never covered.
  function addCombo(recipe, names, live) {
    const box = make('div', 'combo-scene'), space = make('div', 'combo-space')
    const label = make('div', 'combo-label')
    label.append(make('b', '', `${recipe.emoji} ${recipe.name}`), make('span', '', names.join(' + ')))
    const again = button('Replay', () => end ? end() : playScene())
    label.append(again)
    box.append(space, label)
    messages.append(box)

    let end = null
    function playScene() {
      stopScenes()
      const view = make('canvas')
      view.setAttribute('aria-hidden', 'true')
      // as tall as the discussion allows, so the whole effect is in sight on a phone
      const tall = recipe.kind === 'grand' ? 400 : 300
      box.style.setProperty('--space', Math.max(170, Math.min(tall, messages.clientHeight - 110)) + 'px')
      space.append(view)
      box.classList.add('playing')
      again.textContent = 'Stop'
      const fw = create(view, { calm })
      end = () => {
        scenes.delete(end); end = null; opening.unobserve(box)
        fw.destroy(); view.remove()
        box.classList.remove('playing')
        again.textContent = 'Replay'
      }
      scenes.add(end)
      if (box === messages.lastElementChild) opening.observe(box)
      const finish = end
      fw.play(recipe.id, () => { if (scenes.has(finish)) finish() })
    }
    if (live) { playScene(); toEnd() }
    else { replays.set(box, playScene); passing.observe(box) }
  }

  // Reading an old discussion again: a combo plays once, when you scroll to it.
  let reading = false
  const replays = new Map()
  for (const type of ['wheel', 'touchmove', 'pointerdown']) {
    messages.addEventListener(type, () => { reading = true }, { passive: true })
  }
  const passing = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !reading || scenes.size || !replays.has(target)) continue
      replays.get(target)()
      replays.delete(target); passing.unobserve(target)
    }
  }, { root: messages, rootMargin: '-15% 0px' })

  // Marks the emotes in the bubble. It works on the text nodes that are already in
  // the page, so what a member wrote is never read as HTML.
  function findEmotes(bubble) {
    const found = [], walker = document.createTreeWalker(bubble, NodeFilter.SHOW_TEXT), nodes = []
    while (walker.nextNode()) nodes.push(walker.currentNode)
    for (const node of nodes) {
      const parts = [], text = node.data
      let from = 0
      for (const match of text.matchAll(EMOJI)) {
        const el = BY_EMOTE.get(plain(match[0]))
        if (!el) continue
        const span = make('span', 'combo-emote', match[0])
        span.title = LABELS[el.id]
        span.style.setProperty('--glow', el.colors[0])
        parts.push(text.slice(from, match.index), span)
        from = match.index + match[0].length
        found.push({ el, span })
      }
      if (parts.length) node.replaceWith(...parts, text.slice(from))
    }
    // a message made of a few emotes only shows them large
    const words = bubble.textContent.replace(EMOJI, '').trim()
    if (found.length && found.length <= 6 && !words) bubble.classList.add('combo-big')
    return found
  }

  // Reads one message of the discussion, in order, once it is in the page.
  // author is 'me', or anything that tells the other people apart.
  function read(group, author, name) {
    const bubble = group.querySelector('.message')
    const found = bubble ? findEmotes(bubble) : []
    if (!found.length) return
    const ids = [...new Set(found.map(f => f.el.id))].slice(0, MAX)
    const counted = ids.map(id => found.find(f => f.el.id === id))
    chain = extend(chain, { ids, author, name, emotes: counted.map(f => f.span.textContent) })

    const combo = comboOf(chain)
    if (combo) {
      combo.links.forEach(link => { link.used = [...(link.used || []), combo.recipe.id] })
      counted.forEach(f => { if (combo.recipe.elements.includes(f.el.id)) f.span.classList.add('lit') })
      addCombo(combo.recipe, [...new Set(combo.links.map(link => link.name))], isOpen)
      if (combo.recipe.kind === 'grand') chain = []
    }
    if (!isOpen) return
    book.hidden = emotes.hidden = true // nothing in front of the effect
    toEnd(); draw()
    const box = sky.getBoundingClientRect()
    for (const f of counted) {
      const at = f.span.getBoundingClientRect()
      sparks.spark(f.el.id, at.left + at.width / 2 - box.left, at.top + at.height / 2 - box.top)
    }
  }

  const aiRules = `

In this chat every emote carries an element: ${ELEMENTS.map(el => `${LABELS[el.id]} ${el.emoji} ${EMOTES[el.id].split(' ').slice(0, 5).join(' ')}`).join('; ')}.
When one participant answers the other's emote with an emote of another element, a firework may appear in the discussion: ${BOOK.map(r => `${r.name} = ${r.kind === 'grand' ? 'all ten in a chain' : r.elements.map(id => LABELS[id]).join(' + ')}`).join('; ')}.
When the latest user message contains emotes, you may include one or two in your reply that suit the moment and, if possible, complete a combo. The person always comes first: when they share something painful, let your words and the tone decide, not the game.`

  function reset() {
    stopScenes(); sparks.stop()
    chain = []; reading = false
    replays.clear(); passing.disconnect()
    if (isOpen) draw()
  }
  function close() {
    isOpen = false
    bar.hidden = book.hidden = emotes.hidden = true
    stopScenes(); sparks.stop()
  }
  // From now on, messages are live: combos play as they happen.
  function open() {
    isOpen = true; bar.hidden = false
    draw(); toEnd()
  }

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return
    if (!book.hidden || !emotes.hidden) { book.hidden = emotes.hidden = true; draw() }
    stopScenes()
  })

  return { open, close, reset, read, aiRules }
})()
