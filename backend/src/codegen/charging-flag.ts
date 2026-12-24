/**
 * Builds and build fixes always cost credits. There is deliberately no environment switch: build access
 * is open to everyone, so turning charging off would let anyone build at our expense.
 */
export function isChargingEnabled(_env: NodeJS.ProcessEnv = process.env): boolean {
  return true;
}
