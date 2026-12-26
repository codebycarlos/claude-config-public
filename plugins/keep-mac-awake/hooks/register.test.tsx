import { expect, mock, test } from 'claude-code/testing'

const ran = (stdout = '') => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })

function harness(on: any) {
  const seen = { writes: 0, removes: 0, toasts: [] as string[], source: 'AC Power' }
  const clock = mock.clock(on)
  mock.store(on)
  on('process.run', (_: unknown, e: { argv: string[] }) => {
    const [cmd, , script = ''] = e.argv
    if (cmd === 'uname') return ran('Darwin\n')
    if (cmd === 'pmset') return ran(`Now drawing from '${seen.source}'`)
    if (script.startsWith('rm ')) seen.removes++
    else seen.writes++
    return ran()
  })
  on('fs.exists', () => ({ value: true }))
  on('ui.toast', (_: unknown, e: { text: string }) => { seen.toasts.push(e.text); return { value: undefined } })
  on('ui.notify', () => ({ value: { isSent: true } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.state', (_: unknown, e: { status: string }) => ({ status: e.status }))
  on('session.end', () => ({}))
  return { seen, clock }
}

test('a busy session requests, then releases after the grace period', async ($, on) => {
  const { seen, clock } = harness(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.session.state({ status: 'busy' })
  expect(seen.writes).toBe(1)
  await $.session.state({ status: 'idle' })
  await clock.advance(45_000)
  expect(seen.removes).toBe(0)
  await clock.advance(30_000)
  expect(seen.removes).toBe(1)
})

test('unplugging the charger while working is told once', async ($, on) => {
  const { seen, clock } = harness(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.session.state({ status: 'busy' })
  expect(seen.toasts).toEqual([])
  seen.source = 'Battery Power'
  await clock.advance(45_000)
  expect(seen.toasts.length).toBe(1)
  expect(seen.toasts[0]).toMatch(/unplugged/)
})
