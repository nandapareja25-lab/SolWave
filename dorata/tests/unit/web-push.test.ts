import { describe, expect, it } from "vitest";
import { b64urlDecode, b64urlEncode, encryptPayload, vapidAuthorization } from "@/lib/web-push";

const enc = new TextEncoder();

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: string | Uint8Array<ArrayBuffer>, bytes: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const i = typeof info === "string" ? enc.encode(info) : info;
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: i }, key, bytes * 8));
}

/** Lo que hace el aparato al recibir el aviso (RFC 8291), escrito por separado para comprobar el cifrado. */
async function decryptAsDevice(body: Uint8Array<ArrayBuffer>, ua: CryptoKeyPair, authSecret: Uint8Array<ArrayBuffer>) {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer).getUint32(16);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
  const asKey = await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
  const info = new Uint8Array([...enc.encode("WebPush: info\0"), ...uaPublic, ...asPublic]);
  const ikm = await hkdf(authSecret, ecdh, info, 32);
  const cek = await hkdf(salt, ikm, "Content-Encoding: aes128gcm\0", 16);
  const nonce = await hkdf(salt, ikm, "Content-Encoding: nonce\0", 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, cipher));
  expect(plain[plain.length - 1]).toBe(2); // delimitador del último registro
  return { rs, idlen, text: new TextDecoder().decode(plain.slice(0, -1)) };
}

describe("web push", () => {
  it("cifra el aviso de forma que el aparato lo descifra (aes128gcm)", async () => {
    const ua = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const p256dh = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey)));
    const msg = JSON.stringify({ title: "Nuevo pedido #1042", body: "$74.99 · 2 piezas", url: "/admin/pedidos" });
    const body = await encryptPayload({ p256dh, auth: b64urlEncode(auth) }, enc.encode(msg));
    const out = await decryptAsDevice(body, ua, auth);
    expect(out).toEqual({ rs: 4096, idlen: 65, text: msg });
  });

  it("rechaza claves de aparato inválidas", async () => {
    await expect(encryptPayload({ p256dh: "abc", auth: "def" }, enc.encode("x"))).rejects.toThrow("PUSH_BAD_KEYS");
  });

  it("firma VAPID válida (ES256) con el origen del servicio y vencimiento de 12 h", async () => {
    const kp = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const publicKey = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)));
    const header = await vapidAuthorization("https://web.push.apple.com/QGuQ", { publicKey, privateKey: jwk.d!, subject: "mailto:pedidos@example.com" }, 1000);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)!;
    expect(m[4]).toBe(publicKey);
    expect(JSON.parse(new TextDecoder().decode(b64urlDecode(m[2]!)))).toEqual({ aud: "https://web.push.apple.com", exp: 1000 + 43200, sub: "mailto:pedidos@example.com" });
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, kp.publicKey, b64urlDecode(m[3]!), enc.encode(`${m[1]}.${m[2]}`));
    expect(ok).toBe(true);
  });
});
