export const ITERACIONES_FRASE_OFFLINE = 600_000

const texto = new TextEncoder()
const lector = new TextDecoder('utf-8', { fatal: true })

export type CifradoOffline = {
  iv: Uint8Array<ArrayBuffer>
  cifrado: ArrayBuffer
}

export async function derivarClaveOffline(frase: string, sal: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', texto.encode(frase), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: ITERACIONES_FRASE_OFFLINE },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

export async function cifrarBytes(clave: CryptoKey, valor: BufferSource,
  asociados: readonly (string | number | null)[]): Promise<CifradoOffline> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cifrado = await crypto.subtle.encrypt({ name: 'AES-GCM', iv,
    additionalData: texto.encode(JSON.stringify(asociados)) }, clave, valor)
  return { iv, cifrado }
}

export function descifrarBytes(clave: CryptoKey, sobre: CifradoOffline,
  asociados: readonly (string | number | null)[]): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: sobre.iv,
    additionalData: texto.encode(JSON.stringify(asociados)) }, clave, sobre.cifrado)
}

export function cifrarJson(clave: CryptoKey, valor: unknown, asociados: readonly (string | number | null)[]) {
  return cifrarBytes(clave, texto.encode(JSON.stringify(valor)), asociados)
}

export async function descifrarJson<T>(clave: CryptoKey, sobre: CifradoOffline,
  asociados: readonly (string | number | null)[]): Promise<T> {
  return JSON.parse(lector.decode(await descifrarBytes(clave, sobre, asociados))) as T
}
