import type {z} from 'zod';

import type {createSupabaseServiceClient} from '@/lib/admin/db/server';
import type {AiPermission} from '../policy';
import type {AiClient} from '../session';

export type AiGrant = {grant_id: string; staff_id: string; staff_name: string; role: string; name: string; permissions: AiPermission[]};

export type ToolContext = {
  grant: AiGrant;
  /** The only client tools use for data: row security and column grants of `ai_assistant` apply. */
  db: AiClient;
  /** Server duties only (is this text a client's contact?). Never returned to the assistant. */
  service: ReturnType<typeof createSupabaseServiceClient>;
  baseUrl: string;
  /** Request the call is about, for the journal. */
  about: (requestId: string) => void;
  /** Counts a second permission used by the same call. False when the connection lacks it or its daily limit is reached. */
  charge: (permission: AiPermission) => Promise<boolean>;
};

/** Message shown to the assistant as is. Anything else thrown becomes a generic error. */
export class ToolError extends Error {}

export type Tool<S extends z.ZodObject = z.ZodObject> = {
  name: string;
  title: string;
  description: string;
  permission: AiPermission;
  input: S;
  /** Reads only: applications may then skip their confirmation. */
  readOnly: boolean;
  run: (args: z.infer<S>, ctx: ToolContext) => Promise<unknown>;
};

export const tool = <S extends z.ZodObject>(definition: Tool<S>) => definition as unknown as Tool;
