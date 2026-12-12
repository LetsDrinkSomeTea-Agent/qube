import { ContainerModel } from '../../modules/container/model';

export function isSecretEnvVar(name: string): boolean {
  return (
    ContainerModel.secretEnvVars.includes(name) ||
    ContainerModel.secretEnvSuffixes.some((suffix) => name.endsWith(suffix))
  );
}

/** Parses Docker's `NAME=value` list; secrets and entries without '=' are left out. */
export function parseEnvironment(envList: string[]): Record<string, string> {
  const environment: Record<string, string> = {};
  for (const entry of envList) {
    const separator = entry.indexOf('=');
    if (separator <= 0) {
      console.warn(`Skipping malformed environment variable: ${entry}`);
      continue;
    }
    const name = entry.slice(0, separator);
    if (isSecretEnvVar(name)) {
      console.debug(`Skipping secret environment variable: ${name}`);
      continue;
    }
    environment[name] = entry.slice(separator + 1);
  }
  return environment;
}
