import ExamDetail from "./exam-detail";
export default async function ExamDetailPage({params}:{params:Promise<{slug:string}>}) { const {slug}=await params; return <ExamDetail slug={slug}/>; }
