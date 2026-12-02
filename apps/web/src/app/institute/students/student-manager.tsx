"use client";

import { FormEvent, useState } from "react";
import { apiRequest } from "@/lib/api";

export default function StudentManager(){
 const [email,setEmail]=useState("");const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError("");setMessage("");try{await apiRequest("/organizations/invitations",{method:"POST",body:JSON.stringify({email,role:"STUDENT"})},true);setMessage("Student invitation created. The configured invitation delivery process will notify the recipient.");setEmail("");}catch(e){setError(e instanceof Error?e.message:"Unable to create student invitation");}finally{setBusy(false);}}
 return <section className="institute-panel"><h2>Invite a student</h2><p>Invite a learner to join this institute. Administrator permission is required.</p><form className="institute-form" onSubmit={submit}><label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="student@example.com"/></label><button className="institute-action" disabled={busy}>{busy?"Creating invitation…":"Invite student"}</button></form>{message&&<p className="institute-success" role="status">{message}</p>}{error&&<p className="institute-error" role="alert">{error}</p>}</section>;
}
