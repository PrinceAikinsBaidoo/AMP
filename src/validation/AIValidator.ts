/**
 * AIValidator.ts — Layer 3
 * Claude semantic validation of the worker's TaskResult.
 * Checks consistency, soundness, and integrity beyond what rules can catch.
 */

import { TaskResult, RawRates } from '../core/types.js'
import { getValidatorVerdict } from '../ai/ClaudeClient.js'

export async function validateSemantic(
  result: TaskResult,
  rawRates: RawRates
): Promise<{ passed: boolean; reason: string; flags: string[] }> {
  // Fail closed: an unparseable or failed model call must reject (and refund),
  // never crash the validator and leave the escrow locked.
  try {
    const verdict = await getValidatorVerdict(result, rawRates)
    const ok = verdict?.verdict === 'APPROVED'
    return {
      passed: ok,
      reason: typeof verdict?.reason === 'string' ? verdict.reason : 'No reason given',
      flags:  Array.isArray(verdict?.flags) ? verdict.flags : [],
    }
  } catch (err: any) {
    return {
      passed: false,
      reason: `Semantic validation failed closed: ${err?.message ?? String(err)}`,
      flags:  ['validator_error'],
    }
  }
}
