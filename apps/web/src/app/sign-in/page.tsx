import Link from "next/link";

export default function SignInPage() {
  return <main className="auth-shell"><Link className="brand" href="/"><span className="brand-mark">P</span> preppilot</Link><section className="auth-card"><div className="eyebrow">WELCOME BACK</div><h1>Your next session<br/>starts here.</h1><p>Sign in to continue your preparation journey.</p><form className="auth-form"><label>Email address<input type="email" placeholder="you@example.com" autoComplete="email" required /></label><label>Password<input type="password" placeholder="Enter your password" autoComplete="current-password" required /></label><button type="button" className="button-primary" disabled>Authentication coming soon <span>→</span></button></form><small>Authentication API integration is the next frontend milestone.</small></section></main>;
}
