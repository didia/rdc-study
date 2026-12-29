import {OAUTH_HEADERS, originOf, preflight} from '@/lib/ai/http';
import {authorizationServerMetadata} from '@/lib/ai/oauth';

export const dynamic = 'force-dynamic';

export const GET = (request: Request) => Response.json(authorizationServerMetadata(originOf(request)), {headers: OAUTH_HEADERS});
export {preflight as OPTIONS};
