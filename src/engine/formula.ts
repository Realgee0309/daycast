/**
 * Safe formula language. Parses to an AST and evaluates it.
 * User text is never passed to eval, Function, or a template engine.
 */

export type Expr =
  | { t: "num"; v: number }
  | { t: "id"; name: string }
  | { t: "un"; op: "-"; x: Expr }
  | { t: "bin"; op: "+" | "-" | "*" | "/" | "^" | ">" | "<" | ">=" | "<=" | "=="; l: Expr; r: Expr }
  | { t: "call"; name: string; args: Expr[] };

const FUNCS: Record<string, number> = {
  min: -1,
  max: -1,
  abs: 1,
  sqrt: 1,
  round: 1,
  floor: 1,
  ceil: 1,
  log: 1,
  exp: 1,
  if: 3,
};

export class FormulaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FormulaError";
  }
}

export function parseFormula(source: string): Expr {
  if (source.length > 500) throw new FormulaError("That formula is too long.");
  const tokens = tokenize(source);
  const parser = new Parser(tokens);
  const expr = parser.parseExpr();
  parser.expectEnd();
  return expr;
}

export function formulaIds(expr: Expr, into = new Set<string>()): Set<string> {
  switch (expr.t) {
    case "num":
      return into;
    case "id":
      into.add(expr.name);
      return into;
    case "un":
      return formulaIds(expr.x, into);
    case "bin":
      formulaIds(expr.l, into);
      formulaIds(expr.r, into);
      return into;
    case "call":
      for (const arg of expr.args) formulaIds(arg, into);
      return into;
  }
}

export function evalFormula(expr: Expr, scope: Record<string, number>): number {
  switch (expr.t) {
    case "num":
      return expr.v;
    case "id": {
      if (!(expr.name in scope)) throw new FormulaError(`Unknown name "${expr.name}".`);
      const v = scope[expr.name];
      if (!Number.isFinite(v)) throw new FormulaError(`"${expr.name}" is not a finite number.`);
      return v;
    }
    case "un":
      return -evalFormula(expr.x, scope);
    case "bin": {
      const l = evalFormula(expr.l, scope);
      const r = evalFormula(expr.r, scope);
      switch (expr.op) {
        case "+":
          return l + r;
        case "-":
          return l - r;
        case "*":
          return l * r;
        case "/":
          if (r === 0) throw new FormulaError("Division by zero.");
          return l / r;
        case "^":
          return Math.pow(l, r);
        case ">":
          return l > r ? 1 : 0;
        case "<":
          return l < r ? 1 : 0;
        case ">=":
          return l >= r ? 1 : 0;
        case "<=":
          return l <= r ? 1 : 0;
        case "==":
          return l === r ? 1 : 0;
      }
      break;
    }
    case "call": {
      const args = expr.args.map((a) => evalFormula(a, scope));
      switch (expr.name) {
        case "min":
          return Math.min(...args);
        case "max":
          return Math.max(...args);
        case "abs":
          return Math.abs(args[0]);
        case "sqrt":
          if (args[0] < 0) throw new FormulaError("Square root of a negative number.");
          return Math.sqrt(args[0]);
        case "round":
          return Math.round(args[0]);
        case "floor":
          return Math.floor(args[0]);
        case "ceil":
          return Math.ceil(args[0]);
        case "log":
          if (args[0] <= 0) throw new FormulaError("Log needs a positive number.");
          return Math.log(args[0]);
        case "exp":
          return Math.exp(args[0]);
        case "if":
          return args[0] !== 0 ? args[1] : args[2];
        default:
          throw new FormulaError(`Unknown function "${expr.name}".`);
      }
    }
  }
  throw new FormulaError("Could not evaluate that formula.");
}

type Tok =
  | { k: "num"; v: number }
  | { k: "id"; v: string }
  | { k: "op"; v: string }
  | { k: "lp" }
  | { k: "rp" }
  | { k: "comma" };

function tokenize(source: string): Tok[] {
  const tokens: Tok[] = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      i++;
      continue;
    }
    if ((c >= "0" && c <= "9") || (c === "." && source[i + 1] >= "0" && source[i + 1] <= "9")) {
      let j = i;
      while (j < source.length && ((source[j] >= "0" && source[j] <= "9") || source[j] === ".")) j++;
      const raw = source.slice(i, j);
      const v = Number(raw);
      if (!Number.isFinite(v)) throw new FormulaError(`Bad number "${raw}".`);
      tokens.push({ k: "num", v });
      i = j;
      continue;
    }
    if ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_") {
      let j = i + 1;
      while (j < source.length && /[A-Za-z0-9_.]/.test(source[j])) j++;
      tokens.push({ k: "id", v: source.slice(i, j) });
      i = j;
      continue;
    }
    if (c === "(") {
      tokens.push({ k: "lp" });
      i++;
      continue;
    }
    if (c === ")") {
      tokens.push({ k: "rp" });
      i++;
      continue;
    }
    if (c === ",") {
      tokens.push({ k: "comma" });
      i++;
      continue;
    }
    const two = source.slice(i, i + 2);
    if (two === ">=" || two === "<=" || two === "==") {
      tokens.push({ k: "op", v: two });
      i += 2;
      continue;
    }
    if ("+-*/^<>".includes(c)) {
      tokens.push({ k: "op", v: c });
      i++;
      continue;
    }
    throw new FormulaError(`Unexpected character "${c}".`);
  }
  return tokens;
}

class Parser {
  private i = 0;
  constructor(private tokens: Tok[]) {}

  parseExpr(): Expr {
    return this.parseCompare();
  }

  expectEnd() {
    if (this.i !== this.tokens.length) throw new FormulaError("Unexpected extra input in the formula.");
  }

  private parseCompare(): Expr {
    let left = this.parseSum();
    const tok = this.tokens[this.i];
    if (tok && tok.k === "op" && [">", "<", ">=", "<=", "=="].includes(tok.v)) {
      this.i++;
      const right = this.parseSum();
      left = { t: "bin", op: tok.v as ">", l: left, r: right };
    }
    return left;
  }

  private parseSum(): Expr {
    let left = this.parseProduct();
    while (this.isOp("+") || this.isOp("-")) {
      const op = (this.tokens[this.i] as { k: "op"; v: string }).v as "+" | "-";
      this.i++;
      left = { t: "bin", op, l: left, r: this.parseProduct() };
    }
    return left;
  }

  private parseProduct(): Expr {
    let left = this.parsePower();
    while (this.isOp("*") || this.isOp("/")) {
      const op = (this.tokens[this.i] as { k: "op"; v: string }).v as "*" | "/";
      this.i++;
      left = { t: "bin", op, l: left, r: this.parsePower() };
    }
    return left;
  }

  private parsePower(): Expr {
    const left = this.parseUnary();
    if (this.isOp("^")) {
      this.i++;
      return { t: "bin", op: "^", l: left, r: this.parsePower() };
    }
    return left;
  }

  private parseUnary(): Expr {
    if (this.isOp("-")) {
      this.i++;
      return { t: "un", op: "-", x: this.parseUnary() };
    }
    if (this.isOp("+")) {
      this.i++;
      return this.parseUnary();
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expr {
    const tok = this.tokens[this.i];
    if (!tok) throw new FormulaError("The formula ended too soon.");
    if (tok.k === "num") {
      this.i++;
      return { t: "num", v: tok.v };
    }
    if (tok.k === "id") {
      this.i++;
      if (this.tokens[this.i]?.k === "lp") {
        const arity = FUNCS[tok.v];
        if (arity == null) throw new FormulaError(`Unknown function "${tok.v}".`);
        this.i++;
        const args: Expr[] = [];
        if (this.tokens[this.i]?.k !== "rp") {
          args.push(this.parseExpr());
          while (this.tokens[this.i]?.k === "comma") {
            this.i++;
            args.push(this.parseExpr());
          }
        }
        if (this.tokens[this.i]?.k !== "rp") throw new FormulaError("Missing closing parenthesis.");
        this.i++;
        if (arity === -1) {
          if (args.length < 1) throw new FormulaError(`${tok.v} needs at least one value.`);
        } else if (args.length !== arity) {
          throw new FormulaError(`${tok.v} needs ${arity} value${arity === 1 ? "" : "s"}.`);
        }
        return { t: "call", name: tok.v, args };
      }
      return { t: "id", name: tok.v };
    }
    if (tok.k === "lp") {
      this.i++;
      const inner = this.parseExpr();
      if (this.tokens[this.i]?.k !== "rp") throw new FormulaError("Missing closing parenthesis.");
      this.i++;
      return inner;
    }
    throw new FormulaError("Expected a number, a name, or a parenthesis.");
  }

  private isOp(op: string): boolean {
    const tok = this.tokens[this.i];
    return !!tok && tok.k === "op" && tok.v === op;
  }
}
