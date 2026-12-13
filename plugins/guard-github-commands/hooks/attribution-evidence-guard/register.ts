import type { Register } from 'claude-code'
import { DEFAULT_PEOPLE, followUp, mapNames, unbacked } from './logic'

export const register: Register = on => {
  let answeringFollowUp = false
  let people: Set<string> | undefined

  on('turn.complete', { reason: 'answer' }, async ($, e, next) => {
    const out = await next(e)
    const isMainAnswer = e.agentId === undefined && e.reason === 'answer'
    if (!isMainAnswer) {
      return out
    }
    if (answeringFollowUp) {
      answeringFollowUp = false
      return out
    }
    if (!e.answer.trim()) {
      return out
    }
    people ??= await loadPeople($)
    const misses = unbacked(e.answer, people)
    if (misses.length) {
      answeringFollowUp = true
      $.prompt.submit({ text: followUp(misses[0]) }).catch(() => undefined)
    }
    return out
  }).catch(($, e, next) => next(e))
}

async function loadPeople($: any): Promise<Set<string>> {
  const found = new Set(DEFAULT_PEOPLE)
  const listed = ((await $.env.get('CLAUDE_ATTRIBUTION_PEOPLE').catch(() => undefined)) as string | undefined) ?? ''
  for (const name of listed.split(',')) {
    if (name.trim()) found.add(name.trim())
  }
  const home = ((await $.env.get('HOME').catch(() => undefined)) as string | undefined) ?? ''
  const file = ((await $.env.get('CLAUDE_ATTRIBUTION_MAP').catch(() => undefined)) as string | undefined) ?? ''
  const map = file.replace(/^~(?=\/)/, home)
  if (map) {
    try {
      for (const name of mapNames(await $.fs.read(map))) found.add(name)
    } catch {}
  }
  return found
}
