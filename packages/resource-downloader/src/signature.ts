/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Cryptographic manifest signature verification using Node built-in `node:crypto`.
 * Supports RSA-SHA256 (3072-bit / 4096-bit, matching Android CNSignedResourceUpdate / CNSignedClientUpdate)
 * and Ed25519 without any native C++ dependencies.
 */
import crypto from 'node:crypto';
import type { ClientUpdateManifest, SignedResourceManifest } from './types';

export type SignatureAlgorithm = 'RSA-SHA256' | 'Ed25519';

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const keys = Object.keys(value as Record<string, unknown>).sort();
    for (const key of keys) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        out[key] = canonicalizeValue(v);
      }
    }
    return out;
  }
  return value;
}

/**
 * Produces deterministic UTF-8 bytes of a manifest object with top-level
 * `signature` and `signatureAlgorithm` fields stripped and keys recursively sorted.
 */
export function canonicalizeManifestPayload(manifest: Record<string, unknown>): Buffer {
  const clone: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(manifest)) {
    if (k === 'signature' || k === 'signatureAlgorithm') continue;
    if (v !== undefined) clone[k] = v;
  }
  return Buffer.from(JSON.stringify(canonicalizeValue(clone)), 'utf8');
}

function decodeSignature(sig: string): Buffer {
  const trimmed = sig.trim();
  if (/^[0-9a-fA-F]+$/.test(trimmed) && trimmed.length % 2 === 0 && trimmed.length >= 128) {
    return Buffer.from(trimmed, 'hex');
  }
  return Buffer.from(trimmed, 'base64');
}

/**
 * Signs a manifest payload using a PEM private key (primarily for build/release tooling & tests).
 */
export function signManifestPayload<T extends Record<string, unknown>>(
  manifest: T,
  privateKeyPem: string | crypto.KeyObject,
  algorithm: SignatureAlgorithm = 'RSA-SHA256'
): T & { signatureAlgorithm: SignatureAlgorithm; signature: string } {
  const payload = canonicalizeManifestPayload(manifest);
  const sigBuf =
    algorithm === 'Ed25519'
      ? crypto.sign(null, payload, privateKeyPem)
      : crypto.sign('RSA-SHA256', payload, privateKeyPem);
  return {
    ...manifest,
    signatureAlgorithm: algorithm,
    signature: sigBuf.toString('base64'),
  };
}

export interface SignatureVerifyResult {
  readonly valid: boolean;
  readonly algorithm: SignatureAlgorithm;
  readonly reason?: string;
}

/**
 * Verifies a signed resource or client-update manifest against a pinned PEM public key.
 */
export function verifyManifestSignature(
  manifest: SignedResourceManifest | ClientUpdateManifest | Record<string, unknown>,
  publicKeyPem: string | crypto.KeyObject,
  expectedAlgorithm?: SignatureAlgorithm
): SignatureVerifyResult {
  const rec = manifest as Record<string, unknown>;
  const alg: SignatureAlgorithm =
    rec.signatureAlgorithm === 'Ed25519' ? 'Ed25519' : 'RSA-SHA256';

  if (expectedAlgorithm && alg !== expectedAlgorithm) {
    return { valid: false, algorithm: alg, reason: `unexpected_algorithm:${alg}` };
  }
  if (typeof rec.signature !== 'string' || !rec.signature.trim()) {
    return { valid: false, algorithm: alg, reason: 'missing_signature' };
  }

  try {
    const payload = canonicalizeManifestPayload(rec);
    const sigBuf = decodeSignature(rec.signature);
    const ok =
      alg === 'Ed25519'
        ? crypto.verify(null, payload, publicKeyPem, sigBuf)
        : crypto.verify('RSA-SHA256', payload, publicKeyPem, sigBuf);
    return ok ? { valid: true, algorithm: alg } : { valid: false, algorithm: alg, reason: 'invalid_signature' };
  } catch (err) {
    return {
      valid: false,
      algorithm: alg,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}
