import type { EngineInterface, Register } from 'claude-code'

const BEAT_MS = 15_000
const GRACE_MS = 60_000
const PLIST = '/Library/LaunchDaemons/local.keep-mac-awake.plist'
const DIR = '"$HOME/Library/Application Support/keep-mac-awake/requests"'

// The shell's parent is the Claude Code process, which is the pid the helper checks.
const WRITE = `umask 077; d=${DIR}; mkdir -p "$d" && printf 'hold %s\\n' "$1" > "$d/.$PPID" && mv -f "$d/.$PPID" "$d/$PPID"`
const REMOVE = `rm -f ${DIR}/"$PPID"`

type State = {
  hours: number
  busy: boolean
  lingerUntil: number
  requested: boolean
  onBattery?: boolean
  warnedNoHelper: boolean
}

async function release($: EngineInterface, state: State) {
  state.onBattery = undefined
  if (!state.requested) return
  state.requested = false
  await $.process.run(['sh', '-c', REMOVE])
}

// Several sessions see the same charger, so one of them speaks for all.
async function tell($: EngineInterface, key: string, text: string) {
  const now = await $.clock.now()
  const last = (await $.store.get(key)) as number | undefined
  if (last !== undefined && now - last < GRACE_MS) return
  await $.store.set(key, now)
  await $.ui.toast(text)
  await $.ui.notify(text, { title: 'Keep Mac awake', key })
}

async function beat($: EngineInterface, state: State) {
  if (!state.busy && (await $.clock.now()) >= state.lingerUntil) return release($, state)
  state.requested = true
  await $.process.run(['sh', '-c', WRITE, 'sh', String(state.hours)])
  if (!state.warnedNoHelper && !(await $.fs.exists(PLIST))) {
    state.warnedNoHelper = true
    await $.ui.toast(`The Mac can still sleep: install the helper with sudo "${$.plugin.root}/scripts/install.sh"`)
  }
  const power = await $.process.run(['pmset', '-g', 'batt'])
  const isOnBattery = power.stdout.includes("'Battery Power'")
  if (isOnBattery && state.onBattery === false) await tell($, 'unplugged', 'Charger unplugged. The Mac stays awake on battery while Claude works.')
  if (isOnBattery && state.onBattery === undefined) await tell($, 'battery', 'On battery. The Mac stays awake while Claude works, so plug in the charger.')
  state.onBattery = isOnBattery
}

export const register: Register = (on, options) => {
  const state: State = {
    hours: Math.min(24, Math.max(1, Math.round(Number(options.holdHours ?? 24)) || 24)),
    busy: false,
    lingerUntil: 0,
    requested: false,
    warnedNoHelper: false,
  }

  on('session.start', async ($, e, next) => {
    if ((await $.process.run(['uname'])).stdout.trim() === 'Darwin') {
      $.clock.every(BEAT_MS, async () => {
        if (state.busy || state.requested) await beat($, state)
      })
    }
    return next(e)
  })

  on('session.state', async ($, e, next) => {
    const wasBusy = state.busy
    state.busy = e.status === 'busy'
    if (wasBusy && !state.busy) state.lingerUntil = (await $.clock.now()) + GRACE_MS
    if (state.busy && !wasBusy) await beat($, state)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    state.busy = false
    state.lingerUntil = 0
    await release($, state)
    return next(e)
  }).catch(($, e, next) => next(e))
}
