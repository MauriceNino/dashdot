/** Information about the environment, that is not part of the config */
export const RUNTIME = {
  /** Set by the Docker images */
  running_in_docker: process.env.DASHDOT_RUNNING_IN_DOCKER === 'true',
};
