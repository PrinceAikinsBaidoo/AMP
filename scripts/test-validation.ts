/**
 * test-validation.ts
 * Offline checks for the validation fixes. No RPC, wallet or API key needed.
 * Run with: npm run test:validation
 *
 * Covers:
 *   - a plausible fabricated rate is caught by the independent reference check
 *   - a result naming a different payee than the claimant is rejected
 *   - the validator fails closed when its own reference read is not live
 *   - an honest result passes the deterministic layers
 *   - the AI layer fails closed (rejects) when the model call errors
 */

import { v4 as uuidv4 } from 'uuid'
import { TaskResult, RawRates } from '../src/core/types.js'
import { validateSanity } from '../src/validation/SanityValidator.js'
import { runFullValidation } from '../src/validation/ValidationOrchestrator.js'
import { validateSemantic } from '../src/validation/AIValidator.js'

const CLAIMANT = '0x1111111111111111111111111111111111111111'
const OTHER    = '0x2222222222222222222222222222222222222222'

const reference: RawRates = { aave: 5.2, compound: 3.9, source: 'live', timestamp: Date.now() }

function makeResult(overrides: Partial<TaskResult> = {}, aave = 5.2, compound = 3.9): TaskResult {
  const best = aave >= compound ? { protocol: 'aave', apy: aave } : { protocol: 'compound', apy: compound }
  return {
    taskId:    uuidv4(),
    workerId:  CLAIMANT,
    timestamp: Date.now(),
    protocols: [
      { name: 'aave',     supplyAPY: aave,     rawRate: '1' },
      { name: 'compound', supplyAPY: compound, rawRate: '1' },
    ],
    recommendation: {
      ...best,
      reasoning: 'Aave offers the higher supply APY of the two protocols queried, so it is the better choice for idle USDT right now.',
    },
    dataSource: 'live-sepolia',
    ...overrides,
  }
}

let failures = 0
function check(name: string, cond: boolean, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  if (!cond) failures++
}

async function main() {
  // 1. Honest result passes Layer 2.
  const honest = validateSanity(makeResult(), reference)
  check('honest result passes sanity + reference', honest.passed, honest.reason)

  // 2. Plausible fabrication: worker inflates Aave to 6.5% (real 5.2%). Internally
  //    consistent, within 0-200%, recommends the "best" protocol. Before the fix
  //    this passed Layer 2, because the reference was the worker's own numbers.
  const fake = validateSanity(makeResult({}, 6.5, 3.9), reference)
  check('plausible fake rate rejected', !fake.passed && fake.failedChecks.some(f => f.includes('independent read')), fake.reason)

  // 3. Reference read failed: fail closed.
  const noRef = validateSanity(makeResult(), { ...reference, source: 'fallback' })
  check('non-live reference fails closed', !noRef.passed, noRef.reason)

  // 4. Fallback data labelled as live.
  const mislabelled = makeResult()
  mislabelled.protocols[0].rawRate = 'fallback'
  const ml = validateSanity(mislabelled, reference)
  check('fallback data labelled live rejected', !ml.passed, ml.reason)

  // 5. Payee substitution: claimed by CLAIMANT, result names OTHER.
  const swapped = makeResult({ workerId: OTHER })
  const v1 = await runFullValidation(swapped, reference, { taskId: swapped.taskId, workerId: CLAIMANT })
  check('payee substitution rejected at Layer 1', v1.finalVerdict === 'REJECTED' && !v1.layer1.passed, v1.layer1.reason)

  // 6. Result for a different task.
  const wrongTask = makeResult()
  const v2 = await runFullValidation(wrongTask, reference, { taskId: uuidv4(), workerId: CLAIMANT })
  check('result for another task rejected', v2.finalVerdict === 'REJECTED' && !v2.layer1.passed, v2.layer1.reason)

  // 7. AI layer fails closed: with no API key the model call throws, which must
  //    become a rejection, not an exception that leaves escrow locked.
  delete process.env.ANTHROPIC_API_KEY
  const sem = await validateSemantic(makeResult(), reference)
  check('AI layer fails closed on model error', !sem.passed && sem.flags.includes('validator_error'), sem.reason)

  console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`)
  process.exit(failures === 0 ? 0 : 1)
}

main()
