import type { Register } from 'claude-code'
import { rulesOf } from './matcher'

export const register: Register = on => {
  on('engine.create', async ($, e, next) => {
    const beneath = await next(e)
    return { ...beneath, rules: rulesOf(async (path: string) => String(await beneath.fs.read(path))) }
  })
}
