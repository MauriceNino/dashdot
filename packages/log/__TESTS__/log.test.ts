import { describe, expect, it } from 'vitest';
import {
  c,
  colorsEnabled,
  createLogger,
  formatBits,
  formatBytes,
  preferColors,
  silentLogger,
  table,
  visibleLength,
} from '../src';

const COLOR_ENV = ['FORCE_COLOR', 'NO_COLOR', 'NODE_DISABLE_COLORS'] as const;

/** Runs `fn` with the given environment variables, restoring them after */
const withEnv = (env: Partial<Record<string, string>>, fn: () => void) => {
  const saved = Object.fromEntries(COLOR_ENV.map((k) => [k, process.env[k]]));
  for (const key of COLOR_ENV) delete process.env[key];
  Object.assign(process.env, env);
  try {
    fn();
  } finally {
    for (const key of COLOR_ENV) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    preferColors();
  }
};

/** Captures what is written to console.log and console.error */
const capture = (fn: () => void) => {
  const out: string[] = [];
  const err: string[] = [];
  const { log, warn, error } = console;
  console.log = (text: string) => out.push(text);
  console.warn = (text: string) => err.push(text);
  console.error = (text: string) => err.push(text);
  try {
    fn();
  } finally {
    Object.assign(console, { log, warn, error });
  }
  return { out, err };
};

describe('Colors', () => {
  it('are disabled in tests', () => {
    expect(colorsEnabled()).to.equal(false);
    expect(c.red('text')).to.equal('text');
  });

  it('can be forced with FORCE_COLOR', () => {
    withEnv({ FORCE_COLOR: '1' }, () => {
      preferColors();
      expect(colorsEnabled()).to.equal(true);
      expect(c.red('text')).to.not.equal('text');
      expect(visibleLength(c.red('text'))).to.equal(4);
    });
  });

  it('are not enabled when the environment disables them', () => {
    for (const env of [
      { NO_COLOR: '1' },
      { NODE_DISABLE_COLORS: '1' },
      { FORCE_COLOR: '0' },
    ]) {
      withEnv(env, () => {
        preferColors();
        expect(colorsEnabled(), JSON.stringify(env)).to.equal(false);
      });
    }
  });
});

describe('Table', () => {
  it('aligns the columns', () => {
    expect(
      table([
        ['a', 'bb', 'c'],
        ['aaa', 'b', 'c'],
      ]),
    ).to.deep.equal(['a    bb  c', 'aaa  b   c']);
  });

  it('aligns styled text by its visible length', () => {
    withEnv({ FORCE_COLOR: '1' }, () => {
      preferColors();
      const lines = table([
        [c.red('a'), 'x'],
        ['aaa', 'x'],
      ]);
      expect(lines.map(visibleLength)).to.deep.equal([6, 6]);
    });
  });

  it('does not add trailing spaces for empty cells', () => {
    expect(table([['a', '']])).to.deep.equal(['a']);
  });
});

describe('Logger', () => {
  it('writes the scope and indents following lines', () => {
    const { out } = capture(() =>
      createLogger('storage').info('first\nsecond\n\nthird'),
    );
    expect(out).to.deep.equal([
      '• storage  first\n           second\n\n           third',
    ]);
  });

  it('writes warnings and errors to stderr', () => {
    const { out, err } = capture(() => {
      createLogger('config').warn('careful');
      createLogger('config').error('broken');
    });
    expect(out).to.deep.equal([]);
    expect(err).to.deep.equal(['▲ config   careful', '✖ config   broken']);
  });

  it('adds the stack trace of errors only to error messages', () => {
    const error = new Error('failed');
    const { err } = capture(() => {
      createLogger('server').warn('Warning:', error);
      createLogger('server').error('Error:', error);
    });
    expect(err[0]).to.equal('▲ server   Warning: failed');
    expect(err[1]).to.match(/^✖ server {3}Error: failed\n {13}at /);
  });

  it('can be silent', () => {
    const { out, err } = capture(() => {
      silentLogger.info('a');
      silentLogger.warn('b');
      silentLogger.error('c');
      silentLogger.details(['d']);
    });
    expect([...out, ...err]).to.deep.equal([]);
  });
});

describe('Units', () => {
  it('formats bytes with binary units', () => {
    expect(formatBytes(0)).to.equal('0 B');
    expect(formatBytes(1536)).to.equal('1.5 KiB');
    expect(formatBytes(4 * 1024 ** 4)).to.equal('4 TiB');
  });

  it('formats bits per second with decimal units', () => {
    expect(formatBits(999)).to.equal('999 bit/s');
    expect(formatBits(940_000_000)).to.equal('940 Mbit/s');
    expect(formatBits(2_500_000_000)).to.equal('2.5 Gbit/s');
  });
});
