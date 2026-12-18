import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { URLSearchParams } from 'node:url';

const trackerUrl = 'https://matomo.example/matomo.php';
const source = await readFile(new URL('../src/MatomoTracker.js', import.meta.url));
const { default: MatomoTracker } = await import(
  `data:text/javascript;base64,${source.toString('base64')}`
);

// React Native 0.76 treats the input as a record, so arrays get numeric keys.
class LegacyURLSearchParams extends URLSearchParams {
  constructor(params) {
    super(Object.entries(params));
  }
}

for (const Serializer of [URLSearchParams, LegacyURLSearchParams]) {
  test(`trackEvent sends valid headers and form data with ${Serializer.name}`, async () => {
    const savedFetch = globalThis.fetch;
    const savedSerializer = globalThis.URLSearchParams;
    const requests = [];
    globalThis.fetch = async (url, options) => {
      requests.push({ url, ...options });
      return { ok: true };
    };
    globalThis.URLSearchParams = Serializer;

    try {
      const tracker = new MatomoTracker({ urlBase: 'https://matomo.example', siteId: 1 });
      await tracker.trackEvent({
        category: 'Video & Audio',
        action: 'Play',
        value: 0,
        campaign: null,
        userInfo: { dimension1: false, dimension2: '' },
      });
      await tracker.track({ lang: null });
      await tracker.track({ lang: 'de-DE' });
    } finally {
      globalThis.fetch = savedFetch;
      globalThis.URLSearchParams = savedSerializer;
    }

    assert.equal(requests.length, 3);
    const [event, withoutLanguage, withLanguage] = requests;
    assert.equal(event.url, trackerUrl);
    assert.equal(event.method, 'POST');

    const headers = {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    };
    const asRecord = (value) => Array.isArray(value) ? Object.fromEntries(value) : value;
    assert.deepEqual(asRecord(event.headers), headers);
    assert.deepEqual(asRecord(withoutLanguage.headers), headers);
    assert.deepEqual(asRecord(withLanguage.headers), { ...headers, 'Accept-Language': 'de-DE' });
    assert.equal(new URLSearchParams(withLanguage.body).has('lang'), false);

    assert.deepEqual(Object.fromEntries(new URLSearchParams(event.body)), {
      idsite: '1',
      rec: '1',
      apiv: '1',
      send_image: '0',
      e_c: 'Video & Audio',
      e_a: 'Play',
      e_v: '0',
      dimension1: 'false',
      dimension2: '',
    });
  });
}
