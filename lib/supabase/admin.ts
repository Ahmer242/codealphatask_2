import 'server-only';

import { getServiceSupabase } from './server';

export function createAdminClient() {
  return getServiceSupabase();
}
