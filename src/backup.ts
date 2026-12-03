/**
 * Backup codes: the whole collection + ratings in one copyable string,
 * "DD1z.<base64url(deflate(JSON))>" (or "DD1.<base64url(JSON)>" where CompressionStream is missing).
 *
 * Shared as a link to /app/#<code>: the fragment is never sent to the server nor to analytics.
 * Importing always merges (never overwrites), so moving Safari → installed app is safe both ways.
 */
import { sanitizeCollection, type CollectionState } from './collection';
import { sanitizeRatings, type RatingsState } from './ratings';

export interface Snapshot {
  collection: CollectionState;
  ratings: RatingsState;
}

interface Wire {
  v: 1;
  c: CollectionState;
  r: RatingsState;
}

const MAX_CODE = 400_000;

export async function encodeBackup(s: Snapshot): Promise<string> {
  const json = JSON.stringify({ v: 1, c: s.collection, r: s.ratings } satisfies Wire);
  const bytes = new TextEncoder().encode(json);
  if (typeof CompressionStream === 'function') {
    return `DD1z.${toB64url(await pipe(bytes, new CompressionStream('deflate-raw')))}`;
  }
  return `DD1.${toB64url(bytes)}`;
}

/** Accepts a bare code, a link containing it after "#", or text around it. Throws a readable error. */
export async function decodeBackup(input: string): Promise<Snapshot> {
  const m = /DD1(z?)\.([A-Za-z0-9_-]+)/.exec(input.trim());
  if (!m || m[2]!.length > MAX_CODE) throw new Error('Isso não parece um código de backup do Disk Discovery.');
  let json: string;
  try {
    let bytes = fromB64url(m[2]!);
    if (m[1]) {
      if (typeof DecompressionStream !== 'function') throw new Error('Este navegador não consegue abrir esse código.');
      bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    }
    json = new TextDecoder().decode(bytes);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Este navegador')) throw e;
    throw new Error('O código está incompleto ou foi alterado. Copie de novo, inteiro.');
  }
  let wire: Partial<Wire>;
  try {
    wire = JSON.parse(json) as Partial<Wire>;
  } catch {
    throw new Error('O código está incompleto ou foi alterado. Copie de novo, inteiro.');
  }
  if (wire.v !== 1) throw new Error('Código de uma versão desconhecida do Disk Discovery.');
  return { collection: sanitizeCollection(wire.c), ratings: sanitizeRatings(wire.r) };
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const source = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(bytes);
      c.close();
    },
  });
  const chunks: Uint8Array[] = [];
  const reader = source.pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) chunks.push(r.value);
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

function toB64url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
