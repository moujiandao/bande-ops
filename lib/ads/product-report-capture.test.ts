import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { readReportFile } from './product-report-capture';

const signed = 'https://offline-report-storage-us-east-1-prod.s3.amazonaws.com/test.gz?X-Amz-Signature=local-test';

afterEach(() => vi.unstubAllGlobals());

describe('report file download safeguards', () => {
  it('uses a credential-free GET without redirects and retains exact gzip bytes', async () => {
    const bytes = gzipSync('[1]');
    // An internal marker tests byte handling without inventing an Ads report shape.
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array(bytes)));
    vi.stubGlobal('fetch', fetchMock);
    await expect(readReportFile(signed, bytes.length)).resolves.toEqual({
      compressedBase64: bytes.toString('base64'), rowCount: 1, rows: [1],
    });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url.toString()).toBe(signed);
    expect(options).toMatchObject({ method: 'GET', redirect: 'error' });
    expect(options.headers).toBeUndefined();
  });

  it('rejects an off-origin URL, an oversized declared body and a truncated download', async () => {
    const bytes = gzipSync('[1]');
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array(bytes)));
    vi.stubGlobal('fetch', fetchMock);
    await expect(readReportFile('https://example.test/test.gz?X-Amz-Signature=local-test', bytes.length)).rejects.toThrow('approved storage endpoint');
    await expect(readReportFile(signed, Number.MAX_SAFE_INTEGER)).rejects.toThrow('file size is unsupported');
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(readReportFile(signed, bytes.length + 1)).rejects.toThrow('size did not match');
  });
});
