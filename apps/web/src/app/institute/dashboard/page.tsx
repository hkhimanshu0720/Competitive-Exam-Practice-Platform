const metrics = [
  { label: "Enrolled students", value: "—", note: "Live data will appear after API integration" },
  { label: "Faculty members", value: "—", note: "Organization membership" },
  { label: "Published tests", value: "—", note: "Published assessments" },
  { label: "Questions in bank", value: "—", note: "Approved questions" },
];

export default function InstituteDashboardPage() {
  return (
    <div className="institute-page">
      <header className="institute-heading">
        <div><p className="eyebrow">INSTITUTE WORKSPACE</p><h1>Overview</h1><p>Manage your learning community, assessments, and question content.</p></div>
        <span className="status-pill">Workspace preview</span>
      </header>
      <section className="institute-metrics" aria-label="Institute metrics">
        {metrics.map((metric) => <article className="institute-metric" key={metric.label}><p>{metric.label}</p><strong>{metric.value}</strong><small>{metric.note}</small></article>)}
      </section>
      <section className="institute-panel">
        <div><p className="eyebrow">GET STARTED</p><h2>Set up your institute workspace</h2><p>Use the sections on the left to manage people, build your question bank, and prepare tests.</p></div>
        <div className="setup-list">
          <div><span>01</span><p><strong>Invite your team</strong><small>Add faculty and administrators to collaborate.</small></p></div>
          <div><span>02</span><p><strong>Build your question bank</strong><small>Create and review questions for your exams.</small></p></div>
          <div><span>03</span><p><strong>Create an assessment</strong><small>Organize questions into sections and publish a test.</small></p></div>
        </div>
      </section>
    </div>
  );
}
