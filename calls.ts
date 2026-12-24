import { db, env, sendSms, toKenyanE164 } from "./shop";
import { runTool } from "./agent";

export async function logCall(message: any, status: "answered" | "transferred" | "missed", summary?: string) {
  const s = db();
  const owner = env("SHOP_OWNER_ID");
  const number = message.call?.customer?.number ?? "";
  const caller = toKenyanE164(number) ?? (number || "unknown");
  const start = Date.parse(message.startedAt ?? message.call?.startedAt ?? "");
  const end = Date.parse(message.endedAt ?? message.call?.endedAt ?? "");
  const saved = await s.from("call_logs").insert({
    owner_id: owner, provider_id: message.call.id, caller, status, summary,
    seconds: start && end ? Math.round((end - start) / 1000) : 0,
  });
  if (saved.error?.code === "23505") return; // already logged
  if (saved.error) throw saved.error;
  if (status !== "missed") return;

  const convo = await s.from("conversations")
    .upsert({ owner_id: owner, customer_phone: caller, channel: "call" },
      { onConflict: "owner_id,customer_phone,channel" })
    .select("id, owner_id, customer_phone").single();
  if (convo.error) throw convo.error;
  // Reuses the alert pipeline: WhatsApp, then SMS, with retries
  await runTool("create_request",
    { kind: "callback", details: `Missed call from ${caller}. Please call back.` }, convo.data);
}

/** One SMS summary each evening, after 6 pm Kenyan time. */
export async function sendDailyReport() {
  const s = db();
  const owner = env("SHOP_OWNER_ID");
  const local = new Date(Date.now() + 3 * 3600_000);
  if (local.getUTCHours() < 18) return;
  const day = local.toISOString().slice(0, 10);
  const since = `${day}T00:00:00+03:00`;

  const contact = await s.from("owner_contacts").select("phone, phone_verified").eq("owner_id", owner).maybeSingle();
  if (!contact.data?.phone_verified) return;

  const calls = (statuses: string[]) => s.from("call_logs").select("*", { count: "exact", head: true })
    .eq("owner_id", owner).in("status", statuses).gte("created_at", since);
  const [answered, missed, texts] = await Promise.all([
    calls(["answered", "transferred"]), calls(["missed"]),
    s.from("messages").select("id, conversations!inner(owner_id)", { count: "exact", head: true })
      .eq("conversations.owner_id", owner).in("sender", ["agent", "owner"])
      .not("sent_at", "is", null).gte("created_at", since),
  ]);
  if (answered.error || missed.error || texts.error) throw new Error("Report counts failed");

  // Claim the day first so two cron runs cannot both send
  const claim = await s.from("shop_settings").update({ report_sent_on: day })
    .eq("owner_id", owner).or(`report_sent_on.is.null,report_sent_on.lt.${day}`).select("owner_id");
  if (!claim.data?.length) return;
  try {
    await sendSms(contact.data.phone,
      `Today: ${answered.count} calls answered, ${missed.count} missed, ${texts.count} text replies sent.`);
  } catch (e) {
    await s.from("shop_settings").update({ report_sent_on: null }).eq("owner_id", owner);
    throw e;
  }
}
