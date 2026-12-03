"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";

type Result = {
  attemptId: string;
  testTitle: string;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  timeTakenSecs: number | null;
  score: number;
  totalMarks: number;
  percentage: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  totalQuestions: number;
  sections: Array<{
    id: string;
    title: string;
    score: number;
    correct: number;
    incorrect: number;
    unanswered: number;
    questions: Array<{
      testQuestionId: string;
      position: number;
      marks: number;
      negativeMarks: number;
      response: unknown;
      isCorrect: boolean | null;
      awardedMarks: number;
    }>;
  }>;
};

function duration(seconds: number | null): string {
  if (seconds === null) return "—";
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return minutes ? `${minutes}m ${remaining}s` : `${remaining}s`;
}

export default function StudentResult() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const router = useRouter();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest<Result>(`/results/${attemptId}`, {}, true)
      .then(setResult)
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load result"));
  }, [attemptId]);

  if (error) return <main className="student-shell"><p className="institute-error">{error}</p></main>;
  if (!result) return <main className="student-shell"><p>Loading result…</p></main>;

  return (
    <main className="student-shell">
      <section className="student-result-card">
        <p className="eyebrow">ASSESSMENT COMPLETE</p>
        <h1>{result.testTitle}</h1>
        <p className="student-result-score">{result.score} / {result.totalMarks}</p>
        <p>{result.percentage}% score</p>
        <span className="status-pill">{result.status}</span>
        <div className="student-test-facts">
          <span>{result.correct} correct</span>
          <span>{result.incorrect} incorrect</span>
          <span>{result.unanswered} unanswered</span>
          <span>{result.totalQuestions} questions</span>
          <span>Time taken: {duration(result.timeTakenSecs)}</span>
        </div>
      </section>

      <section className="student-instructions">
        <h2>Section-wise performance</h2>
        {result.sections.map((section) => (
          <article key={section.id} className="student-result-section">
            <h3>{section.title}</h3>
            <p>{section.score} marks · {section.correct} correct · {section.incorrect} incorrect · {section.unanswered} unanswered</p>
            <ol>
              {section.questions.map((question) => (
                <li key={question.testQuestionId}>
                  Question {question.position}: {question.isCorrect === null ? "Not answered" : question.isCorrect ? "Correct" : "Incorrect"}
                  {" · "}{question.awardedMarks} marks
                </li>
              ))}
            </ol>
          </article>
        ))}
        <button className="institute-action" onClick={() => router.push("/student/tests")}>Back to assigned tests</button>
      </section>
    </main>
  );
}
