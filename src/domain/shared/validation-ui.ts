export interface BoundedNumberValidation {
  valid: boolean;
  parsed: number | null;
  clampedValue: number;
  warning: string | null;
}

/**
 * Explicitly validates numeric form inputs with zero silent clamping:
 * returns an inline error string whenever the typed value is NaN, <= 0, or outside [min, max].
 */
export function parseBoundedNumber(
  raw: string,
  min: number,
  max: number,
  label: string,
  unit = ''
): BoundedNumberValidation {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      parsed: null,
      clampedValue: min,
      warning: `${label} is required (${min}${unit}–${max.toLocaleString('en-US')}${unit}).`,
    };
  }

  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return {
      valid: false,
      parsed: null,
      clampedValue: min,
      warning: `${label} must be a finite number (${min}${unit}–${max.toLocaleString('en-US')}${unit}).`,
    };
  }

  if (num < min) {
    return {
      valid: false,
      parsed: num,
      clampedValue: min,
      warning: `${label} cannot be below ${min}${unit}. Simulation holds safe minimum ${min}${unit} until corrected.`,
    };
  }

  if (num > max) {
    return {
      valid: false,
      parsed: num,
      clampedValue: max,
      warning: `${label} exceeds ceiling ${max.toLocaleString('en-US')}${unit}. Capped safely at ${max.toLocaleString('en-US')}${unit}.`,
    };
  }

  return { valid: true, parsed: num, clampedValue: num, warning: null };
}
