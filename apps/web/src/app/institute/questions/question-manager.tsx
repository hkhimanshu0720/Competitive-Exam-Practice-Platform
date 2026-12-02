"use client";

import { FormEvent, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type Question = { id: string; type: string; status: string; currentVersion: number };
type Organization = { organization: { id: string }; role: string };

export default function QuestionManager() {
  const [questions,setQuestions]=useState<Question[]>([]);
  const [stem,setStem]=useState("");
  const [type,setType]=useState("MCQ_SINGLE");
  const [options,setOptions]=useState('{"items":[{"id":"A","text":"Option A"},{"id":"B","text":"Option B"}]}');
  const [answerKey,setAnswerKey]=useState('{"correctOptionIds":["A"]}');
  const [role,setRole]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");

  async function load(){
    try {
      const orgs=await apiRequest<Organization[]>("/organizations/me",{},true);
      const active=orgs.find(x=>x.role==="INSTITUTE_ADMIN"||x.role==="FACULTY");
      if(!active) throw new Error("Institute administrator or faculty access is required.");
      sessionStorage.setItem("preppilot.organizationId",active.organization.id);
      setRole(active.role);
      setQuestions(await apiRequest<Question[]>("/questions",{},true));
    } catch(e) { setError(e instanceof Error?e.message:"Unable to load questions"); }
  }
  useEffect(()=>{void load();},[]);

  async function create(e:FormEvent){
    e.preventDefault();setBusy(true);setError("");setMessage("");
    try {
      let parsedOptions:Record<string,unknown>|undefined;
      if(type.startsWith("MCQ")) parsedOptions=JSON.parse(options);
      const parsedAnswer=JSON.parse(answerKey) as Record<string,unknown>;
      await apiRequest("/questions",{method:"POST",body:JSON.stringify({type,stem:{text:stem},options:parsedOptions,answerKey:parsedAnswer})},true);
      setStem("");setMessage("Question draft created. Submit it for review when ready.");await load();
    } catch(e) { setError(e instanceof Error?e.message:"Unable to create question. Check your JSON fields."); }
    finally { setBusy(false); }
  }

  async function action(id:string,kind:"submit-review"|"approve"|"request-changes"){
    setError("");setMessage("");
    try { await apiRequest(`/questions/${id}/${kind}`,{method:"POST"},true);setMessage(kind==="submit-review"?"Question submitted for review.":kind==="approve"?"Question approved.":"Changes requested; question returned to draft.");await load(); }
    catch(e){setError(e instanceof Error?e.message:"Question action failed");}
  }

  return <>
    <section className="institute-panel">
      <h2>Create a question draft</h2>
      <form className="institute-form" onSubmit={create}>
        <label>Question type<select value={type} onChange={e=>setType(e.target.value)}><option value="MCQ_SINGLE">Single-answer MCQ</option><option value="MCQ_MULTIPLE">Multiple-answer MCQ</option><option value="INTEGER">Integer</option><option value="NUMERICAL">Numerical</option></select></label>
        <label>Question statement<textarea value={stem} onChange={e=>setStem(e.target.value)} required rows={4} placeholder="Enter the question statement"/></label>
        {type.startsWith("MCQ")&&<label>Options JSON<textarea value={options} onChange={e=>setOptions(e.target.value)} rows={4} required/></label>}
        <label>Answer key JSON<textarea value={answerKey} onChange={e=>setAnswerKey(e.target.value)} rows={3} required/></label>
        <small>MCQ example: {"{\"correctOptionIds\":[\"A\"]}"} · Numerical example: {"{\"value\":42}"}</small>
        <button className="institute-action" disabled={busy}>{busy?"Creating…":"Save draft"}</button>
      </form>
    </section>
    <section className="institute-panel">
      <h2>Institute questions</h2>
      {questions.length===0?<p>No questions found yet.</p>:<div className="institute-question-list">{questions.map(q=><article key={q.id}>
        <div><strong>{q.type.replace("_"," ")}</strong><small>{q.id}</small></div><span className="status-pill">{q.status}</span>
        {q.status==="DRAFT"&&<button className="institute-action" onClick={()=>void action(q.id,"submit-review")}>Submit for review</button>}
        {q.status==="IN_REVIEW"&&role==="INSTITUTE_ADMIN"&&<><button className="institute-action" onClick={()=>void action(q.id,"approve")}>Approve</button><button className="institute-action secondary" onClick={()=>void action(q.id,"request-changes")}>Request changes</button></>}
      </article>)}</div>}
    </section>
    {message&&<p className="institute-success" role="status">{message}</p>}
    {error&&<p className="institute-error" role="alert">{error}</p>}
  </>;
}
