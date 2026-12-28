// F24 addendum §8.3: decimal amounts without floating point. Rounding is half up (01 §6).

type Fraction = { units: bigint; scale: number };

const ten = (power: number): bigint => 10n ** BigInt(power);

function read(value: string): Fraction {
  const [whole = '0', fraction = ''] = value.split('.');
  return { units: BigInt(whole + fraction), scale: fraction.length };
}

/** `numerator / denominator` rounded half up to `decimals`, both non-negative. */
function divide(numerator: bigint, denominator: bigint, decimals: number): string {
  const scaled = (numerator * ten(decimals) * 2n + denominator) / (denominator * 2n);
  const digits = String(scaled).padStart(decimals + 1, '0');
  if (decimals === 0) return digits;
  return `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`;
}

export function round(amount: string, decimals: number): string {
  const { units, scale } = read(amount);
  return divide(units, ten(scale), decimals);
}

/** 100 + `percent`, as units over `ten(scale + 2)`. */
function factor(percent: string): Fraction {
  const rate = read(percent);
  return { units: 100n * ten(rate.scale) + rate.units, scale: rate.scale + 2 };
}

export function grossOf(net: string, percent: string, decimals: number): string {
  const a = read(net);
  const f = factor(percent);
  return divide(a.units * f.units, ten(a.scale + f.scale), decimals);
}

/** The amount without `percent` VAT, of one of the `quantity` units `gross` is the total of. */
export function netOf(gross: string, percent: string, decimals: number, quantity = 1): string {
  const a = read(gross);
  const f = factor(percent);
  return divide(a.units * ten(f.scale), f.units * ten(a.scale) * BigInt(quantity), decimals);
}

export const sameAmount = (left: string, right: string): boolean =>
  round(left, 4) === round(right, 4);
