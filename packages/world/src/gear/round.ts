// Rounding for gear's fractions. Internal to the gear rules: not exported from the package.

/** Fractions kept to two places, so that steps of 0.05 add up to what they should. */
export const tidy = (n: number): number => Math.round(n * 100) / 100;
