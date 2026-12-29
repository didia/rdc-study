import {describe, expect, it, vi} from 'vitest';

import {registerFile} from '../document-files';

const answers = (...codes: (string | null)[]) => {
  const left = codes.map((code) => ({error: code === null ? null : {code}}));
  return vi.fn(async () => left.shift()!);
};

describe('registering a file already sent', () => {
  it('keeps the file when the row was written and the answer was lost', async () => {
    const discard = vi.fn();
    expect(await registerFile(answers('', '23505'), discard)).toBe(true);
    expect(await registerFile(answers('EPIPE', null), discard)).toBe(true);
    expect(discard).not.toHaveBeenCalled();
  });
  it('removes it when the database refused', async () => {
    const discard = vi.fn(async () => {});
    expect(await registerFile(answers('P0001'), discard)).toBe(false);
    expect(await registerFile(answers('', '42501'), discard)).toBe(false);
    expect(discard).toHaveBeenCalledTimes(2);
  });
  it('keeps it, and says so, when nobody knows', async () => {
    const discard = vi.fn();
    await expect(registerFile(answers('', '08006'), discard)).rejects.toThrow('may or may not');
    expect(discard).not.toHaveBeenCalled();
  });
});
