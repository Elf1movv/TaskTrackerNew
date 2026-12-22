import { generateIdentity, identityToRecipient, Encrypter, Decrypter } from "age-encryption"

export async function protect(password) {
  const identity = await generateIdentity()
  const recipient = await identityToRecipient(identity)
  const enc = new Encrypter()
  enc.setPassphrase(password)
  const bytes = await enc.encrypt(identity + "\n")
  return { bytes, recipient }
}

export async function checkFile(file, password, expected) {
  if (!file || file.size < 100 || file.size > 16384) throw Error()
  const ciphertext = new Uint8Array(await file.arrayBuffer())
  const dec = new Decrypter()
  dec.addPassphrase(password)
  const identity = (await dec.decrypt(ciphertext, "text")).trim()
  const recipient = await identityToRecipient(identity)
  if (!/^age1pq1[023456789acdefghjklmnpqrstuvwxyz]{1952}$/.test(recipient)) throw Error()
  if (expected && recipient !== expected) throw Error()
  return recipient
}