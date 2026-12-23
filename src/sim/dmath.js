// Funções trigonométricas próprias.
// A especificação do JavaScript deixa Math.sin, Math.atan etc. livres para variar de um
// navegador para outro. Aqui só entram + - * / e sqrt, que o padrão IEEE 754 define bit a bit:
// a mesma sequência de comandos produz exatamente a mesma volta no Node, no Chrome ou no Safari.

export const PI = 3.141592653589793;
const TAU = 6.283185307179586;
const HALF = 1.5707963267948966;

export function wrap(a) {
  if (a >= -PI && a < PI) return a;
  return a - TAU * Math.floor((a + PI) / TAU);
}

export function sin(x) {
  x = wrap(x);
  if (x > HALF) x = PI - x;
  else if (x < -HALF) x = -PI - x;
  const q = x * x;
  return x * (1 + q * (-1 / 6 + q * (1 / 120 + q * (-1 / 5040 + q * (1 / 362880
    + q * (-1 / 39916800 + q * (1 / 6227020800 - q / 1307674368000)))))));
}

export function cos(x) {
  return sin(x + HALF);
}

export function atan(x) {
  const neg = x < 0;
  if (neg) x = -x;
  const inv = x > 1;
  if (inv) x = 1 / x;
  // Duas reduções de meio ângulo deixam o argumento abaixo de 0,2; a série converge rápido.
  x = x / (1 + Math.sqrt(1 + x * x));
  x = x / (1 + Math.sqrt(1 + x * x));
  const q = x * x;
  let r = 4 * x * (1 - q * (1 / 3 - q * (1 / 5 - q * (1 / 7 - q * (1 / 9 - q * (1 / 11 - q * (1 / 13 - q / 15)))))));
  if (inv) r = HALF - r;
  return neg ? -r : r;
}

export function atan2(y, x) {
  if (x > 0) return atan(y / x);
  if (x < 0) return y >= 0 ? atan(y / x) + PI : atan(y / x) - PI;
  return y > 0 ? HALF : y < 0 ? -HALF : 0;
}

export function exp(x) {
  if (x < -40) return 0;
  if (x > 40) x = 40;
  // e^x = (e^(x/1024))^1024
  const y = x / 1024;
  let r = 1 + y * (1 + y * (0.5 + y * (1 / 6 + y * (1 / 24 + y / 120))));
  for (let i = 0; i < 10; i++) r *= r;
  return r;
}

export function tanh(x) {
  if (x > 19) return 1;
  if (x < -19) return -1;
  const e = exp(2 * x);
  return (e - 1) / (e + 1);
}

export const pow = (a, b) => exp(b * log(a));

export function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

export function log(x) {
  let k = 0;
  while (x > 1.5) { x /= 2; k++; }
  while (x < 0.75) { x *= 2; k--; }
  const y = (x - 1) / (x + 1), q = y * y;
  return k * 0.6931471805599453 + 2 * y * (1 + q * (1 / 3 + q * (1 / 5 + q * (1 / 7 + q * (1 / 9 + q * (1 / 11 + q * (1 / 13 + q / 15)))))));
}
