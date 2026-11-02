import type { PlanEngine } from './product-types';

const ACCOUNT_ENGINE_PREFIX = 'autopilot-plan-engine-v1:';

export function readAccountPlanEngine(owner: string): PlanEngine | null {
  try {
    const value = localStorage.getItem(ACCOUNT_ENGINE_PREFIX + encodeURIComponent(owner));
    return value === 'ai' || value === 'curated' ? value : null;
  } catch {
    return null;
  }
}

export function writeAccountPlanEngine(owner: string, engine: PlanEngine): boolean {
  try {
    localStorage.setItem(ACCOUNT_ENGINE_PREFIX + encodeURIComponent(owner), engine);
    return true;
  } catch {
    return false;
  }
}
