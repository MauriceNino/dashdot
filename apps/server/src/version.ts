import { readFileSync } from 'node:fs';
import path from 'node:path';
import { RUNTIME } from '@dashdot/host';
import { banner, c } from '@dashdot/log';

export type VersionFile = { version?: string; buildhash?: string };

const getVersionFile = (): VersionFile => {
  try {
    // Next to the server's dist folder in the image (/app/version.json)
    return JSON.parse(
      readFileSync(
        path.join(import.meta.dirname, '../../version.json'),
        'utf-8',
      ),
    );
  } catch (_e) {
    // Missing on from-source builds
    return {};
  }
};

export const VERSION_FILE = getVersionFile();

export const printBanner = (role?: string) => {
  banner([
    c.dim(
      [
        role,
        VERSION_FILE.version
          ? `v${VERSION_FILE.version}${VERSION_FILE.buildhash ? ` (${VERSION_FILE.buildhash.slice(0, 7)})` : ''}`
          : 'development build',
        `node ${process.version}`,
        `${process.platform} ${process.arch}`,
        RUNTIME.running_in_docker ? 'docker' : 'native',
      ]
        .filter(Boolean)
        .join(' · '),
    ),
  ]);
};
