import { expect, it, vi } from 'vitest';
import { parseGoogleDocUrl } from './google-doc';

vi.mock('server-only', () => ({}));
const id = 'abcdefghijklmnopqrstuvwxyz123456', url = `https://docs.google.com/document/d/${id}/edit`;

it('canonicalizes a document URL and rejects other destinations', () => {
  expect(parseGoogleDocUrl(`${url}?usp=sharing`)).toEqual({ id, url });
  for (const input of [`http://docs.google.com/document/d/${id}/edit`, `https://docs.google.com.evil.test/document/d/${id}/edit`,
    `https://docs.google.com/document/d/${id}/copy`, `https://user@docs.google.com/document/d/${id}/edit`, `${url}#fragment`]) {
    expect(parseGoogleDocUrl(input)).toBeNull();
  }
});
