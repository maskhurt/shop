import { after } from "next/server";
import crypto from "node:crypto";
import { db, env, hashCode, sendText, toKenyanE164 } from "../../../lib/shop";
import { isActive, processConversation, sendStored } from "../../../lib/agent";
import { deliverAlert } from "../../../lib/alerts";

export const runtime = "nodejs";
export const maxDuration = 60;

type Incoming = { id: string; from: string; type: string; text?: { body: string } };

export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const ok = q.get("hub.mode") === "subscribe" &&
    q.get("hub.verify_token") === env("WHATSAPP_VERIFY_TOKEN");
  return ok ? new Response(q.get("hub.challenge")) : new Response("Forbidden", { status: 403 });
}

export async function POST(req: Request) {
  const raw = await req.text();
  const expected = Buffer.from("sha256=" +
    crypto.createHmac("sha256", env("WHATSAPP_APP_SECRET")).update(raw).digest("hex"));
  const got = Buffer.from(req.headers.get("x-hub-signature-256") ?? "");
  if (got.length !== expected.length || !crypto.timingSafeEqual(got, expected))
    return new Response("Bad signature", { status: 401 });

  const values: any[] = (JSON.parse(raw).entry ?? [])
    .flatMap((e: any) => e.changes ?? []).map((c: any) => c.value ?? {});

  // Save before answering Meta, so a database error makes Meta retry
  const jobs: (() => Promise<unknown>)[] = [];
  for (const v of values) {
    for (const m of (v.messages ?? []) as Incoming[]) {
      const job = await ingest(m);
      if (job) jobs.push(job);
    }
    // An alert WhatsApp accepted but could not deliver goes by SMS
    for (const st of v.statuses ?? []) {
      if (st.status !== "failed") continue;
      const n = await db().from("notifications").select("id")
        .eq("provider_id", st.id).eq("status", "sent").maybeSingle();
      if (n.data) {
        await db().from("notifications").update({ status: "pending" }).eq("id", n.data.id);
        jobs.push(() => deliverAlert(n.data!.id, true));
      }
    }
  }
  after(async () => {
    await Promise.all(jobs.map((j) => j().catch(console.error)));
  });
  return new Response("OK");
}

async function conversation(phone: string) {
  const s = db();
  const key = { owner_id: env("SHOP_OWNER_ID"), customer_phone: phone, channel: "whatsapp" };
  const up = await s.from("conversations")
    .upsert(key, { onConflict: "owner_id,customer_phone,channel" })
    .select("id, agent_paused").single();
  if (up.error) throw up.error;
  return up.data;
}

async function ingest(m: Incoming): Promise<(() => Promise<unknown>) | null> {
  const s = db();
  const owner = env("SHOP_OWNER_ID");
  const phone = `+${m.from}`;
  if (m.type !== "text" || !m.text)
    return () => sendText(phone, "Please type your message. / Tafadhali andika ujumbe wako.");
  const body = m.text.body.trim();

  const code = body.match(/^VERIFY (\d{6})$/i)?.[1];
  if (code && await verifyWhatsApp(owner, phone, code))
    return () => sendText(phone, "Number verified. Commands: TAKE 07…, SAY 07… message, RESUME 07…");

  const contact = await s.from("owner_contacts")
    .select("whatsapp, whatsapp_verified").eq("owner_id", owner).maybeSingle();
  if (contact.error) throw contact.error;
  if (contact.data?.whatsapp_verified && contact.data.whatsapp === phone)
    return ownerCommand(m.id, phone, body);

  const convo = await conversation(phone);
  const off = convo.agent_paused || !(await isActive(owner));
  const saved = await s.from("messages")
    .insert({ conversation_id: convo.id, sender: "customer", body, provider_id: m.id,
      handled_at: off ? new Date().toISOString() : null })
    .select("id").single();
  if (saved.error?.code === "23505") return null; // already saved
  if (saved.error) throw saved.error;

  if (off) {
    const to = contact.data?.whatsapp_verified ? contact.data.whatsapp : null;
    return to ? () => sendText(to, `${phone}: ${body}`) : null;
  }

  return async () => {
    // Wait for the customer to stop typing; only the newest message replies
    await new Promise((r) => setTimeout(r, 5000));
    const latest = await s.from("messages").select("id").eq("conversation_id", convo.id)
      .eq("sender", "customer").order("id", { ascending: false }).limit(1).single();
    if (latest.data?.id === saved.data.id) await processConversation(convo.id);
  };
}

async function verifyWhatsApp(owner: string, phone: string, code: string) {
  const s = db();
  const v = await s.from("verification_codes").select("*")
    .eq("owner_id", owner).eq("channel", "whatsapp").maybeSingle();
  if (v.error) throw v.error;
  if (!v.data || v.data.number !== phone || v.data.code_hash !== hashCode(code) ||
      new Date(v.data.expires_at) < new Date()) return false;
  const u = await s.from("owner_contacts")
    .upsert({ owner_id: owner, whatsapp: phone, whatsapp_verified: true });
  if (u.error) throw u.error;
  await s.from("verification_codes").delete().eq("owner_id", owner).eq("channel", "whatsapp");
  return true;
}

async function ownerCommand(providerId: string, ownerPhone: string, body: string) {
  const help = () => sendText(ownerPhone, "Commands:\nTAKE 0712345678\nSAY 0712345678 your message\nRESUME 0712345678");
  const match = body.match(/^(TAKE|SAY|RESUME)\s+(\+?\d{9,12})(?:\s+([\s\S]+))?$/i);
  const phone = match && toKenyanE164(match[2]);
  if (!match || !phone) return help;
  const command = match[1].toUpperCase();
  const text = match[3];
  if (command === "SAY" && !text) return help;

  const s = db();
  const convo = await conversation(phone);
  const paused = await s.from("conversations")
    .update({ agent_paused: command !== "RESUME" }).eq("id", convo.id);
  if (paused.error) throw paused.error;
  // Anything already waiting is now the owner's job
  await s.from("messages").update({ handled_at: new Date().toISOString() })
    .eq("conversation_id", convo.id).eq("sender", "customer").is("handled_at", null);

  if (command !== "SAY")
    return () => sendText(ownerPhone, command === "TAKE" ? `You now have ${phone}.` : `Agent resumed for ${phone}.`);

  const out = await s.from("messages")
    .insert({ conversation_id: convo.id, sender: "owner", body: text, provider_id: providerId })
    .select("id").single();
  if (out.error?.code === "23505") return null;
  if (out.error) throw out.error;
  return () => sendStored(out.data.id, phone, text!, 0);
}
