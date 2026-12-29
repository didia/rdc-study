import {createHash, randomBytes} from 'crypto';

// Opaque secrets: they mean something to this server only, and only their hash is stored.
const PATTERN = /^rdc_[A-Za-z0-9_-]{43}$/;
export const newSecret = () => `rdc_${randomBytes(32).toString('base64url')}`;
export const isSecret = (value: unknown): value is string => typeof value === 'string' && PATTERN.test(value);
export const hashSecret = (value: string) => createHash('sha256').update(value).digest('hex');
/** PKCE S256 */
export const challengeOf = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');
