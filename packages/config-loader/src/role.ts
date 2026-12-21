/*
 * What a Dashdot process runs, shared by the server and the CLI.
 */

/**
 * The environment variable that sets what a Dashdot process runs:
 * - `single` (default): collects and serves the data
 * - `agent`: the agent of the hardened setup, collects the data and streams it
 *   to the web server over a Unix socket
 * - `web`: the web server of the hardened setup, serves the agent's data
 */
export const ROLE_ENV = 'DASHDOT_ROLE';

export const ROLES = ['single', 'agent', 'web'] as const;
export type Role = (typeof ROLES)[number];

/**
 * The path of the agent's socket, for setups where the default path cannot be
 * used (e.g. without Docker, where `/run/dashdot` belongs to root)
 */
export const AGENT_SOCKET_ENV = 'DASHDOT_AGENT_SOCKET';
export const DEFAULT_AGENT_SOCKET = '/run/dashdot/agent.sock';

const isRole = (value: string): value is Role =>
  (ROLES as readonly string[]).includes(value);

/** The role of the process. Throws if the variable has an unknown value. */
export const getRole = (env: Record<string, string | undefined>): Role => {
  const value = env[ROLE_ENV]?.trim().toLowerCase() || 'single';
  if (isRole(value)) return value;
  throw new Error(
    `Unknown ${ROLE_ENV} "${env[ROLE_ENV]}", expected one of: ${ROLES.join(', ')}`,
  );
};

/** The path of the agent's socket */
export const getAgentSocket = (env: Record<string, string | undefined>) =>
  env[AGENT_SOCKET_ENV] || DEFAULT_AGENT_SOCKET;
