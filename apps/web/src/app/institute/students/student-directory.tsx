"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import "./directory.css";

type Member = { id:string; role:string; createdAt:string; user:{id:string;email:string;firstName:string;lastName?:string|null;status:string} };
type Page = {items:Member[];page:number;pageSize:number;total:number;totalPages:number};
export default function StudentDirectory(){
 const [data,setData]=useState<Page|null>(null);const [page,setPage]=useState(1);const [error,setError]=useState("");const [loading,setLoading]=useState(true);const [search,setSearch]=useState("");
 useEffect(()=>{let alive=true;setLoading(true);apiRequest<Page>(`/organizations/members?page=${page}&pageSize=50`,{},true).then(v=>{if(alive)setData(v)}).catch(e=>{if(alive)setError(e instanceof Error?e.message:"Unable to load members")}).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false}},[page]);
 const students=(data?.items??[]).filter(x=>x.role==="STUDENT").filter(x=>`${x.user.firstName} ${x.user.lastName??""} ${x.user.email}`.toLowerCase().includes(search.toLowerCase()));
 return <section className="institute-panel"><div className="directory-toolbar"><h2>Student directory</h2><input aria-label="Search students" placeholder="Search name or email" value={search} onChange={e=>setSearch(e.target.value)}/></div>{loading?<p>Loading students…</p>:error?<p className="institute-error" role="alert">{error}</p>:students.length===0?<p>No students found in this organization.</p>:<div className="institute-table-wrap"><table className="institute-table"><thead><tr><th>Student</th><th>Email</th><th>Joined</th><th>Status</th></tr></thead><tbody>{students.map(m=><tr key={m.id}><td>{m.user.firstName} {m.user.lastName??""}</td><td>{m.user.email}</td><td>{new Date(m.createdAt).toLocaleDateString()}</td><td>{m.user.status}</td></tr>)}</tbody></table></div>}<div className="directory-pagination"><span>{data?.total??0} organization members · page {data?.page??page} of {data?.totalPages??1}</span><button className="institute-action secondary" disabled={page<=1||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="institute-action secondary" disabled={!data||page>=data.totalPages||loading} onClick={()=>setPage(p=>p+1)}>Next</button></div></section>;
}
