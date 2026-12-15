import { describe, expect, it } from 'vitest';
// @ts-expect-error sin tipos
import * as eceNs from 'http_ece';
const ece = ((eceNs as { default?: unknown }).default ?? eceNs) as { decrypt: (b: Buffer, o: object) => Buffer };
import { createECDH, randomBytes } from 'node:crypto';
import { allowedEndpoint, b64url, encryptPayload, fromB64url, generateVapidKeys, sendPush, vapidAuth } from './push';

function subscriber() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return { ecdh, auth, sub: { endpoint: 'https://web.push.apple.com/QWERTY', keys: { p256dh: b64url(ecdh.getPublicKey()), auth: b64url(auth) } } };
}

describe('web push', () => {
  it('cifra con aes128gcm de forma que un navegador (http_ece) lo descifra', async () => {
    const { ecdh, auth, sub } = subscriber();
    const payload = new TextEncoder().encode(JSON.stringify({ title: 'LIFE OS', body: 'Tarea dentro de 15 minutos: llamar a tres clínicas' }));
    const out = await encryptPayload(sub, payload);
    const plain = ece.decrypt(Buffer.from(out), { version: 'aes128gcm', privateKey: ecdh, authSecret: auth });
    expect(plain.toString('utf8')).toContain('llamar a tres clínicas');
  });

  it('firma VAPID válida (ES256) con audiencia del servicio push', async () => {
    const keys = await generateVapidKeys();
    const h = await vapidAuth('https://web.push.apple.com/abc', keys, 'https://example.org/');
    const m = h.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/)!;
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(m[2])));
    expect(claims.aud).toBe('https://web.push.apple.com');
    expect(claims.exp).toBeGreaterThan(Date.now() / 1000);
    const pub = await crypto.subtle.importKey('raw', fromB64url(m[4]), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, fromB64url(m[3]), new TextEncoder().encode(`${m[1]}.${m[2]}`));
    expect(ok).toBe(true);
  });

  it('envía con las cabeceras correctas y detecta suscripciones caducadas', async () => {
    const { sub } = subscriber();
    const keys = await generateVapidKeys();
    let seen: RequestInit | undefined;
    const ok = await sendPush(sub, { title: 't', body: 'b', url: '/' }, keys, 'https://x.org/', (async (_u: string, init: RequestInit) => ((seen = init), new Response(null, { status: 201 }))) as typeof fetch);
    expect(ok.ok).toBe(true);
    const hd = seen!.headers as Record<string, string>;
    expect(hd['Content-Encoding']).toBe('aes128gcm');
    expect(hd.TTL).toBeDefined();
    const gone = await sendPush(sub, { title: 't', body: 'b', url: '/' }, keys, 'https://x.org/', (async () => new Response('', { status: 410 })) as unknown as typeof fetch);
    expect(gone).toMatchObject({ ok: false, gone: true });
  });

  it('solo acepta servicios push reales', () => {
    expect(allowedEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(allowedEndpoint('https://fcm.googleapis.com/fcm/send/x')).toBe(true);
    expect(allowedEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
    expect(allowedEndpoint('https://evil.example.com/x')).toBe(false);
    expect(allowedEndpoint('http://web.push.apple.com/x')).toBe(false);
  });
});
