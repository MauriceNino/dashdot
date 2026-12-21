import { styleText } from 'node:util';

type Style = Parameters<typeof styleText>[0];

/**
 * Whether colors are enabled or disabled by the environment (`FORCE_COLOR`,
 * `NO_COLOR`, `NODE_DISABLE_COLORS`, or tests). `undefined` if it does not say.
 */
const colorsFromEnv = (): boolean | undefined => {
  const env = process.env;
  if (env.FORCE_COLOR !== undefined) return env.FORCE_COLOR !== '0';
  if (env.NO_COLOR !== undefined || env.NODE_DISABLE_COLORS !== undefined) {
    return false;
  }
  if (env.NODE_ENV === 'test') return false;
  return undefined;
};

/**
 * Whether the output is colored. By default only if it goes to a terminal,
 * so piped output (e.g. into a file or an issue) stays plain text.
 */
let colors = colorsFromEnv() ?? process.stdout.isTTY === true;

/**
 * Enables colors even without a terminal, unless the environment disables
 * them. Used for the server in Docker, which does not attach a TTY by
 * default, while `docker logs` (and most log viewers) show colors fine.
 */
export const preferColors = () => {
  colors = colorsFromEnv() ?? true;
};

/** Whether the output is currently colored */
export const colorsEnabled = () => colors;

const paint =
  (format: Style) =>
  (text: string | number): string =>
    colors
      ? styleText(format, String(text), { validateStream: false })
      : String(text);

/** Text styles, which are no-ops if colors are disabled */
export const c = {
  bold: paint('bold'),
  dim: paint('dim'),
  italic: paint('italic'),
  red: paint('red'),
  green: paint('green'),
  yellow: paint('yellow'),
  blue: paint('blue'),
  magenta: paint('magenta'),
  cyan: paint('cyan'),
  gray: paint('gray'),
  /** A value, like a path, device or number */
  value: paint('cyan'),
  /** A heading */
  heading: paint(['bold', 'magenta']),
};

// biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI escape codes
const ANSI = /\u001b\[[0-9;]*m/g;

/** The visible length of a (possibly styled) text */
export const visibleLength = (text: string) => text.replace(ANSI, '').length;

const padEnd = (text: string, length: number) =>
  text + ' '.repeat(Math.max(0, length - visibleLength(text)));

type Level = 'info' | 'success' | 'warn' | 'error';

/** The console method each level is written with (looked up on each write) */
const LEVELS: Record<
  Level,
  {
    symbol: string;
    style: (t: string) => string;
    method: 'log' | 'warn' | 'error';
  }
> = {
  info: { symbol: '•', style: c.blue, method: 'log' },
  success: { symbol: '✔', style: c.green, method: 'log' },
  warn: { symbol: '▲', style: c.yellow, method: 'warn' },
  error: { symbol: '✖', style: c.red, method: 'error' },
};

const SCOPE_WIDTH = 8;

/**
 * The width of the prefix (`✔ scope    `) of a log line. There is no
 * timestamp, as `docker logs --timestamps` adds one if needed.
 */
const PREFIX_WIDTH = 1 + 1 + SCOPE_WIDTH + 1;

/**
 * Formats an error with its message (which contains the output of a failed
 * command). The stack trace is only added for errors, as warnings are
 * expected problems.
 */
const formatError = (error: unknown, withStack: boolean): string => {
  if (!(error instanceof Error)) return String(error);
  const stack = error.stack
    ?.split('\n')
    .filter((line) => /^\s+at /.test(line))
    .map((line) => `  ${line.trim()}`)
    .join('\n');
  return [error.message.trim(), withStack && stack ? c.dim(stack) : undefined]
    .filter(Boolean)
    .join('\n');
};

const write = (level: Level, scope: string, parts: unknown[]) => {
  const { symbol, style, method } = LEVELS[level];
  flushSection();
  const message = parts
    .map((part) =>
      typeof part === 'string' ? part : formatError(part, level === 'error'),
    )
    .join(' ');
  const indent = ' '.repeat(PREFIX_WIDTH);
  const [first, ...rest] = message.split('\n');
  const coloredText =
    level === 'warn' || level === 'error' ? style(first ?? '') : first;

  console[method](
    [
      `${style(symbol)} ${c.gray(scope.padEnd(SCOPE_WIDTH))} ${coloredText}`,
      ...rest.map((line) => (line ? indent + line : '')),
    ].join('\n'),
  );
};

export type Logger = {
  info: (...parts: unknown[]) => void;
  success: (...parts: unknown[]) => void;
  warn: (...parts: unknown[]) => void;
  error: (...parts: unknown[]) => void;
  /** Lines below the last message, like a list or table */
  details: (lines: string[]) => void;
};

/**
 * Creates a logger for a part of the app (e.g. `config` or `storage`).
 * Messages can be multi-line, the following lines are indented.
 */
export const createLogger = (scope: string): Logger => ({
  info: (...parts) => write('info', scope, parts),
  success: (...parts) => write('success', scope, parts),
  warn: (...parts) => write('warn', scope, parts),
  error: (...parts) => write('error', scope, parts),
  details: (lines) => {
    if (lines.length === 0) return;
    flushSection();
    const indent = ' '.repeat(PREFIX_WIDTH);
    console.log(lines.map((line) => indent + line).join('\n'));
  },
});

/** A logger that discards all messages */
export const silentLogger: Logger = {
  info: () => {},
  success: () => {},
  warn: () => {},
  error: () => {},
  details: () => {},
};

/**
 * Formats rows as aligned columns. Styled texts are aligned by their visible
 * length.
 */
export const table = (rows: string[][], gap = 2): string[] => {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, i) => {
      widths[i] = Math.max(widths[i] ?? 0, visibleLength(cell));
    });
  }
  return rows.map((row) =>
    row
      .map((cell, i) =>
        i === row.length - 1 ? cell : padEnd(cell, (widths[i] ?? 0) + gap),
      )
      .join('')
      .trimEnd(),
  );
};

let pendingSection: string | undefined;

/**
 * A heading line, that separates the parts of the output. It is only
 * written once something is logged below it.
 */
export const section = (title: string) => {
  pendingSection = title;
};

const flushSection = () => {
  if (pendingSection === undefined) return;
  const line = '─'.repeat(Math.max(4, 60 - pendingSection.length));
  console.log(`\n${c.heading(pendingSection)} ${c.dim(line)}`);
  pendingSection = undefined;
};

/** Writes lines (e.g. below a section heading), indented by two spaces */
export const print = (lines: string[]) => {
  flushSection();
  console.log(lines.map((line) => (line ? `  ${line}` : '')).join('\n'));
};

/** The banner at the start of the output */
export const banner = (lines: string[]) => {
  console.log(
    [
      '',
      `  ${c.bold(c.magenta('Dashdot'))}  ${c.dim('a modern server dashboard')}`,
      ...lines.map((line) => `  ${line}`),
    ].join('\n'),
  );
};

/** Formats bytes with binary units (e.g. `1.5 GiB`) */
export const formatBytes = (bytes: number) => {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${Number(value.toFixed(1))} ${units[unit]}`;
};

/** Formats bits per second (e.g. `940 Mbit/s`) */
export const formatBits = (bits: number) => {
  const units = ['bit/s', 'kbit/s', 'Mbit/s', 'Gbit/s', 'Tbit/s'];
  let value = bits;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${Number(value.toFixed(1))} ${units[unit]}`;
};
