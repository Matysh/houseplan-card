/** Diagnostics compare compiled builds on both sides of the physical API change. */
export function diagnosticPhysicalArgs(input) {
  const positive = value => Number.isFinite(value) && value > 0;
  if (!positive(input.wallKeyPitch) || !positive(input.coordScale))
    throw new Error('Invalid diagnostic coordinate projection');
  if (Object.hasOwn(input, 'unitsPerCm')) {
    if (!positive(input.unitsPerCm)) throw new Error('Invalid diagnostic physical projection');
    return [input.wallKeyPitch, input.unitsPerCm, input.coordScale];
  }
  // Pre-#1849 builds accept two separate source arguments, not a ratio.
  if (!positive(input.cellCm) || !positive(input.gridPitch))
    throw new Error('Invalid historical diagnostic coordinate projection');
  return [input.wallKeyPitch, input.cellCm, input.gridPitch, input.coordScale];
}
