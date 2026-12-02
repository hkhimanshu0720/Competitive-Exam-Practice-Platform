"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
type Organization={organization:{id:string;name:string};role:string};
export default function OrganizationSwitcher(){
 const [items,setItems]=useState<Organization[]>([]);const [selected,setSelected]=useState("");const [error,setError]=useState("");
 useEffect(()=>{apiRequest<Organization[]>("/organizations/me",{},true).then(orgs=>{setItems(orgs);const saved=sessionStorage.getItem("preppilot.organizationId");const active=orgs.find(x=>x.organization.id===saved)||orgs[0];if(active){setSelected(active.organization.id);sessionStorage.setItem("preppilot.organizationId",active.organization.id);}}).catch(e=>setError(e instanceof Error?e.message:"Unable to load organizations"));},[]);
 function change(id:string){setSelected(id);sessionStorage.setItem("preppilot.organizationId",id);window.location.reload();}
 if(items.length<2)return error?<small className="institute-error">{error}</small>:null;
 return <label className="organization-switcher">Active institute<select aria-label="Active institute" value={selected} onChange={e=>change(e.target.value)}>{items.map(x=><option key={x.organization.id} value={x.organization.id}>{x.organization.name} · {x.role.replace("_"," ")}</option>)}</select></label>;
}
