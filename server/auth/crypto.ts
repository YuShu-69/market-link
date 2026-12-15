/**
 * 认证与安全加密工具（V4-T2 / T18）。
 *
 * - 密码哈希：bcryptjs（成本因子 10），明文永不落库、不回传
 * - JWT：jose HS256，httpOnly Cookie，payload 含 userId/role/tokenVersion
 * - AES-256-GCM：加密系统 Key 与用户行情源 Key，密文带认证标签，防篡改
 *
 * 密钥来自环境变量 JWT_SECRET / ENCRYPT_KEY（.env，不入库不明文）；
 * 缺失时在调用点抛明确错误——认证/加密功能绝不静默降级。
 */
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';

const BCRYPT_ROUNDS = 10;
const JWT_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 天

export interface JwtPayload {
  userId: number;
  role: string;
  tokenVersion: number;
}

function jwtSecret(): Uint8Array {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) throw new Error('JWT_SECRET 未配置或过短（需 ≥16 字符），请检查 .env');
  return new TextEncoder().encode(s);
}

function encryptKey(): Buffer {
  const s = process.env.ENCRYPT_KEY;
  if (!s || s.length < 16) throw new Error('ENCRYPT_KEY 未配置或过短（需 ≥16 字符），请检查 .env');
  // SHA-256 派生固定 32 字节，避免截断/填充导致熵损失
  return createHash('sha256').update(s, 'utf8').digest();
}

/** 密码哈希（bcrypt） */
export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

/** 校验密码 */
export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  try { return await bcrypt.compare(plain, hash); } catch { return false; }
}

/** 签发 JWT（HS256） */
export async function signToken(payload: JwtPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${JWT_TTL_SECONDS}s`)
    .sign(jwtSecret());
}

/** 校验 JWT，返回 payload 或 null（过期/篡改/密钥错误） */
export async function verifyToken(token: string): Promise<JwtPayload | null> {
  try {
    const { payload } = await jwtVerify(token, jwtSecret());
    if (typeof payload.userId !== 'number' || typeof payload.role !== 'string' || typeof payload.tokenVersion !== 'number') return null;
    return { userId: payload.userId, role: payload.role, tokenVersion: payload.tokenVersion };
  } catch { return null; }
}

export const COOKIE_NAME = 'ml_token';
export const COOKIE_MAX_AGE = JWT_TTL_SECONDS;

/** AES-256-GCM 加密：返回 base64url(iv.tag.ciphertext) */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, enc].map((b) => b.toString('base64url')).join('.');
}

/** AES-256-GCM 解密：密文格式非法或密钥错误返回 null（不抛错，调用方决定处理） */
export function decryptSecret(encoded: string): string | null {
  try {
    const [ivB, tagB, encB] = encoded.split('.');
    if (!ivB || !tagB || !encB) return null;
    const decipher = createDecipheriv('aes-256-gcm', encryptKey(), Buffer.from(ivB, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(encB, 'base64url')), decipher.final()]).toString('utf8');
  } catch { return null; }
}
