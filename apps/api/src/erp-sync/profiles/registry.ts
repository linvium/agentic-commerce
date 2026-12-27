import { pantheonProfile } from './pantheon/index.js';
import type { ErpProfile } from './profile.js';

export class ErpProfileRegistry {
  readonly #profiles = new Map<string, ErpProfile>();

  register(profile: ErpProfile): this {
    if (this.#profiles.has(profile.key)) {
      throw new Error(`A profile for "${profile.key}" is already registered.`);
    }
    this.#profiles.set(profile.key, profile);
    return this;
  }

  get(key: string): ErpProfile | undefined {
    return this.#profiles.get(key);
  }
}

/** The ERPs of this deployment. Adding one is adding a profile folder and a line here. */
export function defaultProfiles(): ErpProfileRegistry {
  return new ErpProfileRegistry().register(pantheonProfile);
}
