"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [f, setF] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [install, setInstall] = useState<any>(null);

  useEffect(() => {
    navigator.serviceWorker?.register("/sw.js").catch(console.error);
    const onPrompt = (e: Event) => { e.preventDefault(); setInstall(e); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const { data } = supabase.auth.onAuthStateChange((_, session) => setSignedIn(!!session));
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); data.subscription.unsubscribe(); };
  }, []);

  if (path === "/offline") return <>{children}</>;
  return (<>
    <header>
      <b>Shop agent</b>
      {signedIn && <nav>
        {[["/", "Reports"], ["/stock", "Stock"], ["/settings", "Settings"]].map(([href, label]) =>
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}
      </nav>}
      {install && <button onClick={() => { install.prompt(); setInstall(null); }}>Install app</button>}
      {signedIn && <button onClick={() => supabase.auth.signOut()}>Sign out</button>}
    </header>
    {signedIn === null ? <main>Loading…</main> : signedIn ? children : (
      <main>
        <h1>Sign in</h1>
        <input type="email" placeholder="Email" aria-label="Email" value={f.email}
          onChange={(e) => setF({ ...f, email: e.target.value })} />
        <input type="password" placeholder="Password" aria-label="Password" value={f.password}
          onChange={(e) => setF({ ...f, password: e.target.value })} />
        <button className="primary" onClick={async () => {
          const r = await supabase.auth.signInWithPassword(f);
          setError(r.error?.message ?? "");
        }}>Sign in</button>
        <p role="alert">{error}</p>
      </main>
    )}
  </>);
}
