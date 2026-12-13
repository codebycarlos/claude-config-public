import type { Register } from 'claude-code'
import { domainGuard } from './domain-guard/mod'

export const register: Register = on => {
  domainGuard(on)
}
