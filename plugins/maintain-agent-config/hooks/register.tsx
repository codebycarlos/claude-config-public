import type { Register } from 'claude-code'
import { register as memoryGuard } from './memory-guard/register'
import { register as deployedConfigGuard } from './deployed-config-guard/register'
import { register as hookVsModWarn } from './hook-vs-mod-warn/register'
import { register as spendingContext } from './spending-context/register'

export const register: Register = (on, options) => {
  memoryGuard(on, options)
  deployedConfigGuard(on, options)
  hookVsModWarn(on, options)
  spendingContext(on, options)
}
