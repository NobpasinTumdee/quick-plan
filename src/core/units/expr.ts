/**
 * Safe arithmetic expression parser for length input (no eval).
 * Grammar:
 *   expr   := term (('+'|'-') term)*
 *   term   := unary (('*'|'/'|'×'|'x') unary)*
 *   unary  := ('-'|'+') unary | atom
 *   atom   := number unit? compound? | '(' expr ')'
 *   unit   := 'mm' | 'cm' | 'm'
 *   compound := digits   (only after 'm': "3m50" = 3 m + 50 cm)
 * Values carry a flag telling whether they have a length unit; unitless values are resolved by the caller.
 */

export interface QValue {
  /** value in mm if `len`, otherwise a plain number */
  v: number;
  len: boolean;
}

export type UnitlessResolver = (v: number) => number;

export class ExprError extends Error {}

const UNIT_MM: Record<string, number> = { mm: 1, cm: 10, m: 1000 };

export function evaluateLengthExpr(src: string, resolveUnitless: UnitlessResolver): number {
  const s = src.replace(/,/g, '').trim().toLowerCase();
  if (!s) throw new ExprError('empty');
  let i = 0;

  const peek = () => s[i];
  const skipWs = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const toLen = (q: QValue): number => (q.len ? q.v : resolveUnitless(q.v));

  function parseNumber(): number {
    skipWs();
    const m = /^(\d+(?:\.\d*)?|\.\d+)/.exec(s.slice(i));
    if (!m) throw new ExprError(`number expected at ${i}`);
    i += m[0].length;
    return parseFloat(m[0]);
  }

  function parseAtom(): QValue {
    skipWs();
    if (peek() === '(') {
      i++;
      const v = parseExpr();
      skipWs();
      if (peek() !== ')') throw new ExprError('")" expected');
      i++;
      return v;
    }
    const n = parseNumber();
    skipWs();
    const um = /^(mm|cm|m)(?![a-z])/.exec(s.slice(i));
    if (um) {
      i += um[1].length;
      let v = n * UNIT_MM[um[1]];
      if (um[1] === 'm') {
        // compound "3m50" → 3 m + 50 cm
        const cm = /^(\d+(?:\.\d*)?)(?![\d.]|\s*(mm|cm|m)(?![a-z]))/.exec(s.slice(i));
        if (cm) {
          i += cm[1].length;
          const digits = cm[1].split('.')[0];
          // "3m5" means 3.5 m, "3m50" means 3.50 m, "3m505" = 3.505 m
          const frac = parseFloat('0.' + digits.padEnd(2, '0').replace('.', ''));
          v += frac * 1000;
        } else if (/^\s*\d/.test(s.slice(i))) {
          // juxtaposed length "3m 50cm" → sum
          const next = parseAtom();
          if (!next.len) throw new ExprError('unit expected');
          v += next.v;
        }
      }
      return { v, len: true };
    }
    return { v: n, len: false };
  }

  function parseUnary(): QValue {
    skipWs();
    if (peek() === '-') {
      i++;
      const q = parseUnary();
      return { v: -q.v, len: q.len };
    }
    if (peek() === '+') {
      i++;
      return parseUnary();
    }
    return parseAtom();
  }

  function parseTerm(): QValue {
    let left = parseUnary();
    for (;;) {
      skipWs();
      const c = peek();
      if (c === '*' || c === '×' || c === 'x') {
        i++;
        const right = parseUnary();
        if (left.len && right.len) throw new ExprError('length × length');
        left = { v: left.v * right.v, len: left.len || right.len };
      } else if (c === '/' || c === '÷') {
        i++;
        const right = parseUnary();
        if (right.v === 0) throw new ExprError('division by zero');
        if (right.len && !left.len) throw new ExprError('number / length');
        if (right.len && left.len) {
          left = { v: left.v / right.v, len: false };
        } else {
          left = { v: left.v / right.v, len: left.len };
        }
      } else return left;
    }
  }

  function parseExpr(): QValue {
    let left = parseTerm();
    for (;;) {
      skipWs();
      const c = peek();
      if (c === '+' || c === '-') {
        i++;
        const right = parseTerm();
        if (left.len || right.len) {
          const a = toLen(left);
          const b = toLen(right);
          left = { v: c === '+' ? a + b : a - b, len: true };
        } else {
          left = { v: c === '+' ? left.v + right.v : left.v - right.v, len: false };
        }
      } else return left;
    }
  }

  const result = parseExpr();
  skipWs();
  if (i < s.length) throw new ExprError(`unexpected "${s[i]}" at ${i}`);
  const mm = toLen(result);
  if (!Number.isFinite(mm)) throw new ExprError('not finite');
  return mm;
}

/** Safe evaluation of a plain numeric expression with named variables (used by custom furniture templates). */
export function evaluateNumberExpr(src: string, vars: Record<string, number> = {}): number {
  const s = src.trim();
  let i = 0;
  const skipWs = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  function atom(): number {
    skipWs();
    const c = s[i];
    if (c === '(') {
      i++;
      const v = expr();
      skipWs();
      if (s[i] !== ')') throw new ExprError('")" expected');
      i++;
      return v;
    }
    if (c === '-') {
      i++;
      return -atom();
    }
    if (c === '+') {
      i++;
      return atom();
    }
    const num = /^(\d+(?:\.\d*)?|\.\d+)/.exec(s.slice(i));
    if (num) {
      i += num[0].length;
      return parseFloat(num[0]);
    }
    const id = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(s.slice(i));
    if (id) {
      i += id[0].length;
      const name = id[0];
      skipWs();
      if (s[i] === '(') {
        // functions: min, max, round, floor, ceil, abs
        i++;
        const args: number[] = [expr()];
        skipWs();
        while (s[i] === ',') {
          i++;
          args.push(expr());
          skipWs();
        }
        if (s[i] !== ')') throw new ExprError('")" expected');
        i++;
        switch (name) {
          case 'min':
            return Math.min(...args);
          case 'max':
            return Math.max(...args);
          case 'round':
            return Math.round(args[0]);
          case 'floor':
            return Math.floor(args[0]);
          case 'ceil':
            return Math.ceil(args[0]);
          case 'abs':
            return Math.abs(args[0]);
          default:
            throw new ExprError(`unknown function ${name}`);
        }
      }
      if (!Object.prototype.hasOwnProperty.call(vars, name)) throw new ExprError(`unknown variable ${name}`);
      return vars[name];
    }
    throw new ExprError(`unexpected "${c ?? 'end'}"`);
  }
  function term(): number {
    let v = atom();
    for (;;) {
      skipWs();
      if (s[i] === '*') {
        i++;
        v *= atom();
      } else if (s[i] === '/') {
        i++;
        const d = atom();
        if (d === 0) throw new ExprError('division by zero');
        v /= d;
      } else return v;
    }
  }
  function expr(): number {
    let v = term();
    for (;;) {
      skipWs();
      if (s[i] === '+') {
        i++;
        v += term();
      } else if (s[i] === '-') {
        i++;
        v -= term();
      } else return v;
    }
  }
  if (!s) throw new ExprError('empty');
  const v = expr();
  skipWs();
  if (i < s.length) throw new ExprError(`unexpected "${s[i]}"`);
  return v;
}
