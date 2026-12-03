// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { openSignup, type Launch } from './meta';

const launch: Launch = { sessionId: 's1', appId: 'app-1', graphVersion: 'v23.0', configId: 'cfg-v4', featureType: '' };
const fromMeta = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { origin: 'https://www.facebook.com', data: JSON.stringify(data) }));

/** A stand-in for Meta's SDK: FB.login sends Meta's browser message, then answers with `response`. */
function fakeSdk(message: unknown, response: unknown) {
  const login = vi.fn((cb: (r: unknown) => void, _opts: any) => { if (message) fromMeta(message); setTimeout(() => cb(response), 1600); });
  (window as any).FB = { init: vi.fn(), login };
  return login;
}
const start = (l: Launch) => { const p = openSignup(l); window.fbAsyncInit?.(); return p; };

describe('Embedded Signup v4 from the console', () => {
  it('opens Meta’s window without the v3 sessionInfoVersion, and returns the catalogs the person shared', async () => {
    const login = fakeSdk({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: 'W1', phone_number_id: 'P1', business_id: 'B1', catalog_ids: ['61500000001'], dataset_ids: [] } },
      { authResponse: { code: 'meta-code' } });
    const out = await start(launch);
    expect(login.mock.calls[0][1]).toEqual({ config_id: 'cfg-v4', response_type: 'code', override_default_response_type: true, extras: { setup: {} } });
    expect(out).toEqual({ kind: 'code', code: 'meta-code', wabaId: 'W1', phoneNumberId: 'P1', businessId: 'B1', event: 'FINISH', catalogIds: ['61500000001'] });
  });

  it('keeps featureType for a member’s own phone (WhatsApp Business app onboarding)', async () => {
    const login = fakeSdk({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', data: { waba_id: 'W2', phone_number_id: 'P2', business_id: 'B2' } },
      { authResponse: { code: 'c2' } });
    const out = await start({ ...launch, featureType: 'whatsapp_business_app_onboarding' });
    expect(login.mock.calls[0]![1].extras).toEqual({ setup: {}, featureType: 'whatsapp_business_app_onboarding' });
    expect(out).toMatchObject({ kind: 'code', event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', catalogIds: undefined });
  });

  it('an ERROR from Meta’s window comes back as closed, with Meta’s words', async () => {
    fakeSdk({ type: 'WA_EMBEDDED_SIGNUP', event: 'ERROR', data: { error_message: 'This phone number is already registered.', error_code: '524126', session_id: 'x' } }, {});
    expect(await start(launch)).toEqual({ kind: 'closed', reason: 'This phone number is already registered.' });
  });
});
