import { z } from 'zod';

// Configure Zod v4 globally in jitless mode so strict CSPs (no 'unsafe-eval')
// do not trigger securitypolicyviolation reports from Function("") probes.
z.config({ jitless: true });

export { z };
