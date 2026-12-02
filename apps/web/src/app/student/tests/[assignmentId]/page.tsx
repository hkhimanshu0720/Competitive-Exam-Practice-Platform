"use client";
import {useEffect,useState} from "react";
import {useParams,useRouter} from "next/navigation";
import {apiRequest} from "@/lib/api";
type Assignment={id:string;startsAt:string|null;endsAt:string|null;maxAttempts:number;testVersion:{durationSecs:number;totalMarks:string|number;test:{title:string;description?:string|null}};_count:{attempts:number}};
export default function TestInstructions(){
 const params=useParams<{assignmentId:string}>();const router=useRouter();const [item,setItem]=useState<Assignment|null>(null);const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 useEffect(()=>{apiRequest<Assignment[]>("/tests/assigned",{},true).then(xs=>{const found=xs.find(x=>x.id===params.assignmentId);if(!found)throw new Error("This test assignment is unavailable.");setItem(found)}).catch(e=>setError(e instanceof Error?e.message:"Unable to load instructions"))},[params.assignmentId]);
 async function start(){setBusy(true);setError("");try{const attempt=await apiRequest<{id:string}>(`/tests/assignments/${params.assignmentId}/start`,{method:"POST"},true);router.push(`/student/attempts/${attempt.id}`)}catch(e){setError(e instanceof Error?e.message:"Unable to start test")}finally{setBusy(false)}}
 if(error)return <main className="student-shell"><p className="institute-error">{error}</p></main>;
 if(!item)return <main className="student-shell"><p>Loading instructions…</p></main>;
 return <main className="student-shell"><p className="eyebrow">BEFORE YOU BEGIN</p><section className="student-instructions"><h1>{item.testVersion.test.title}</h1><p>{item.testVersion.test.description||"Please read the instructions carefully before starting."}</p><div className="student-test-facts"><span>{Math.ceil(item.testVersion.durationSecs/60)} minutes</span><span>{item.testVersion.totalMarks} marks</span><span>{item.maxAttempts} maximum attempts</span></div><h2>Instructions</h2><ul><li>The timer starts as soon as you begin the test.</li><li>Your answers are saved to the server when you select or enter a response.</li><li>The test is automatically closed when the timer expires.</li><li>You cannot resume an attempt after it has been submitted.</li><li>Do not close the browser until your submission is confirmed.</li></ul><button className="institute-action" disabled={busy} onClick={()=>void start()}>{busy?"Starting…":"I understand — start test"}</button></section></main>
}
