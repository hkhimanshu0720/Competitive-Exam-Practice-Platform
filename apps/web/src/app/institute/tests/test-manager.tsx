"use client";

import { FormEvent, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type Organization = { organization: { id: string }; role: string };
type Question = { id: string; type: string; status: string };
type TestItem = { id: string; title: string; status: string; currentVersion: number };\ntype Student = { id: string; user: { id: string; firstName: string; lastName?: string|null; email: string } };\ntype Members = { items: Array<{ id: string; role: string; user: Student["user"] }> };\ntype Assignment = { id: string; startsAt: string|null; endsAt: string|null; maxAttempts: number; recipients: Array<{userId:string}>; testVersion: { test: { title:string } }; _count:{attempts:number} };
export default function TestManager() {
  const [questions,setQuestions]=useState<Question[]>([]);
  const [tests,setTests]=useState<TestItem[]>([]);\n  const [students,setStudents]=useState<Student[]>([]);\n  const [assignments,setAssignments]=useState<Assignment[]>([]);\n  const [selectedTest,setSelectedTest]=useState("");\n  const [selectedStudents,setSelectedStudents]=useState<string[]>([]);\n  const [assignAll,setAssignAll]=useState(false);\n  const [startsAt,setStartsAt]=useState("");\n  const [endsAt,setEndsAt]=useState("");\n  const [maxAttempts,setMaxAttempts]=useState("1");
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
  async function assign(e:FormEvent){
    e.preventDefault();setBusy(true);setError("");setMessage("");
    try{
      if(!selectedTest) throw new Error("Choose a published test.");
      if(!assignAll&&!selectedStudents.length) throw new Error("Select at least one student or choose all students.");
      await apiRequest(`/tests/${selectedTest}/assign`,{method:"POST",body:JSON.stringify({assignToAllStudents:assignAll,studentIds:assignAll?undefined:selectedStudents,startsAt:startsAt?new Date(startsAt).toISOString():undefined,endsAt:endsAt?new Date(endsAt).toISOString():undefined,maxAttempts:Number(maxAttempts)})},true);
      setSelectedStudents([]);setMessage("Test assignment created.");await load();
    }catch(e){setError(e instanceof Error?e.message:"Unable to assign test");}finally{setBusy(false);}
  }
  return <><section className="institute-panel"><h2>Create a test draft</h2><p>Choose approved questions from your institute question bank. This first version creates one section.</p><form className="institute-form" onSubmit={create}><label>Test title<input value={title} onChange={e=>setTitle(e.target.value)} required maxLength={160}/></label><label>Duration in seconds<input type="number" min="60" max="86400" value={duration} onChange={e=>setDuration(e.target.value)} required/></label><label>Approved question IDs<textarea rows={4} value={questionIds} onChange={e=>setQuestionIds(e.target.value)} placeholder="Paste question IDs separated by commas or new lines" required/></label><small>{questions.filter(q=>q.status==="APPROVED").length} approved questions currently visible in this organization</small><button className="institute-action" disabled={busy||!organizationId}>{busy?"Creating…":"Create draft test"}</button></form></section><section className="institute-panel"><h2>Assessment library</h2>{tests.length===0?<p>No tests found yet.</p>:<div className="institute-question-list">{tests.map(t=><article key={t.id}><div><strong>{t.title}</strong><small>{t.id}</small></div><span className="status-pill">{t.status}</span>{t.status==="DRAFT"&&<button className="institute-action" onClick={()=>void publish(t.id)}>Publish</button>}</article>)}</div>}</section><section className="institute-panel"><h2>Assign a published test</h2><form className="institute-form" onSubmit={assign}><label>Published test<select value={selectedTest} onChange={e=>setSelectedTest(e.target.value)} required><option value="">Select a test</option>{tests.filter(t=>t.status==="PUBLISHED").map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label><label className="institute-checkbox"><input type="checkbox" checked={assignAll} onChange={e=>setAssignAll(e.target.checked)}/> Assign to all institute students ({students.length})</label>{!assignAll&&<fieldset className="student-picker"><legend>Select students</legend>{students.length===0?<small>No students in this institute yet.</small>:students.map(s=><label key={s.id} className="institute-checkbox"><input type="checkbox" checked={selectedStudents.includes(s.user.id)} onChange={e=>setSelectedStudents(old=>e.target.checked?[...old,s.user.id]:old.filter(id=>id!==s.user.id))}/>{s.user.firstName} {s.user.lastName??""} · {s.user.email}</label>)}</fieldset>}<label>Starts at (optional)<input type="datetime-local" value={startsAt} onChange={e=>setStartsAt(e.target.value)}/></label><label>Ends at (optional)<input type="datetime-local" value={endsAt} onChange={e=>setEndsAt(e.target.value)}/></label><label>Maximum attempts<input type="number" min="1" max="20" value={maxAttempts} onChange={e=>setMaxAttempts(e.target.value)}/></label><button className="institute-action" disabled={busy||!tests.some(t=>t.status==="PUBLISHED")}>{busy?"Assigning…":"Create assignment"}</button></form></section><section className="institute-panel"><h2>Assignments</h2>{assignments.length===0?<p>No test assignments yet.</p>:<div className="institute-question-list">{assignments.map(a=><article key={a.id}><div><strong>{a.testVersion.test.title}</strong><small>{a.recipients.length} students · {a._count.attempts} attempts · {a.maxAttempts} allowed</small></div><span className="status-pill">{a.startsAt?new Date(a.startsAt).toLocaleString():"Available now"}</span></article>)}</div>}</section>{message&&<p className="institute-success" role="status">{message}</p>}{error&&<p className="institute-error" role="alert">{error}</p>}</>;
}
