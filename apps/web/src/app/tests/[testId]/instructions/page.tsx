import TestInstructions from "./test-instructions";
export default async function InstructionsPage({params}:{params:Promise<{testId:string}>}) { const {testId}=await params; return <TestInstructions testId={testId}/>; }
