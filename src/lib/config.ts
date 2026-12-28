// Loading the public store configuration.
import { api, type Config } from './api';

export async function getConfig(): Promise<Config> {
  return api<Config>('/config');
}

export const configFallback: Config | null = null;
