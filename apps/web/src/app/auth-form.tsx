"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { apiRequest, saveSession } from "@/lib/api";

type Session = { accessToken: string; refreshToken: string; user: { firstName: string; email: string } };

export default function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const isSignup = mode === "sign-up";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const session = await apiRequest<Session>(isSignup ? "/auth/register" : "/auth/login", {
        method: "POST",
        body: JSON.stringify(isSignup ? { firstName, lastName, email, password } : { email, password }),
      });
      saveSession(session);
      window.location.assign("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to authenticate");
    } finally { setBusy(false); }
  }

  return <main className="auth-shell"><Link className="brand" href="/"><span className="brand-mark">P</span> preppilot</Link><section className="auth-card"><div className="eyebrow">{isSignup ? "GET STARTED" : "WELCOME BACK"}</div><h1>{isSignup ? <>Make progress<br/>every day.</> : <>Your next session<br/>starts here.</>}</h1><p>{isSignup ? "Create your account and build a focused practice routine." : "Sign in to continue your preparation journey."}</p><form className="auth-form" onSubmit={submit}>{isSignup && <><label>First name<input value={firstName} onChange={e=>setFirstName(e.target.value)} autoComplete="given-name" required maxLength={80}/></label><label>Last name<input value={lastName} onChange={e=>setLastName(e.target.value)} autoComplete="family-name" maxLength={80}/></label></>}<label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 10 characters" autoComplete={isSignup?"new-password":"current-password"} required minLength={isSignup?10:1} maxLength={128}/></label>{error && <p className="form-error" role="alert">{error}</p>}<button type="submit" className="button-primary" disabled={busy}>{busy ? "Please wait…" : isSignup ? "Create account" : "Sign in"} <span>→</span></button></form><small>{isSignup ? "Already have an account? " : "New to PrepPilot? "}<Link href={isSignup?"/sign-in":"/sign-up"}>{isSignup?"Sign in":"Create an account"}</Link></small></section></main>;
}
