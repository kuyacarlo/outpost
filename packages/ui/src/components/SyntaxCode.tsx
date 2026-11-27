import { useMemo } from "react";
import type { HTMLAttributes } from "react";
import styles from "./SyntaxCode.module.css";

export type SyntaxLang = "sql" | "python" | "r" | "markdown" | "text";

export interface SyntaxCodeProps extends HTMLAttributes<HTMLPreElement> {
  /** Source code string. */
  code: string;
  /** Language for highlighting. */
  lang?: SyntaxLang;
  /** Show a line-number gutter? Default false (notebook has none). */
  lineNumbers?: boolean;
}

type TokenType = "keyword" | "function" | "string" | "comment" | "number" | "plain";

interface Token {
  text: string;
  type: TokenType;
}

const KEYWORDS: Record<string, Set<string>> = {
  sql: new Set([
    "select", "from", "where", "group", "by", "order", "join", "on", "using", "as",
    "and", "or", "not", "in", "is", "null", "between", "like", "case", "when",
    "then", "else", "end", "distinct", "all", "having", "limit", "offset", "union",
    "insert", "into", "values", "update", "set", "delete", "create", "table",
    "with", "over", "partition", "asc", "desc", "inner", "left", "right", "full",
    "cross", "natural", "exists", "any", "some", "count", "sum", "avg", "min", "max",
  ]),
  python: new Set([
    "import", "from", "as", "def", "class", "return", "if", "elif", "else", "for",
    "while", "in", "not", "and", "or", "is", "None", "True", "False", "with",
    "try", "except", "finally", "raise", "lambda", "pass", "break", "continue",
    "yield", "async", "await", "global", "nonlocal", "del", "assert", "print",
  ]),
  r: new Set([
    "function", "if", "else", "for", "while", "in", "repeat", "break", "next",
    "return", "TRUE", "FALSE", "NULL", "NA", "NaN", "Inf", "library", "require",
    "source", "local", "assign", "df", "list", "c", "data", "new", "names",
    "dim", "nrow", "ncol", "length", "seq", "mean", "sd", "var", "min", "max",
    "sum", "head", "tail", "print", "cat", "paste", "paste0", "str", "as",
    "factor", "levels", "unique", "sort", "order", "which", "is.na", "na.omit",
    "subset", "transform", "apply", "sapply", "lapply", "tapply", "aggregate",
    "merge", "rbind", "cbind", "matrix", "array", "glm", "lm", "predict",
    "summary", "coef", "resid", "fitted", "anova", "plot", "hist", "boxplot",
    "lines", "points", "abline", "legend", "title", "xlab", "ylab", "main",
    "par", "layout", "text", "mtext", "axis", "grid", "table", "prop.table",
    "chisq.test", "t.test", "cor", "cov", "scale", "quantile", "median",
    "range", "diff", "cumsum", "cumprod", "rev", "any", "all", "some", "match",
    "pmatch", "grep", "gsub", "sub", "tolower", "toupper", "nchar", "substr",
    "format", "round", "floor", "ceiling", "trunc", "abs", "sqrt", "exp",
    "log", "log10", "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "pi",
    "runif", "rnorm", "sample", "set.seed", "setwd", "getwd", "list.files",
    "read.csv", "write.csv", "read.table", "write.table", "save", "load",
    "saveRDS", "readRDS", "install.packages", "update.packages",
    "available.packages", "packageVersion", "sessionInfo", "Sys.time",
    "Sys.Date", "date", "difftime", "as.Date", "as.POSIXct", "strptime",
    "seq.Date", "seq.POSIXt", "cut", "findInterval", "with", "within",
    "attach", "detach", "get", "exists", "ls", "rm", "gc", "options",
    "sink", "capture.output", "system.time", "proc.time", "microbenchmark",
    "benchmark", "Rprof", "debug", "trace", "browser", "recover", "tryCatch",
    "try", "suppressWarnings", "suppressMessages", "withCallingHandlers",
    "stop", "warning", "message", "sprintf", "formatC", "prettyNum", "signif",
  ]),
};

const FUNCTION_CALL = /[A-Za-z_][A-Za-z0-9_]*(?=\()/;
const STRING_RE = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g;
const COMMENT_RE = /(--[^\n]*|#[^\n]*|\/\/[^\n]*)/g;
const NUMBER_RE = /\b\d+(?:\.\d+)?\b/g;

function tokenizeLine(line: string, lang: SyntaxLang): Token[] {
  if (lang === "markdown" || lang === "text") {
    return [{ text: line, type: "plain" }];
  }
  const tokens: Token[] = [];
  let rest = line;
  let pos = 0;
  const push = (text: string, type: TokenType) => {
    if (text) tokens.push({ text, type });
  };

  while (rest.length > 0) {
    // comments
    const commentRe =
      lang === "sql" ? /^--[^\n]*/ : lang === "python" || lang === "r" ? /^#[^\n]*/ : null;
    const commentMatch = commentRe ? rest.match(commentRe) : null;
    if (commentMatch) {
      push(commentMatch[0], "comment");
      rest = rest.slice(commentMatch[0].length);
      pos += commentMatch[0].length;
      continue;
    }
    // strings
    const strMatch = rest.match(STRING_RE);
    if (strMatch && strMatch.index === 0) {
      push(strMatch[0], "string");
      rest = rest.slice(strMatch[0].length);
      pos += strMatch[0].length;
      continue;
    }
    // numbers
    const numMatch = rest.match(NUMBER_RE);
    if (numMatch && numMatch.index === 0) {
      push(numMatch[0], "number");
      rest = rest.slice(numMatch[0].length);
      pos += numMatch[0].length;
      continue;
    }
    // word: keyword or function call or plain
    const wordMatch = rest.match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (wordMatch) {
      const word = wordMatch[0];
      const lower = word.toLowerCase();
      const kw = KEYWORDS[lang];
      if (kw?.has(lower)) {
        push(word, "keyword");
      } else if (FUNCTION_CALL.test(rest.slice(word.length))) {
        push(word, "function");
      } else {
        push(word, "plain");
      }
      rest = rest.slice(word.length);
      pos += word.length;
      continue;
    }
    // fallthrough: take one char
    push(rest[0], "plain");
    rest = rest.slice(1);
    pos += 1;
  }
  return tokens;
}

function renderTokens(tokens: Token[], keyPrefix: string) {
  return tokens.map((tok, i) => {
    const cls = tok.type === "plain" ? "" : styles[tok.type];
    return cls ? (
      <span key={`${keyPrefix}-${i}`} className={cls}>
        {tok.text}
      </span>
    ) : (
      <span key={`${keyPrefix}-${i}`}>{tok.text}</span>
    );
  });
}

/** Lightweight syntax-highlighted code block for static cell display. */
export function SyntaxCode({ code, lang = "text", lineNumbers = false, className, ...rest }: SyntaxCodeProps) {
  const lines = useMemo(() => code.split("\n"), [code]);
  return (
    <pre className={[styles.pre, className].filter(Boolean).join(" ")} {...rest}>
      <code className={styles.code}>
        {lines.map((line, i) => (
          <div key={i} className={styles.line}>
            {lineNumbers ? <span className={styles.lineNo}>{i + 1}</span> : null}
            <span className={styles.lineText}>{renderTokens(tokenizeLine(line, lang), `${i}`)}</span>
          </div>
        ))}
      </code>
    </pre>
  );
}
