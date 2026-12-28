import { MAX_RECORDS } from '../../canonical.js';
import type { ErpProfile } from '../profile.js';
import { PANTHEON_DATASETS, parsePantheonPush } from './parse.js';
import { renderPantheonOrders } from './render.js';

/** Datalab Pantheon (F24 addendum §9). */
export const pantheonProfile: ErpProfile = {
  key: 'pantheon',
  parsePush: parsePantheonPush,
  renderOrders: renderPantheonOrders,
  describe: () => ({
    datasets: Object.keys(PANTHEON_DATASETS),
    maxRecords: Object.fromEntries(
      Object.entries(PANTHEON_DATASETS).map(([name, dataset]) => [name, MAX_RECORDS[dataset]]),
    ),
  }),
};
