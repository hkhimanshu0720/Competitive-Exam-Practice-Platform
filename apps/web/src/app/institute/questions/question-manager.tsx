"use client";

import { FormEvent, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type Question = { id: string; type: string; status: string; currentVersion: number };\ntype Organization = { organization: { id: string }; role: string };
export default function QuestionManager() {
  const [questions,setQuestions]=useState<Question[]>([]);
  const [stem,setStem]=useState("");
  const [type,setType]=useState("MCQ_SINGLE");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  async function load(){try{setQuestions(await apiRequest<Question[]>("/questions",{},true));}catch(e){setError(e instanceof Error?e.message:"Unable to load questions");}}
  useEffect(()=>{void load();},[]);
  async function create(e:FormEvent){e.preventDefault();setBusy(true);setError("");setMessage("");try{await apiRequest("/questions",{method:"POST",body:JSON.stringify({type,stem:{text:stem},options:type.startsWith("MCQ")?{items:[]}:undefined})},true);setStem("");setMessage("Question draft created.");await load();}catch(e){setError(e instanceof Error?e.message:"Unable to create question");}finally{setBusy(false);}}
  return <><section className="institute-panel"><h2>Create a question draft</h2><form className="institute-form" onSubmit={create}><label>Question type<select value={type} onChange={e=>setType(e.target.value)}><option value="MCQ_SINGLE">Single-answer MCQ</option><option value="MCQ_MULTIPLE">Multiple-answer MCQ</option><option value="INTEGER">Integer</option><option value="NUMERICAL">Numerical</option></select></label><label>Question statement<textarea value={stem} onChange={e=>setStem(e.target.value)} required rows={4} placeholder="Enter the question statement"/></label><button className="institute-action" disabled={busy}>{busy?"Creating…":"Save draft"}</button></form>{message&&<p className="institute-success" role="status">{message}</p>}{error&&<p className="institute-error" role="alert">{error}</p>}</section><section className="institute-panel"><h2>Institute questions</h2>{questions.length===0?<p>No questions found, or the API is not available for this account.</p>:<div className="institute-question-list">{questions.map(q=><article key={q.id}><div><strong>{q.type.replace("_"," ")}</strong><small>{q.id}</small></div><span className="status-pill">{q.status}</span></article>)}</div>}</section></>;
}
