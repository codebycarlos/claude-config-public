import type { Register } from 'claude-code'
import { domainGuard } from './fence-work-by-domain/mod'

export const register: Register = on => {
  domainGuard(on)
}
