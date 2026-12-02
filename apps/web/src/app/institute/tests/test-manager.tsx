"use client";

import { FormEvent, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type Organization = { organization: { id: string }; role: string };
type Question = { id: string; type: string; status: string };
type TestItem = { id: string; title: string; status: string; currentVersion: number };
export default function TestManager() {
  const [questions,setQuestions]=useState<Question[]>([]);
  const [tests,setTests]=useState<TestItem[]>([]);
  const [title,setTitle]=useState("");
  const [duration,setDuration]=useState("3600");
  const [questionIds,setQuestionIds]=useState("");
  const [organizationId,setOrganizationId]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  async function load(){
    try {
      const orgs=await apiRequest<Organization[]>("/organizations/me",{},true);
      const active=orgs.find(x=>x.role==="INSTITUTE_ADMIN"||x.role==="FACULTY");
      if(!active) throw new Error("An institute administrator or faculty membership is required.");
      setOrganizationId(active.organization.id);
      sessionStorage.setItem("preppilot.organizationId",active.organization.id);
      const [q,t]=await Promise.all([apiRequest<Question[]>("/questions",{},true),apiRequest<TestItem[]>("/tests",{},true)]);
      setQuestions(q);setTests(t);
    } catch(e){setError(e instanceof Error?e.message:"Unable to load institute data");}
  }
  useEffect(()=>{void load();},[]);
  async function create(e:FormEvent){
    e.preventDefault();setBusy(true);setError("");setMessage("");
    try{
      const ids=questionIds.split(/[\n,]+/).map(x=>x.trim()).filter(Boolean);
      if(!ids.length) throw new Error("Enter at least one approved question ID.");
      await apiRequest("/tests",{method:"POST",body:JSON.stringify({title,durationSecs:Number(duration),sections:[{title:"Section 1",position:1,questions:ids.map((questionId,index)=>({questionId,position:index+1}))}]})},true);
      setTitle("");setQuestionIds("");setMessage("Draft test created.");await load();
    }catch(e){setError(e instanceof Error?e.message:"Unable to create test");}finally{setBusy(false);}
  }
  async function publish(id:string){
    setError("");setMessage("");
    try{await apiRequest(`/tests/${id}/publish`,{method:"POST"},true);setMessage("Test published.");await load();}
    catch(e){setError(e instanceof Error?e.message:"Unable to publish test");}
  }
  return <><section className="institute-panel"><h2>Create a test draft</h2><p>Choose approved questions from your institute question bank. This first version creates one section.</p><form className="institute-form" onSubmit={create}><label>Test title<input value={title} onChange={e=>setTitle(e.target.value)} required maxLength={160}/></label><label>Duration in seconds<input type="number" min="60" max="86400" value={duration} onChange={e=>setDuration(e.target.value)} required/></label><label>Approved question IDs<textarea rows={4} value={questionIds} onChange={e=>setQuestionIds(e.target.value)} placeholder="Paste question IDs separated by commas or new lines" required/></label><small>{questions.filter(q=>q.status==="APPROVED").length} approved questions currently visible in this organization</small><button className="institute-action" disabled={busy||!organizationId}>{busy?"Creating…":"Create draft test"}</button></form></section><section className="institute-panel"><h2>Assessment library</h2>{tests.length===0?<p>No tests found yet.</p>:<div className="institute-question-list">{tests.map(t=><article key={t.id}><div><strong>{t.title}</strong><small>{t.id}</small></div><span className="status-pill">{t.status}</span>{t.status==="DRAFT"&&<button className="institute-action" onClick={()=>void publish(t.id)}>Publish</button>}</article>)}</div>}</section>{message&&<p className="institute-success" role="status">{message}</p>}{error&&<p className="institute-error" role="alert">{error}</p>}</>;
}
