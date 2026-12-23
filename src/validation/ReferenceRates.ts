/**
 * ReferenceRates.ts
 * Agent C's own, independent read of the protocol rates.
 *
 * The validator must never judge a worker's numbers against those same numbers.
 * It reads the rates directly from the same on-chain adapters the worker's tools
 * use, at validation time, so a worker that fabricates plausible values (not just
 * absurd ones) is caught.
 */

import { RawRates } from '../core/types.js'
import { getAaveUSDTRate } from '../defi/AaveAdapter.js'
import { getCompoundRate } from '../defi/CompoundAdapter.js'

export async function fetchReferenceRates(): Promise<RawRates> {
  const [aave, compound] = await Promise.all([getAaveUSDTRate(), getCompoundRate()])
  return {
    aave:      aave.apy,
    compound:  compound.apy,
    source:    aave.source === 'live' && compound.source === 'live' ? 'live' : 'fallback',
    timestamp: Date.now(),
  }
}
