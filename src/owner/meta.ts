// Meta's Embedded Signup from the owner's page (AC-CON-04): the same sequence as CP-2's SignupContainer.js, rewritten. No Meta
// token reaches this page: the code goes to the service's POST /api/complete.
declare global { interface Window { FB?: any; fbAsyncInit?: () => void } }

export interface Launch { sessionId: string; appId: string | null; graphVersion: string; configId: string | null; featureType: string }
export type Outcome =
  | { kind: 'code'; code: string; wabaId?: string; phoneNumberId?: string; businessId?: string; event?: string }
  | { kind: 'closed' } | { kind: 'blocked' };

let sdk: Promise<void> | null = null;
let lastEvent: any = null;

/** Load and init the SDK once; listen for the WA_EMBEDDED_SIGNUP browser message from Meta's own pages only. */
export function loadSdk(l: Pick<Launch, 'appId' | 'graphVersion'>): Promise<void> {
  if (sdk) return sdk;
  sdk = new Promise((resolve, reject) => {
    window.addEventListener('message', (e) => {
      if (!/^https:\/\/([a-z0-9-]+\.)*facebook\.com$/.test(e.origin)) return;
      try { const d = JSON.parse(e.data); if (d && d.type === 'WA_EMBEDDED_SIGNUP') lastEvent = d; } catch { /* not ours */ }
    });
    window.fbAsyncInit = () => { window.FB.init({ appId: l.appId, cookie: true, xfbml: false, version: l.graphVersion }); resolve(); };
    const s = document.createElement('script');
    s.id = 'facebook-jssdk'; s.src = 'https://connect.facebook.net/en_US/sdk.js'; s.async = true;
    s.onerror = () => { sdk = null; reject(new Error('sdk')); };
    document.head.appendChild(s);
  });
  return sdk;
}

const waitForAssets = async (ms = 5000) => {
  const start = Date.now();
  while (!(lastEvent && lastEvent.data && lastEvent.data.waba_id) && Date.now() - start < ms) await new Promise((r) => setTimeout(r, 200));
  return lastEvent;
};

/** Open Meta's window. Must be called from the press itself, or the browser blocks the window (DT-10 row 7). */
export async function openSignup(l: Launch): Promise<Outcome> {
  lastEvent = null;
  // FB.login before FB.init fails: wait for init (normally finished at page load, so the press still opens the window).
  try { await loadSdk(l); } catch { return { kind: 'blocked' }; }
  const opened = Date.now();
  return new Promise((resolve) => {
    if (!window.FB) { resolve({ kind: 'blocked' }); return; }
    window.FB.login((response: any) => {
      (async () => {
        if (!(response && response.authResponse && response.authResponse.code)) {
          // shortcut: the SDK does not report a blocked pop-up; an answer within 1.5 s without a code is taken as blocked
          // (DT-10 row 7), anything later as closed unfinished (row 8). Upgrade if Meta's SDK exposes the reason.
          resolve({ kind: Date.now() - opened < 1500 ? 'blocked' : 'closed' });
          return;
        }
        const ev = await waitForAssets();
        resolve({ kind: 'code', code: response.authResponse.code, wabaId: ev?.data?.waba_id, phoneNumberId: ev?.data?.phone_number_id, businessId: ev?.data?.business_id, event: ev?.event });
      })();
    }, { config_id: l.configId, response_type: 'code', override_default_response_type: true, extras: { setup: {}, featureType: l.featureType, sessionInfoVersion: '3' } });
  });
}

/** How to open Meta's sign-in for creating a catalog as an admin of the business (the service's catalog_create_not_allowed `login`). */
export interface CatalogLogin { appId: string | null; graphVersion: string; configId: string | null; scope: string; simulated?: boolean }

/**
 * Facebook sign-in for "New catalog" in the number's own business: a Login for Business configuration when the service has one, else
 * the permissions as a scope. Must be called from the press itself, like openSignup. response_type=code: the code goes to the service,
 * so no Meta token reaches this page. A simulated service (dev only) skips Meta's window.
 */
export async function openCatalogLogin(l: CatalogLogin): Promise<MbeOutcome> {
  if (l.simulated) return { kind: 'code', code: 'sim-login' };
  try { await loadSdk(l); } catch { return { kind: 'blocked' }; }
  const opened = Date.now();
  return new Promise((resolve) => {
    if (!window.FB) { resolve({ kind: 'blocked' }); return; }
    window.FB.login((response: any) => {
      const code = response && response.authResponse && response.authResponse.code;
      // As in openSignup: an answer within 1.5 s without a code is taken as a blocked window, anything later as closed unfinished.
      resolve(code ? { kind: 'code', code } : { kind: Date.now() - opened < 1500 ? 'blocked' : 'closed' });
    }, { ...(l.configId ? { config_id: l.configId } : { scope: l.scope }), response_type: 'code', override_default_response_type: true });
  });
}

/** What the service's POST …/commerce/meta-connection/launch returns for Meta Business Extension (lib/coex/mbe.js). */
export interface MbeLaunch { nonce: string; appId: string | null; graphVersion: string; scope: string; extras: Record<string, unknown>; simulated?: boolean }
export type MbeOutcome = { kind: 'code'; code: string } | { kind: 'closed' } | { kind: 'blocked' };

/**
 * Meta Business Extension's Business Login (scope manage_business_extension, extras { setup, business_config, repeat }). Must be called
 * from the press itself, like openSignup. response_type=code: the code goes to the service, so no Meta token reaches this page.
 * A simulated service (dev only) skips Meta's window.
 */
export async function openBusinessLogin(l: MbeLaunch): Promise<MbeOutcome> {
  if (l.simulated) return { kind: 'code', code: 'simulated' };
  try { await loadSdk(l); } catch { return { kind: 'blocked' }; }
  const opened = Date.now();
  return new Promise((resolve) => {
    if (!window.FB) { resolve({ kind: 'blocked' }); return; }
    window.FB.login((response: any) => {
      const code = response && response.authResponse && response.authResponse.code;
      // As in openSignup: an answer within 1.5 s without a code is taken as a blocked window, anything later as closed unfinished.
      resolve(code ? { kind: 'code', code } : { kind: Date.now() - opened < 1500 ? 'blocked' : 'closed' });
    }, { scope: l.scope, extras: l.extras, response_type: 'code', override_default_response_type: true });
  });
}
