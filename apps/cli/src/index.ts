import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { arch, machine, platform, release, type, version } from 'node:os';
import { promisify } from 'node:util';
import {
  fsSize,
  HOST_NAMESPACES,
  HOST_PROC,
  HOST_ROOT,
  RUNTIME,
  setupHostCommands,
  usesHostNetwork,
} from '@dashdot/host';
import { banner, c, print, section, silentLogger } from '@dashdot/log';
import * as si from 'systeminformation';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { getConfigSummary } from './config';
import { REDACTED, toRedactedJson } from './redact';

const execFileP = promisify(execFile);

/** How the CLI is called: with the script of the Docker image, or with yarn */
const CLI = RUNTIME.running_in_docker ? 'cli' : 'yarn cli';

/** Runs a program (without a shell), returns its output or `undefined` */
const run = async (file: string, args: string[]) => {
  return execFileP(file, args)
    .then(({ stdout }) => stdout.trim())
    .catch(() => undefined);
};

/** The yarn version, from the user agent yarn sets for its scripts */
const getYarnVersion = async () => {
  return (
    process.env.npm_config_user_agent?.match(/\byarn\/(\S+)/)?.[1] ??
    run('yarn', ['--version'])
  );
};

const readJson = async (path: string): Promise<Record<string, unknown>> => {
  return readFile(path, 'utf-8')
    .then((content) => JSON.parse(content))
    .catch(() => ({}));
};

/** A section of `info`: `label  value` rows, and lines below them */
type Section = {
  title: string;
  rows: [label: string, value: string][];
  lines?: string[];
};

/**
 * Prints the sections, with the values of all sections aligned in one
 * column. Values can have multiple lines, which are indented to the column.
 */
const printSections = (sections: Section[]) => {
  const labels = sections.flatMap(({ rows }) => rows.map(([label]) => label));
  const width = Math.max(...labels.map((label) => label.length)) + 2;

  for (const { title, rows, lines = [] } of sections) {
    section(title);
    print(
      rows.map(
        ([label, value]) =>
          label.padEnd(width) +
          value.replaceAll('\n', `\n  ${' '.repeat(width)}`),
      ),
    );
    if (lines.length > 0) print(['', ...lines]);
  }
};

/** A value, or a gray placeholder if it is unknown */
const valueOr = (value: unknown, placeholder = 'unknown') => {
  return value === undefined || value === null || value === ''
    ? c.gray(placeholder)
    : c.value(String(value));
};

const yesNo = (value: boolean) => (value ? c.green('yes') : c.gray('no'));

type CheckResult = 'ok' | 'warn' | 'error';

const CHECK_SYMBOLS: Record<CheckResult, string> = {
  ok: c.green('✔'),
  warn: c.yellow('▲'),
  error: c.red('✖'),
};

/** The result of a check, with a hint how to fix it below */
const check = (result: CheckResult, text: string, hint?: string) => {
  const line = `${CHECK_SYMBOLS[result]} ${result === 'ok' ? text : result === 'warn' ? c.yellow(text) : c.red(text)}`;
  // Below the text, after the symbol
  return hint ? `${line}\n  ${c.dim(hint)}` : line;
};

/** Whether a namespace of the host can be entered (like the server does) */
const canEnterHostNamespace = async (
  namespace: keyof typeof HOST_NAMESPACES,
) => {
  const output = await run('nsenter', [
    `--${namespace}=${HOST_NAMESPACES[namespace]}`,
    '--',
    'true',
  ]);
  return output !== undefined;
};

/**
 * Whether the container is privileged, i.e. its processes may have all
 * capabilities (the bounding set, which root processes get in full)
 */
const isPrivileged = async (): Promise<boolean | undefined> => {
  try {
    const status = await readFile('/proc/self/status', 'utf-8');
    const lastCap = Number(
      await readFile('/proc/sys/kernel/cap_last_cap', 'utf-8'),
    );
    const bounding = BigInt(`0x${status.match(/^CapBnd:\s*(\w+)/m)?.[1]}`);
    const all = (1n << BigInt(lastCap + 1)) - 1n;
    return (bounding & all) === all;
  } catch {
    return undefined;
  }
};

/** Checks the setup of the container, that dash. needs for full support */
const getContainerChecks = async (): Promise<[string, string][]> => {
  const uid = process.getuid?.();
  const [privileged, enterMounts, enterNetwork, hostNetwork] =
    await Promise.all([
      isPrivileged(),
      canEnterHostNamespace('mount'),
      canEnterHostNamespace('net'),
      usesHostNetwork(),
    ]);

  const hostProcesses =
    HOST_PROC === '/proc'
      ? check('ok', 'visible (pid: host)')
      : existsSync(`${HOST_PROC}/1`)
        ? check('ok', `visible through ${HOST_ROOT}`)
        : uid !== 0
          ? // Whether pid: host is set can only be checked as root
            check('warn', 'unknown (only checked as root)')
          : check(
              'error',
              'not visible',
              'Run the container with pid: host, so dash. can read the host.',
            );

  const user =
    uid === 0
      ? check('ok', 'root')
      : check(
          'error',
          `uid ${uid}`,
          'Run the container as root, for full storage and network support.',
        );

  const privilegedCheck =
    privileged === true
      ? check('ok', 'yes')
      : check(
          'error',
          privileged === false ? 'no' : 'unknown',
          'Run the container with privileged: true, so it can read the host.',
        );

  const mounts = enterMounts
    ? check('ok', "the host's mount namespace can be entered")
    : check(
        'error',
        "the host's mount namespace cannot be entered",
        `Storage info falls back to the mounts in ${HOST_ROOT}.`,
      );

  const network =
    hostNetwork === true
      ? check('ok', 'uses the network of the host')
      : enterNetwork
        ? check('ok', "own network, the host's is read through its namespace")
        : check(
            'error',
            "own network, the host's cannot be read",
            'Use network_mode: host, or a privileged container running as root.',
          );

  return [
    ['Host processes', hostProcesses],
    ['User', user],
    ['Privileged', privilegedCheck],
    ['Host mounts', mounts],
    ['Host network', network],
  ];
};

/** A check with a multi-line text, as lines that are indented to the text */
const checkLines = (result: CheckResult, text: string) => {
  return check(result, text.replaceAll('\n', '\n  ')).split('\n');
};

/** The config section of `info` */
const getConfigSection = (): Section => {
  const summary = getConfigSummary();
  const rows: Section['rows'] = [
    [
      'Config file',
      `${c.value(summary.file)} ${
        summary.fileExists
          ? c.dim('(found)')
          : c.yellow('(not found, the defaults are used)')
      }`,
    ],
    ['DASHDOT_CONFIG', summary.envConfig ? c.value('set') : c.gray('not set')],
    [
      'Legacy env vars',
      summary.legacyEnv.length > 0
        ? c.yellow(summary.legacyEnv.join(', '))
        : c.gray('none'),
    ],
  ];

  if (summary.error) {
    return {
      title: 'Config',
      rows,
      lines: checkLines('error', summary.error),
    };
  }

  return {
    title: 'Config',
    rows,
    lines: [
      ...summary.warnings.flatMap((warning) => [
        ...checkLines('warn', warning),
        '',
      ]),
      `Changed options ${c.dim(`(${summary.changed.length}, compared to the defaults)`)}`,
      ...summary.changed.map(
        ([path, value]) => `  ${c.value(path)} ${c.dim('=')} ${value}`,
      ),
    ],
  };
};

const RAW_DATA_PARTS = {
  os: {
    describe: 'show raw os info',
    collect: async () => ({ osInfo: await si.osInfo() }),
  },
  cpu: {
    describe: 'show raw cpu info',
    collect: async () => ({
      cpuInfo: await si.cpu(),
      cpuLoad: await si.currentLoad(),
      cpuTemp: await si.cpuTemperature(),
    }),
  },
  ram: {
    describe: 'show raw ram info',
    collect: async () => ({
      memInfo: await si.mem(),
      memLayout: await si.memLayout(),
    }),
  },
  storage: {
    describe: 'show raw storage info',
    collect: async () => ({
      disks: await si.diskLayout(),
      sizes: await fsSize(),
      blocks: await si.blockDevices(),
    }),
  },
  network: {
    describe: 'show raw network info',
    collect: async () => ({
      networkInfo: await si.networkInterfaces(),
      networkStats: await si.networkStats(),
    }),
  },
  gpu: {
    describe: 'show raw gpu info',
    collect: async () => ({ gpuInfo: await si.graphics() }),
  },
} satisfies Record<
  string,
  { describe: string; collect: () => Promise<Record<string, unknown>> }
>;

type RawDataPart = keyof typeof RAW_DATA_PARTS;
const RAW_DATA_PART_NAMES = Object.keys(RAW_DATA_PARTS) as RawDataPart[];

yargs(hideBin(process.argv))
  .scriptName(CLI)
  .usage(`${CLI} <command> [options...]`)
  .command(
    'info',
    'show general information about your installation',
    (yargs) => yargs,
    async () => {
      const [yarnVersion, gitHash, buildInfo] = await Promise.all([
        getYarnVersion(),
        run('git', ['log', '-1', '--format=%H']),
        readJson('version.json'),
      ]);
      const env = process.env;

      const inDocker = existsSync('/.dockerenv');
      const inDockerEnv = env.DASHDOT_RUNNING_IN_DOCKER === 'true';
      const inPodman = existsSync('/run/.containerenv');
      const containerChecks =
        inDocker || inDockerEnv || inPodman ? await getContainerChecks() : [];

      banner([]);
      printSections([
        {
          title: 'Installation',
          rows: [
            ['Dash', valueOr(buildInfo.version, 'development build')],
            ['Build hash', valueOr(buildInfo.buildhash ?? gitHash)],
            ['Docker image', valueOr(env.DASHDOT_IMAGE, 'none')],
            ['Node', valueOr(process.version)],
            // Not part of the Docker image
            ...(yarnVersion
              ? [['Yarn', c.value(yarnVersion)] as [string, string]]
              : []),
          ],
        },
        {
          title: 'System',
          rows: [
            ['Platform', valueOr(`${platform()} ${arch()}`)],
            [
              'Kernel',
              valueOr(`${type()} ${release()} ${version()} ${machine()}`),
            ],
          ],
        },
        {
          title: 'Container',
          rows: [
            ['In Docker', yesNo(inDocker)],
            ['In Docker (env)', yesNo(inDockerEnv)],
            ['In Podman', yesNo(inPodman)],
            ...containerChecks,
          ],
        },
        getConfigSection(),
      ]);
      console.log();
    },
  )
  .command(
    'raw-data',
    'show the raw data that is collected in the backend for specific parts (all of them, if none is given)',
    (yargs) => {
      let y = yargs;
      for (const name of RAW_DATA_PART_NAMES) {
        y = y.option(name, {
          boolean: true,
          describe: RAW_DATA_PARTS[name].describe,
        }) as typeof yargs;
      }
      return y;
    },
    async (args) => {
      const selected = RAW_DATA_PART_NAMES.filter((name) => args[name]);
      const parts = selected.length > 0 ? selected : RAW_DATA_PART_NAMES;

      // The hints go to stderr, so only the part to paste (between the
      // separators) goes to stdout (e.g. when writing it to a file)
      const hint = (lines: string[]) => console.error(lines.join('\n'));
      const separator = c.dim('─'.repeat(60));

      hint([
        '',
        `${c.heading('Raw data')} ${c.dim(`(${parts.join(', ')})`)}`,
        '',
        `If you were asked to paste this output, only paste the part between the ${c.dim('───')} lines.`,
        c.dim(
          `Personal information (host name, serial numbers, MAC and IPv6 addresses) is replaced with ${REDACTED}.`,
        ),
        c.dim(
          'It is a code block, which shows correctly on GitHub and Discord.',
        ),
        '',
      ]);

      // In Docker, read the storage info through the host's mount namespace,
      // like the server does. If that is not possible, `info` explains why.
      if (RUNTIME.running_in_docker && parts.includes('storage')) {
        await setupHostCommands(silentLogger);
      }

      console.log(separator);
      console.log('```js');
      for (const part of parts) {
        const data = await RAW_DATA_PARTS[part].collect();
        for (const [name, value] of Object.entries(data)) {
          console.log(`const ${name} = ${toRedactedJson(value)};`);
        }
      }
      console.log('```');
      console.log(separator);
      hint(['']);
    },
  )
  .demandCommand(1, 'Please specify a command.')
  .version(false)
  .strict()
  .fail((message, error, yargs) => {
    if (error) throw error;
    yargs.showHelp();
    console.error(`\n${c.red(`✖ ${message}`)}`);
    process.exit(1);
  })
  .parse();
