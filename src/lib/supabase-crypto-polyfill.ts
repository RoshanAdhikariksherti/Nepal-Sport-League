import * as ExpoCrypto from 'expo-crypto';
import { Platform } from 'react-native';

/**
 * Supabase Auth uses Web Crypto for SHA-256 PKCE challenges. Hermes may expose
 * crypto.getRandomValues without crypto.subtle, so bridge the two operations
 * Supabase needs to Expo's native crypto implementation on mobile.
 */
if (Platform.OS !== 'web' && !globalThis.crypto?.subtle?.digest) {
  const existingCrypto = globalThis.crypto;

  const cryptoPolyfill = {
    getRandomValues:
      existingCrypto?.getRandomValues?.bind(existingCrypto) ?? ExpoCrypto.getRandomValues,
    randomUUID:
      existingCrypto?.randomUUID?.bind(existingCrypto) ?? ExpoCrypto.randomUUID,
    subtle: {
      async digest(algorithm: AlgorithmIdentifier, data: BufferSource): Promise<ArrayBuffer> {
        const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
        if (name.toUpperCase() !== 'SHA-256') {
          throw new Error(`Unsupported native Web Crypto digest algorithm: ${name}`);
        }

        const bytes =
          data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : ArrayBuffer.isView(data)
              ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
              : null;

        if (!bytes) throw new TypeError('SHA-256 input must be an ArrayBuffer or typed array.');

        return ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, bytes);
      },
    },
  } as unknown as Crypto;

  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: cryptoPolyfill,
  });
}
