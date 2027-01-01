// Rings when someone calls you, in any of your open conversations.
// A call leaves a small line in the discussion (VoiceRing.MARK). When that line
// arrives, the server is asked if the person really is in the call. The ringing
// stops when the call is answered, declined, hung up, or after 40 seconds.
const VoiceRing = (() => {
  const MARK = '🎙️ Voice call'
  const RING_MS = 40000
  const CHECK_MS = 4000

  let options = null // { db, me, nameOf, isCalling, inCall, answer }
  let calls = new Map() // conversation id -> conversation
  let channel = null
  let watched = ''
  let ring = null // the call ringing now
  let sound = null
  let pageTitle = ''

  // Browsers only allow sound after a first click or key on the page
  function unlockSound() {
    const Audio = window.AudioContext || window.webkitAudioContext
    if (!Audio) return
    if (!sound) sound = new Audio()
    if (sound.state === 'suspended') sound.resume().catch(() => {})
  }

  // Two soft notes, no harsh start
  function chime() {
    if (!sound || sound.state !== 'running' || options.inCall()) return
    ;[[523.25, 0], [783.99, 0.28]].forEach(([pitch, delay]) => {
      const start = sound.currentTime + delay
      const note = sound.createOscillator()
      const volume = sound.createGain()
      note.frequency.value = pitch
      volume.gain.setValueAtTime(0, start)
      volume.gain.linearRampToValueAtTime(0.12, start + 0.06)
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 1.1)
      note.connect(volume).connect(sound.destination)
      note.start(start)
      note.stop(start + 1.2)
    })
  }

  function setup(given) {
    options = given
    ;['pointerdown', 'keydown'].forEach(type => document.addEventListener(type, unlockSound))
  }

  // Listen for new lines in these conversations only
  function watch(conversations) {
    const open = conversations.filter(c => !c.ended_at).slice(0, 100)
    calls = new Map(open.map(c => [String(c.id), c]))
    const ids = [...calls.keys()].sort().join(',')
    if (ids === watched) return
    watched = ids
    if (channel) channel.unsubscribe()
    channel = null
    if (!ids) return
    channel = options.db().channel('voice-ring-' + Date.now())
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'messages',
        filter: `conversation_id=in.(${ids})`
      }, payload => incoming(payload.new))
      .subscribe()
  }

  async function incoming(msg) {
    const conv = calls.get(String(msg.conversation_id))
    if (!conv || msg.content !== MARK || msg.sender_id === options.me() || ring) return
    if (options.inCall(conv.id)) return
    const mine = ring = { conv, otherId: msg.sender_id, until: Date.now() + RING_MS }
    if (!await options.isCalling(conv.id) || options.inCall(conv.id)) {
      if (ring === mine) ring = null
      return
    }
    if (ring !== mine) return
    show(mine)
    chime()
    mine.chimes = setInterval(chime, 3000)
    mine.checks = setInterval(async () => {
      const still = Date.now() < mine.until && await options.isCalling(conv.id)
      if (!still && ring === mine) stop()
    }, CHECK_MS)
  }

  function show(mine) {
    const name = options.nameOf(mine.otherId)
    const box = mine.box = document.createElement('div')
    box.className = 'voice-ring'
    box.setAttribute('role', 'alertdialog')
    box.setAttribute('aria-label', 'Incoming voice call')
    const text = document.createElement('div')
    text.className = 'voice-ring-text'
    text.textContent = `🎙️ ${name} is calling you` // textContent: a name is never read as HTML
    const answer = document.createElement('button')
    answer.className = 'voice-ring-answer'
    answer.textContent = 'Answer'
    answer.onclick = () => { stop(); options.answer(mine.conv, mine.otherId) }
    const later = document.createElement('button')
    later.textContent = 'Not now'
    later.onclick = stop
    box.append(text, answer, later)
    document.body.appendChild(box)
    pageTitle = document.title
    document.title = `🎙️ ${name} is calling`
  }

  function stop() {
    if (!ring) return
    clearInterval(ring.chimes)
    clearInterval(ring.checks)
    if (ring.box) {
      ring.box.remove()
      document.title = pageTitle
    }
    ring = null
  }

  // You joined this conversation's call yourself: no need to ring any more
  function joined(convId) {
    if (ring && String(ring.conv.id) === String(convId)) stop()
  }

  return { MARK, setup, watch, joined }
})()
