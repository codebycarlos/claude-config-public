import { expect, test } from 'claude-code/testing'
import { rulesOf } from './matcher'

test('the noun carries the five calls consumers use', () => {
  expect(Object.keys(rulesOf(async () => '')).sort()).toEqual(['diffFiles', 'discover', 'loadPack', 'match', 'unread'])
})
