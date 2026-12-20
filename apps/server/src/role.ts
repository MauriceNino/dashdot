import { getRole, type Role } from '@dashdot/config-loader';
import { createLogger } from '@dashdot/log';

const readRole = (): Role => {
  try {
    return getRole(process.env);
  } catch (e) {
    createLogger('server').error((e as Error).message);
    process.exit(1);
  }
};

/**
 * What this process runs, set with `DASHDOT_ROLE` (see `ROLE_ENV`). An
 * unknown value stops the process.
 */
export const ROLE: Role = readRole();
