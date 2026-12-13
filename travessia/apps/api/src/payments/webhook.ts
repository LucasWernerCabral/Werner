/**
 * Webhooks do provedor de pagamento.
 * - Assinatura HMAC-SHA256 sobre "<timestamp>.<corpo bruto>", comparada em tempo constante.
 * - Janela de 5 minutos contra reenvio de mensagens antigas (replay).
 * - Cada evento é gravado com o id do provedor e processado uma única vez (idempotência).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const SIGNATURE_HEADER = 'x-travessia-signature';
export const SIGNATURE_TOLERANCE_SEC = 300;

export function signWebhook(secret: string, rawBody: string, timestampSec = Math.floor(Date.now() / 1000)): string {
  const v1 = createHmac('sha256', secret).update(`${timestampSec}.${rawBody}`).digest('hex');
  return `t=${timestampSec},v1=${v1}`;
}

export function verifyWebhook(secret: string, rawBody: string, header: string | undefined, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const [k, ...v] = p.trim().split('=');
      return [k, v.join('=')];
    }),
  );
  const t = Number(parts.t);
  const sig = parts.v1;
  if (!Number.isInteger(t) || !sig || !/^[0-9a-f]{64}$/.test(sig)) return false;
  if (Math.abs(nowSec - t) > SIGNATURE_TOLERANCE_SEC) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest();
  const given = Buffer.from(sig, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export const webhookEventSchema = z.discriminatedUnion('type', [
  z.object({ id: z.string().min(6).max(128), type: z.literal('payment.authorized'), data: z.object({ orderId: z.string().min(1), amountBRL: z.number().int().positive() }) }),
  z.object({ id: z.string().min(6).max(128), type: z.literal('payment.failed'), data: z.object({ orderId: z.string().min(1), reason: z.string().max(200).optional() }) }),
  z.object({ id: z.string().min(6).max(128), type: z.literal('refund.completed'), data: z.object({ orderId: z.string().min(1), refundId: z.string().min(1) }) }),
]);
export type WebhookEvent = z.infer<typeof webhookEventSchema>;
