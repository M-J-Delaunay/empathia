// Element reactions in a conversation (README v0.16, "The Scoreboard").
//
// Both people tap elements, one shared gauge fills, and both see the same firework.
// Reactions travel as Supabase Realtime broadcasts: nothing is stored, so no
// table is needed. Someone who is away simply misses the firework.
//
//   ChatCombos.open(conversationId, client)  client is null for a chat with an AI
//   ChatCombos.close()

const ChatCombos = (() => {
  const SIZE = 10 // one place per element, so the Grand Firework needs all ten
  const { ELEMENTS, RECIPES, create } = EmpathiaFireworks
  const LABELS = { fire: 'Fire', wind: 'Wind', electric: 'Electric', wood: 'Wood', iron: 'Iron', rock: 'Rock', light: 'Light', dark: 'Darkness', life: 'Life', death: 'Death' }
  const element = id => ELEMENTS.find(e => e.id === id)
  const BOOK = RECIPES.filter(r => r.elements.length)

  // ---- the board ----
  // `round` goes up by one at each firework. A reaction that was sent before a
  // firework but arrives after it belongs to an old round and is not counted.
  let round = 0, board = [], lastLaunch = null
  let channel = null, connected = false, isOpen = false
  let live = false // true when somebody else can be on the other side
  let leaving = Promise.resolve(), visit = 0
  let recent = [] // times of the last events received, to ignore a flood

  // The recipe whose elements were tapped the most. On a tie, the rarest wins.
  function result(taps) {
    if (!taps.length) return null
    const count = id => taps.filter(t => t === id).length
    let best = null, most = 0
    for (const r of BOOK) {
      if (!r.elements.every(id => taps.includes(id))) continue
      const total = r.elements.reduce((sum, id) => sum + count(id), 0)
      if (total > most) { best = r; most = total }
    }
    return best
  }
  // A full gauge with no recipe celebrates its favourite element.
  function favourite(taps) {
    return [...taps].sort((a, b) =>
      taps.filter(t => t === b).length - taps.filter(t => t === a).length || taps.indexOf(a) - taps.indexOf(b))[0]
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

  const sky = make('div', 'combo-sky'), canvas = make('canvas'), title = make('div', 'combo-name')
  canvas.setAttribute('aria-hidden', 'true')
  sky.append(canvas, title)
  main.append(sky)

  const bar = make('div', 'combo-bar'), row = make('div', 'combo-row'), gauge = make('div', 'combo-gauge')
  const status = make('div', 'combo-status'), grid = make('div', 'combo-elements'), book = make('div', 'combo-book')
  bar.hidden = book.hidden = true
  gauge.append(...Array.from({ length: SIZE }, () => make('i')))
  gauge.setAttribute('role', 'img')
  status.setAttribute('role', 'status')

  // Folded, the bar is a thin strip. The choice is remembered; phones start folded.
  let folded = matchMedia('(max-width: 700px)').matches
  try { const saved = localStorage.getItem('empathia-combos-folded'); if (saved) folded = saved === '1' } catch {}
  const toggle = button('🎆', () => {
    folded = !folded; book.hidden = true
    try { localStorage.setItem('empathia-combos-folded', folded ? '1' : '0') } catch {}
    draw()
    messages.scrollTop = messages.scrollHeight
  }, 'combo-fold')
  toggle.append(make('i'))
  const launchButton = button('Light it now', () => finish(), 'combo-launch')
  const hideButton = button('Stop effect', () => stop())
  const recipes = button('Recipes', () => { book.hidden = !book.hidden; draw() })
  const calmButton = button('', () => {
    calm = !calm
    stop(); fw.setCalm(calm)
    try { localStorage.setItem('empathia-calm', calm ? '1' : '0') } catch {}
    draw()
  })
  row.append(toggle, gauge, status, launchButton, hideButton, recipes, calmButton)

  for (const el of ELEMENTS) {
    const b = button('', () => tap([el.id]))
    const icon = make('span', '', el.emoji)
    icon.setAttribute('aria-hidden', 'true')
    b.append(icon, LABELS[el.id], make('b'))
    grid.append(b)
  }

  book.append(make('p', '', 'Tap a recipe to add the elements it still needs.'))
  for (const r of BOOK) {
    book.append(button(`${r.emoji} ${r.name}: ${r.kind === 'grand' ? 'all ten elements' : r.elements.map(id => LABELS[id]).join(' + ')}`, () => {
      book.hidden = true
      tap(r.elements.filter(id => !board.includes(id)))
    }))
  }
  bar.append(book, row, grid)
  main.querySelector('.chat-input-wrap').before(bar)

  // The other person can start a firework on your screen, so the calm version
  // stays on until you choose the full one yourself.
  let calm = true
  try { calm = localStorage.getItem('empathia-calm') !== '0' } catch {}
  const fw = create(canvas, { calm })

  function place() {
    sky.style.top = messages.offsetTop + 'px'; sky.style.left = messages.offsetLeft + 'px'
    sky.style.width = messages.offsetWidth + 'px'; sky.style.height = messages.offsetHeight + 'px'
    document.documentElement.style.setProperty('--combo-height', bar.offsetHeight + 'px')
    fw.resize()
  }
  const sizes = new ResizeObserver(place)
  sizes.observe(messages); sizes.observe(bar)

  function draw() {
    const ready = result(board)
    ;[...gauge.children].forEach((cell, i) => { cell.style.background = board[i] ? element(board[i]).colors[0] : '' })
    gauge.setAttribute('aria-label', `${board.length} of ${SIZE} reactions`)
    ;[...grid.children].forEach((b, i) => {
      const n = board.filter(id => id === ELEMENTS[i].id).length
      b.lastChild.textContent = n || ''
    })
    status.textContent = ready ? `${ready.emoji} ${ready.name} is ready`
      : board.length ? 'Add another element'
      : !connected && live ? 'Connecting. For now, only you see this.'
      : 'React with an element'
    const playing = sky.classList.contains('playing')
    launchButton.hidden = !ready
    hideButton.hidden = !playing
    grid.hidden = recipes.hidden = calmButton.hidden = folded
    gauge.hidden = folded && !board.length // folded, it shows up only when there is something to see
    status.hidden = (playing || folded) && !board.length // the stop button takes its place, so the page doesn't jump
    bar.classList.toggle('folded', folded)
    toggle.setAttribute('aria-expanded', !folded)
    toggle.setAttribute('aria-label', folded ? 'Show the fireworks bar' : 'Hide the fireworks bar')
    toggle.title = toggle.getAttribute('aria-label')
    recipes.setAttribute('aria-expanded', !book.hidden)
    calmButton.textContent = calm ? 'Calm: on' : 'Calm: off'
    calmButton.setAttribute('aria-pressed', calm)
  }

  // ---- effects ----
  let volley = []
  function stop() {
    volley.forEach(clearTimeout); volley = []
    fw.stop(); sky.classList.remove('playing')
    if (isOpen) draw()
  }
  function over() { sky.classList.remove('playing'); draw() }

  function spark(id, mine) {
    const cell = grid.children[ELEMENTS.indexOf(element(id))].getBoundingClientRect(), box = sky.getBoundingClientRect()
    const x = !mine ? box.width * 0.12 : cell.width ? cell.left + cell.width / 2 - box.left : box.width * 0.5
    fw.element(id, x, box.height)
  }
  function show(id) {
    volley.forEach(clearTimeout); volley = []
    const recipe = RECIPES.find(r => r.id === id)
    title.textContent = recipe ? recipe.name : LABELS[id]
    sky.classList.add('playing')
    if (recipe) fw.play(id, over)
    else {
      for (let i = 0; i < 5; i++) volley.push(setTimeout(() => fw.element(id, sky.clientWidth * (0.15 + 0.175 * i), sky.clientHeight), i * 600))
      volley.push(setTimeout(over, 5600))
    }
    appendSystemMessage(recipe
      ? `${recipe.emoji} ${recipe.name}`
      : `${element(id).emoji} ${LABELS[id]}`)
    draw()
  }

  // ---- playing together ----
  const send = (event, payload) => {
    if (channel && connected) channel.send({ type: 'broadcast', event, payload })
  }

  function tap(ids) {
    ids = ids.slice(0, SIZE - board.length)
    if (!isOpen || !ids.length) return draw()
    board.push(...ids)
    send('react', { round, ids })
    ids.forEach(id => spark(id, true))
    if (board.length >= SIZE) finish()
    else draw()
  }

  // Only the person who fills the gauge, or presses the button, picks the result.
  function finish() {
    if (!board.length) return
    const id = (result(board) || {}).id || favourite(board)
    send('launch', { round, id })
    launched(id, round)
  }
  function launched(id, r) {
    lastLaunch = { round: r, id }
    round = r + 1; board = []
    show(id)
  }

  // Everything received comes from another browser: keep only known values.
  const rank = id => { const i = RECIPES.findIndex(r => r.id === id); return i < 0 ? 100 + ELEMENTS.findIndex(e => e.id === id) : i }
  const knownElements = list => Array.isArray(list) ? list.slice(0, SIZE).filter(id => !!element(id)) : []
  const knownResult = id => (!!element(id) || BOOK.some(r => r.id === id))
  const knownRound = r => Number.isSafeInteger(r) && r >= 0 && r < 1e6

  function receive(event, data) {
    const now = Date.now()
    recent = recent.filter(t => now - t < 1000)
    if (!isOpen || !data || !knownRound(data.round) || recent.length >= 12) return
    recent.push(now)

    if (event === 'hello') return send('board', { round, ids: board })
    if (event === 'launch') {
      if (!knownResult(data.id)) return
      if (data.round >= round) return launched(data.id, data.round)
      // Both filled the gauge at the same moment: the rarest result wins on both screens.
      if (lastLaunch && data.round === lastLaunch.round && rank(data.id) < rank(lastLaunch.id)) {
        lastLaunch.id = data.id
        show(data.id)
      }
      return
    }
    const ids = knownElements(data.ids)
    if (data.round > round) { round = data.round; board = [] }
    if (event === 'board') {
      // Arriving late: take what is missing from the other person's board.
      if (data.round === round) for (const el of ELEMENTS) {
        const count = list => list.filter(id => id === el.id).length
        for (let n = count(ids) - count(board); n > 0 && board.length < SIZE; n--) board.push(el.id)
      }
    } else {
      ids.forEach(id => spark(id, false))
      if (data.round === round) board.push(...ids.slice(0, SIZE - board.length))
    }
    // Two people tapped at once and the gauge is full without anyone having filled it alone.
    if (board.length >= SIZE) setTimeout(() => { if (board.length >= SIZE) finish() }, 700)
    draw()
  }

  function close() {
    isOpen = false; connected = false; visit++
    if (channel) { leaving = Promise.resolve(channel.unsubscribe()).catch(() => {}); channel = null }
    board = []; round = 0; lastLaunch = null
    bar.hidden = book.hidden = true
    stop()
  }

  function open(conversationId, client) {
    close()
    isOpen = true; live = !!client; bar.hidden = false
    draw()
    messages.scrollTop = messages.scrollHeight // the bar takes some room: keep the last message in sight
    if (client) join(conversationId, client, visit)
  }

  // Supabase hands back the old channel while it is still closing, so wait for it.
  async function join(conversationId, client, thisVisit) {
    await leaving
    if (thisVisit !== visit) return
    try {
      const mine = client.channel('combos-' + conversationId)
      channel = mine
      for (const event of ['react', 'launch', 'hello', 'board']) {
        mine.on('broadcast', { event }, message => { if (channel === mine) receive(event, message.payload) })
      }
      mine.subscribe(state => {
        if (channel !== mine) return
        connected = state === 'SUBSCRIBED'
        if (connected) { send('hello', { round }); send('board', { round, ids: board }) }
        draw()
      })
    } catch (e) {
      console.log('Combos stay local:', e.message)
    }
  }

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return
    book.hidden = true
    if (isOpen) stop()
  })

  return { open, close }
})()
