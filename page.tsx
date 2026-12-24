"use client";
import { useEffect, useState } from "react";
import { supabase } from "./shell";

const ranges = { Today: 0, "7 days": 6, "30 days": 29 };
const when = (t: string) => new Date(t).toLocaleString("en-KE",
  { timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function Reports() {
  const [range, setRange] = useState<keyof typeof ranges>("Today");
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    async function load() {
      const day = new Date(Date.now() + 3 * 3600_000 - ranges[range] * 86400_000).toISOString().slice(0, 10);
      const since = `${day}T00:00:00+03:00`;
      const calls = (s: string[]) => supabase.from("call_logs").select("*", { count: "exact", head: true })
        .in("status", s).gte("created_at", since);
      const r = await Promise.all([
        calls(["answered", "transferred"]),
        calls(["missed"]),
        supabase.from("messages").select("*", { count: "exact", head: true })
          .in("sender", ["agent", "owner"]).not("sent_at", "is", null).gte("created_at", since),
        supabase.from("messages").select("*", { count: "exact", head: true })
          .eq("sender", "customer").is("handled_at", null).gte("created_at", since),
        supabase.from("call_logs").select("*").gte("created_at", since)
          .order("created_at", { ascending: false }).limit(20),
        supabase.from("requests").select("*").in("status", ["new", "in_progress"])
          .order("created_at", { ascending: false }).limit(20),
      ]);
      if (!live) return;
      const failed = r.find((x) => x.error);
      if (failed) return setError(failed.error!.message);
      setError("");
      setData({ answered: r[0].count, missed: r[1].count, texts: r[2].count, waiting: r[3].count,
        calls: r[4].data, requests: r[5].data });
    }
    load();
    const timer = setInterval(load, 30_000);
    return () => { live = false; clearInterval(timer); };
  }, [range]);

  async function done(id: number) {
    const r = await supabase.from("requests").update({ status: "done" }).eq("id", id);
    if (r.error) return setError(r.error.message);
    setData({ ...data, requests: data.requests.filter((x: any) => x.id !== id) });
  }

  return (
    <main>
      <h1>Reports</h1>
      <div className="tabs">{Object.keys(ranges).map((k) =>
        <button key={k} aria-pressed={k === range} onClick={() => setRange(k as keyof typeof ranges)}>{k}</button>)}</div>
      <p role="alert">{error}</p>
      {!data ? <p>Loading…</p> : (<>
        <div className="stats">
          <div><strong>{data.answered}</strong>Calls answered</div>
          <div className={data.missed ? "warn" : ""}><strong>{data.missed}</strong>Calls missed</div>
          <div><strong>{data.texts}</strong>Text replies sent</div>
          <div className={data.waiting ? "warn" : ""}><strong>{data.waiting}</strong>Texts waiting</div>
        </div>
        <h2>Needs your attention</h2>
        {data.requests.length === 0 && <p>Nothing open.</p>}
        {data.requests.map((q: any) => (
          <article key={q.id}>
            <b>{q.kind}</b> <small>{when(q.created_at)}</small>
            <p>{q.details}</p>
            <a href={`tel:${q.customer_phone}`}>{q.customer_phone}</a>
            <button onClick={() => done(q.id)}>Mark done</button>
          </article>
        ))}
        <h2>Recent calls</h2>
        {data.calls.length === 0 && <p>No calls in this period.</p>}
        {data.calls.map((c: any) => (
          <article key={c.id} className={c.status === "missed" ? "warn" : ""}>
            <b>{c.caller}</b> <small>{c.status}, {c.seconds}s, {when(c.created_at)}</small>
            {c.summary && <p>{c.summary}</p>}
          </article>
        ))}
      </>)}
    </main>
  );
}
