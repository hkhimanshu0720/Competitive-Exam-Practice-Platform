"use client";

import { FormEvent, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type Organization = { organization: { id: string; name: string }; role: string };
export default function FacultyManager() {
  const [email,setEmail]=useState(""); const [busy,setBusy]=useState(false); const [message,setMessage]=useState(""); const [error,setError]=useState("");
  const [organizationId,setOrganizationId]=useState("");
  useEffect(()=>{ apiRequest<Organization[]>("/organizations/me",{},true).then(items=>{const admin=items.find(x=>x.role==="INSTITUTE_ADMIN")||items[0]; if(admin){setOrganizationId(admin.organization.id);sessionStorage.setItem("preppilot.organizationId",admin.organization.id);}}).catch(e=>setError(e.message)); },[]);
  async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError("");setMessage("");try{await apiRequest("/organizations/invitations",{method:"POST",body:JSON.stringify({email,role:"FACULTY"})},true);setMessage("Invitation created. The invitation token is handled by the API response and delivery workflow.");setEmail("");}catch(e){setError(e instanceof Error?e.message:"Unable to create invitation");}finally{setBusy(false);}}
  return <section className="institute-panel"><h2>Invite a faculty member</h2><p>Send an organization invitation to a faculty member. You need institute administrator access.</p><form className="institute-form" onSubmit={submit}><label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="faculty@example.com"/></label><button className="institute-action" disabled={busy||!organizationId}>{busy?"Sending…":"Create faculty invitation"}</button></form>{message&&<p className="institute-success" role="status">{message}</p>}{error&&<p className="institute-error" role="alert">{error}</p>}</section>;
}
