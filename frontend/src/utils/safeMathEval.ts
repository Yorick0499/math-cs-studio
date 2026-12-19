/**
 * Safe recursive-descent math evaluator for the live Mafs plotter.
 * Supports +, -, *, /, ^, (), implicit multiplication (e.g. 2x, a*sin(bx)),
 * variables (x, a, b, c), constants (pi, e), and standard functions.
 * Never invokes eval() or new Function().
 */

export interface PlotParams {
  a: number;
  b: number;
  c: number;
}

type Token =
  | { type: "num"; value: number }
  | { type: "id"; value: string }
  | { type: "op"; value: string };

const FUNCTIONS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  tg: Math.tan,
  abs: Math.abs,
  sqrt: Math.sqrt,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
};

function tokenize(input: string): Token[] {
  const cleaned = input
    .replace(/\\cdot|\\times/g, "*")
    .replace(/\\pi/g, "pi")
    .replace(/\\(sin|cos|tan|sqrt|ln|log|exp|abs)/g, "$1")
    .replace(/\{/g, "(")
    .replace(/\}/g, ")");

  const tokens: Token[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = "";
      while (i < cleaned.length && /[0-9.]/.test(cleaned[i])) {
        numStr += cleaned[i];
        i += 1;
      }
      const value = Number(numStr);
      if (Number.isNaN(value)) {
        throw new Error(`Niepoprawna liczba: ${numStr}`);
      }
      tokens.push({ type: "num", value });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let id = "";
      while (i < cleaned.length && /[a-zA-Z]/.test(cleaned[i])) {
        id += cleaned[i];
        i += 1;
      }
      tokens.push({ type: "id", value: id.toLowerCase() });
      continue;
    }
    if ("+-*/^()".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }
    throw new Error(`Nieobsługiwany znak: ${ch}`);
  }

  // Insert implicit multiplication tokens (e.g. 2x -> 2*x, )x -> )*x, 2(x+1) -> 2*(x+1))
  const out: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx += 1) {
    const cur = tokens[idx];
    const prev = out[out.length - 1];
    if (prev) {
      const prevIsVal =
        prev.type === "num" ||
        (prev.type === "id" && !(prev.value in FUNCTIONS)) ||
        (prev.type === "op" && prev.value === ")");
      const curStartsFactor =
        cur.type === "id" || cur.type === "num" || (cur.type === "op" && cur.value === "(");
      if (prevIsVal && curStartsFactor) {
        out.push({ type: "op", value: "*" });
      }
    }
    out.push(cur);
  }
  return out;
}

export function compilePlotFunction(
  expr: string,
): { fn: ((x: number, params: PlotParams) => number) | null; error: string | null } {
  if (!expr.trim()) {
    return { fn: null, error: "Wpisz wzór funkcji zmiennej x." };
  }
  try {
    const tokens = tokenize(expr);

    const evaluateWith = (x: number, params: PlotParams): number => {
      let pos = 0;

      const peek = () => tokens[pos];
      const consume = () => tokens[pos++];

      const parseExpr = (): number => {
        let left = parseTerm();
        while (peek()?.type === "op" && (peek()?.value === "+" || peek()?.value === "-")) {
          const op = consume().value;
          const right = parseTerm();
          left = op === "+" ? left + right : left - right;
        }
        return left;
      };

      const parseTerm = (): number => {
        let left = parsePower();
        while (peek()?.type === "op" && (peek()?.value === "*" || peek()?.value === "/")) {
          const op = consume().value;
          const right = parsePower();
          left = op === "*" ? left * right : left / right;
        }
        return left;
      };

      const parsePower = (): number => {
        const base = parseUnary();
        if (peek()?.type === "op" && peek()?.value === "^") {
          consume();
          const exp = parsePower();
          return Math.pow(base, exp);
        }
        return base;
      };

      const parseUnary = (): number => {
        if (peek()?.type === "op" && peek()?.value === "-") {
          consume();
          return -parseUnary();
        }
        if (peek()?.type === "op" && peek()?.value === "+") {
          consume();
          return parseUnary();
        }
        return parsePrimary();
      };

      const parsePrimary = (): number => {
        const tok = peek();
        if (!tok) {
          throw new Error("Nieoczekiwany koniec wyrażenia.");
        }
        if (tok.type === "num") {
          consume();
          return tok.value;
        }
        if (tok.type === "op" && tok.value === "(") {
          consume();
          const val = parseExpr();
          const closing = consume();
          if (!closing || closing.type !== "op" || closing.value !== ")") {
            throw new Error("Brak nawiasu zamykającego ')'.");
          }
          return val;
        }
        if (tok.type === "id") {
          consume();
          if (tok.value in FUNCTIONS) {
            const fn = FUNCTIONS[tok.value];
            if (peek()?.type === "op" && peek()?.value === "(") {
              consume();
              const arg = parseExpr();
              const closing = consume();
              if (!closing || closing.type !== "op" || closing.value !== ")") {
                throw new Error(`Brak ')' po argumencie funkcji ${tok.value}.`);
              }
              return fn(arg);
            }
            return fn(parseUnary());
          }
          if (tok.value === "x") return x;
          if (tok.value === "a") return params.a;
          if (tok.value === "b") return params.b;
          if (tok.value === "c") return params.c;
          if (tok.value === "pi") return Math.PI;
          if (tok.value === "e") return Math.E;
          throw new Error(`Nieznany symbol: ${tok.value}`);
        }
        throw new Error(`Nieoczekiwany token: ${String(tok.value)}`);
      };

      const result = parseExpr();
      if (pos < tokens.length) {
        throw new Error("Niespodziewane znaki na końcu wzoru.");
      }
      return result;
    };

    // Smoke-test evaluation on x=1 to catch syntax errors eagerly
    evaluateWith(1, { a: 1, b: 1, c: 0 });
    return { fn: evaluateWith, error: null };
  } catch (err) {
    return {
      fn: null,
      error: err instanceof Error ? err.message : "Niepoprawny wzór funkcji.",
    };
  }
}
