import { db, env, sendWhatsApp, sendSms } from "./shop";

/** WhatsApp first, SMS if that fails. Failures are retried by the cron job. */
export async function deliverAlert(id: number, smsOnly = false) {
  const s = db();
  const n = await s.from("notifications")
    .select("attempts, requests(owner_id, kind, customer_phone, details)").eq("id", id).single();
  if (n.error) throw n.error;
  const r = n.data.requests as unknown as
    { owner_id: string; kind: string; customer_phone: string; details: string };
  const c = await s.from("owner_contacts").select("*").eq("owner_id", r.owner_id).maybeSingle();
  if (c.error) throw c.error;
  const details = r.details.replace(/\s+/g, " ").slice(0, 300);
  const attempts = n.data.attempts + 1;
  const done = async (values: object) => {
    const u = await s.from("notifications").update({ attempts, ...values }).eq("id", id);
    if (u.error) throw u.error;
  };

  if (!smsOnly && c.data?.whatsapp_verified) {
    try {
      const providerId = await sendWhatsApp(c.data.whatsapp, {
        type: "template",
        template: {
          name: env("WHATSAPP_ALERT_TEMPLATE"), language: { code: "en" },
          components: [{ type: "body", parameters:
            [r.kind, r.customer_phone, details].map((text) => ({ type: "text", text })) }],
        },
      });
      return done({ channel: "whatsapp", status: "sent", provider_id: providerId });
    } catch (e) { console.error(e); }
  }
  if (c.data?.phone_verified) {
    try {
      await sendSms(c.data.phone, `New ${r.kind} from ${r.customer_phone}: ${details}`);
      return done({ channel: "sms", status: "sent" });
    } catch (e) { console.error(e); }
  }
  await done({ status: "failed",
    next_attempt_at: new Date(Date.now() + attempts * 2 * 60_000).toISOString() });
}
