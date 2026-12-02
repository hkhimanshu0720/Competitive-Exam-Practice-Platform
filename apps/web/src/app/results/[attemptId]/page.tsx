import ResultDetail from "./result-detail";
export default async function ResultPage({params}:{params:Promise<{attemptId:string}>}) { const {attemptId}=await params; return <ResultDetail attemptId={attemptId}/>; }
