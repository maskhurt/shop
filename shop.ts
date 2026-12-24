import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Missing env var ${k}`);
  return v;
};
export const db = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
export const hashCode = (code: string) =>
  crypto.createHmac("sha256", env("OTP_SECRET")).update(code).digest("hex");

export function toKenyanE164(input: string): string | null {
  const m = input.replace(/[\s\-()]/g, "").match(/^(?:\+?254|0)([17]\d{8})$/);
  return m ? `+254${m[1]}` : null;
}

/** Returns WhatsApp's message ID. Throws if WhatsApp rejects the message. */
export async function sendWhatsApp(to: string, payload: object): Promise<string> {
  const res = await fetch(
    `https://graph.facebook.com/${env("WHATSAPP_API_VERSION")}/${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: to.replace("+", ""), ...payload }),
      signal: AbortSignal.timeout(10_000),
    });
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${await res.text()}`);
  return (await res.json()).messages[0].id;
}
export const sendText = (to: string, body: string) =>
  sendWhatsApp(to, { type: "text", text: { body: body.slice(0, 4000) } });

export async function sendSms(to: string, message: string) {
  const host = env("AT_USERNAME") === "sandbox" ? "api.sandbox.africastalking.com" : "api.africastalking.com";
  const res = await fetch(`https://${host}/version1/messaging`, {
    method: "POST",
    headers: { apiKey: env("AT_API_KEY"), Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username: env("AT_USERNAME"), to, message }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`SMS ${res.status}: ${await res.text()}`);
  const r = (await res.json()).SMSMessageData?.Recipients?.[0];
  if (!r || ![100, 101, 102].includes(r.statusCode)) throw new Error(`SMS rejected: ${r?.status}`);
}
