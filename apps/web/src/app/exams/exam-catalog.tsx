"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

type Exam={id:string;category:string;name:string;slug:string;description:string|null};
const labels:Record<string,string>={ENGINEERING:"Engineering",MEDICAL:"Medical",GOVERNMENT:"Government",UNIVERSITY:"University & Management",MANAGEMENT:"University & Management",OTHER:"Other exams"};
export default function ExamCatalog(){const [exams,setExams]=useState<Exam[]>([]);const [error,setError]=useState("");const [loading,setLoading]=useState(true);
useEffect(()=>{apiRequest<Exam[]>("/exams").then(setExams).catch(e=>setError(e instanceof Error?e.message:"Could not load exams")).finally(()=>setLoading(false));},[]);
const grouped=new Map<string,Exam[]>();for(const exam of exams){const key=labels[exam.category]??exam.category;grouped.set(key,[...(grouped.get(key)??[]),exam]);}
return <main className="catalog-shell"><header className="catalog-nav"><Link className="brand" href="/"><span className="brand-mark">P</span> preppilot</Link><Link className="text-link" href="/dashboard">My dashboard ↗</Link></header><section className="catalog-heading"><div className="eyebrow">CHOOSE YOUR DIRECTION</div><h1>What are you<br/><span>preparing for?</span></h1><p>Explore exam categories and find a practice path that fits your goals.</p></section>{error&&<div className="dashboard-notice form-error">{error}</div>}{loading?<p className="empty-state">Loading exam catalog…</p>:exams.length===0?<p className="empty-state">No exams are published yet. Check back soon.</p>:<div className="catalog-grid">{[...grouped.entries()].map(([title,items])=><article className="catalog-card" key={title}><span className="eyebrow">EXAM CATEGORY</span><h2>{title}</h2><div>{items.map(exam=><Link href={`/exams/${exam.slug}`} key={exam.id}>{exam.name}<span>→</span></Link>)}</div></article>)}</div>}<p className="catalog-footnote">Exam information is provided by the platform catalog.</p></main>}
