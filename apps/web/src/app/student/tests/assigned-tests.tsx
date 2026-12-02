"use client";
import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import {apiRequest} from "@/lib/api";
type Assignment={id:string;startsAt:string|null;endsAt:string|null;maxAttempts:number;createdAt:string;testVersion:{id:string;version:number;durationSecs:number;totalMarks:string|number;test:{id:string;title:string;description?:string|null}};_count:{attempts:number}};
export default function AssignedTests(){
 const [items,setItems]=useState<Assignment[]>([]);const [error,setError]=useState("");const [loading,setLoading]=useState(true);const router=useRouter();
 useEffect(()=>{let live=true;apiRequest<Assignment[]>("/tests/assigned",{},true).then(x=>{if(live)setItems(x)}).catch(e=>{if(live)setError(e instanceof Error?e.message:"Unable to load assigned tests")}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[]);
 return <section className="student-test-grid">{loading?<p>Loading your tests…</p>:error?<p className="institute-error">{error}</p>:items.length===0?<div className="student-empty"><h2>No active assignments</h2><p>Your institute's available test assignments will appear here.</p></div>:items.map(a=><article className="student-test-card" key={a.id}><div className="student-test-top"><span className="status-pill">Assigned</span><small>Version {a.testVersion.version}</small></div><h2>{a.testVersion.test.title}</h2><p>{a.testVersion.test.description||"An assessment assigned by your institute."}</p><div className="student-test-facts"><span>{Math.round(a.testVersion.durationSecs/60)} min</span><span>{a.testVersion.totalMarks} marks</span><span>{a.maxAttempts} attempt{a.maxAttempts===1?"":"s"} allowed</span></div><button className="institute-action" onClick={()=>router.push(`/student/tests/${a.id}`)}>View instructions</button></article>)}</section>
}
