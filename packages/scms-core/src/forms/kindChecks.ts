import { z } from 'zod';
import type { Check } from '@curvenote/check-definitions';
import { parseEach } from '../utils/parseEach.js';

const kindCheckSchema = z.looseObject({ id: z.string() });

export function readKindChecks(checks: unknown): Check[] {
  return parseEach(kindCheckSchema, checks);
}
