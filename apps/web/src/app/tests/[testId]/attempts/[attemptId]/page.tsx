import TestPlayer from "./test-player";
export default async function AttemptPage({params}:{params:Promise<{testId:string;attemptId:string}>}) { const {attemptId}=await params; return <TestPlayer attemptId={attemptId}/>; }
