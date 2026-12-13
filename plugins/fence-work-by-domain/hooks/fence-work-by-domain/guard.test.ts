import { expect, test } from 'claude-code/testing'
import { CASES, SPEC, TERMS } from './cases'
import { ROOT, fixtureIo, withRoot } from './fixture'
import { load, mcpWrite, pyDumps, splitlines, verdict } from './guard'

// The cases come from the Python domain guard test, one per verdict (true means the call gets a
// warning), so the mod answers as the command hook did. `@ROOT@` in a case is the in-memory fixture folder.
const spec = JSON.parse(withRoot(JSON.stringify(SPEC)))

for (const c of CASES) {
  test(c.name, async () => {
    const io = fixtureIo()
    const domain = await load(io, { ...spec, terms: TERMS[c.block] })
    const input = JSON.parse(withRoot(JSON.stringify(c.input)))
    const got = await verdict(domain, io, { tool: c.tool, input, start: withRoot(c.start), cwd: withRoot(c.cwd) })
    expect(got).toBe(c.expected)
  })
}

test('a tool name is a write unless its first known verb reads', () => {
  expect(mcpWrite('save_issue')).toBe(true)
  expect(mcpWrite('getJiraIssue')).toBe(false)
  expect(mcpWrite('complete_authentication')).toBe(false)
})

test('the text a file tool carries is dumped as Python dumps it', () => {
  expect(pyDumps({ content: 'é', edits: [{ a: 'x' }] })).toBe('{"content": "\\u00e9", "edits": [{"a": "x"}]}')
})

test('splitlines drops the final empty line', () => {
  expect(splitlines('a\nb\n')).toEqual(['a', 'b'])
})

// A folder both owned and listed neutral is neutral: the domain's terms stay out of it.
test('a folder claimed as owned and as neutral keeps the domain terms out', async () => {
  const io = fixtureIo()
  const domain = await load(io, { ...spec, neutral_folders: [`${ROOT}/acme/shared`], terms: ['\\bacme\\b'] })
  const payload = (content: string) => ({ tool: 'Write', input: { file_path: `${ROOT}/acme/shared/a.md`, content }, start: `${ROOT}/acme`, cwd: `${ROOT}/acme` })
  expect(await verdict(domain, io, payload('hello'))).toBe(false)
  expect(await verdict(domain, io, payload('acme'))).toBe(true)
})
