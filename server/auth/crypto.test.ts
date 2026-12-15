import { describe, it, expect, beforeAll } from 'vitest';
import { hashPassword, verifyPassword, signToken, verifyToken, encryptSecret, decryptSecret } from './crypto';

describe('V4 密码哈希', () => {
  it('bcrypt 哈希不可逆且与明文校验通过', async () => {
    const hash = await hashPassword('admin');
    expect(hash).not.toBe('admin');
    expect(hash.startsWith('$2')).toBe(true);
    expect(await verifyPassword('admin', hash)).toBe(true);
    expect(await verifyPassword('wrong', hash)).toBe(false);
  });
});

describe('V4 JWT 签发与校验', () => {
  beforeAll(() => { process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars-long-for-hs256'; });

  it('签发后能验回 payload', async () => {
    const token = await signToken({ userId: 7, role: 'admin', tokenVersion: 2 });
    const payload = await verifyToken(token);
    expect(payload).toEqual({ userId: 7, role: 'admin', tokenVersion: 2 });
  });

  it('篡改 token 返回 null', async () => {
    const token = await signToken({ userId: 1, role: 'user', tokenVersion: 0 });
    expect(await verifyToken(token + 'x')).toBeNull();
  });
});

describe('V4 AES-256-GCM 加解密', () => {
  beforeAll(() => { process.env.ENCRYPT_KEY = 'test-encrypt-key-at-least-16-chars'; });

  it('加密后可解密，密文不含明文', () => {
    const enc = encryptSecret('sk-1234567890abcdef');
    expect(enc).not.toContain('sk-1234567890abcdef');
    expect(enc.split('.')).toHaveLength(3); // iv.tag.ciphertext
    expect(decryptSecret(enc)).toBe('sk-1234567890abcdef');
  });

  it('密钥错误或密文损坏返回 null', () => {
    const enc = encryptSecret('secret');
    expect(decryptSecret(enc.slice(0, -2) + 'xx')).toBeNull();
  });
});
