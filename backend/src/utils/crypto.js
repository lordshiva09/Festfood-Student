const crypto = require('crypto');
const env = require('../config/env');

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function getAesKey() {
  return crypto.createHash('sha256').update(env.qrEncryptionSecret).digest();
}

function generateSecureToken(prefix = '') {
  const random = crypto.randomBytes(32).toString('base64url');
  return prefix ? `${prefix}_${random}` : random;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function maskTokenRef(rawTokenOrHash) {
  const digest = hashToken(rawTokenOrHash);
  return `sha256:${digest.slice(0, 12)}`;
}

function generateRegistrationCode(length = 10) {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

function encryptSecret(plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptSecret(ciphertext) {
  const parts = String(ciphertext).split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted secret format.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getAesKey(),
    Buffer.from(ivB64, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

module.exports = {
  generateSecureToken,
  hashToken,
  maskTokenRef,
  generateRegistrationCode,
  encryptSecret,
  decryptSecret,
};
