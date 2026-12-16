import { preferColors } from '@dashdot/log';

// Docker does not attach a TTY by default, but `docker logs` shows colors
// fine. Only for the server: the CLI (which also uses the server's modules)
// keeps plain output when it is piped, e.g. into an issue.
if (process.env.DASHDOT_RUNNING_IN_DOCKER === 'true') {
  preferColors();
}
