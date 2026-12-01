const examGroups = [
  { title: "Engineering", exams: ["JEE Main", "JEE Advanced", "GATE"] },
  { title: "Medical", exams: ["NEET"] },
  { title: "Government", exams: ["SSC", "Banking", "Railway"] },
  { title: "University & Management", exams: ["CUET", "CAT", "Other exams"] },
];

const features = [
  { number: "01", title: "Practice with purpose", description: "Attempt structured tests built around the exam pattern and syllabus you are preparing for." },
  { number: "02", title: "Understand your progress", description: "Review scores, accuracy, time spent, and topic-wise performance after every attempt." },
  { number: "03", title: "Learn together", description: "Institutes can organize question banks, assign tests, and support their students in one workspace." },
];

export default function HomePage() {
  return (
    <main>
      <nav className="nav shell">
        <a className="brand" href="#" aria-label="PrepPilot home"><span className="brand-mark">P</span> preppilot</a>
        <div className="nav-links"><a href="#exams">Exams</a><a href="#platform">Platform</a><a href="#institutes">For institutes</a></div>
        <a className="nav-cta" href="#get-started">Get started <span aria-hidden="true">↗</span></a>
      </nav>

      <section className="hero shell">
        <div className="hero-copy">
          <div className="eyebrow"><span className="pulse" /> YOUR NEXT CHAPTER STARTS HERE</div>
          <h1>Prepare smarter.<br /><span>Go further.</span></h1>
          <p className="hero-description">A calmer, clearer way to prepare for the exams that shape your future. Practice with intent, track your growth, and keep moving forward.</p>
          <div className="hero-actions"><a className="button-primary" href="#exams">Explore exams <span>→</span></a><a className="text-link" href="#platform">Discover the platform <span>↗</span></a></div>
          <div className="hero-note"><div className="avatar-stack"><i>J</i><i>N</i><i>S</i><i>+</i></div><span>Built for independent learners<br />and ambitious institutes</span></div>
        </div>
        <div className="hero-art" aria-label="Illustration of a student study dashboard">
          <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
          <div className="study-card">
            <div className="study-top"><span className="mini-brand"><b>P</b> YOUR STUDY SPACE</span><span className="live-tag">● LIVE</span></div>
            <div className="study-heading">Your progress, at a glance</div>
            <div className="progress-row"><div><small>WEEKLY FOCUS</small><strong>12.5 <em>hrs</em></strong></div><div className="progress-ring"><span>78<small>%</small></span></div></div>
            <div className="chart-label"><span>STUDY ACTIVITY</span><span>THIS WEEK</span></div>
            <div className="bars" aria-hidden="true">{[36,54,44,76,61,91,68].map((height, index) => <i key={index} style={{ height: height + "%" }} />)}</div>
            <div className="study-footer"><span>MON&nbsp;&nbsp; TUE&nbsp;&nbsp; WED&nbsp;&nbsp; THU&nbsp;&nbsp; FRI&nbsp;&nbsp; SAT&nbsp;&nbsp; SUN</span><b>Keep it up ↗</b></div>
          </div>
          <div className="floating-note note-top"><span className="note-icon">✳</span><span><b>Small steps.</b><br />Big momentum.</span></div>
          <div className="floating-note note-bottom"><span className="note-icon check">✓</span><span><b>One test at a time</b><br />Progress adds up.</span></div>
          <div className="art-spark spark-one">✳</div><div className="art-spark spark-two">✦</div>
        </div>
      </section>

      <section className="trust-strip"><div className="shell trust-inner"><span>ONE PLATFORM. MANY POSSIBILITIES.</span><div>JEE <i>•</i> NEET <i>•</i> SSC <i>•</i> BANKING <i>•</i> GATE <i>•</i> CUET <i>•</i> CAT</div></div></section>

      <section className="section shell" id="exams">
        <div className="section-heading"><div><div className="eyebrow">FIND YOUR FOCUS</div><h2>One destination.<br /><span>Every ambition.</span></h2></div><p>Wherever you want to go next, build a preparation plan that helps you get there.</p></div>
        <div className="exam-grid">{examGroups.map((group) => <article className="exam-card" key={group.title}><div className="card-arrow">↗</div><h3>{group.title}</h3><div className="exam-tags">{group.exams.map((exam) => <span key={exam}>{exam}</span>)}</div></article>)}</div>
      </section>

      <section className="platform-section" id="platform"><div className="shell platform-inner"><div><div className="eyebrow">MADE FOR THE LONG GAME</div><h2>Better preparation<br />is a <span>practice.</span></h2><p>Great outcomes are built one focused session at a time. PrepPilot brings your practice, feedback, and momentum into one thoughtfully designed space.</p><a className="button-light" href="#get-started">See what you can do <span>→</span></a></div><div className="feature-list">{features.map((feature) => <article key={feature.number}><span>{feature.number}</span><div><h3>{feature.title}</h3><p>{feature.description}</p></div><b>↗</b></article>)}</div></div></section>

      <section className="institute-section shell" id="institutes"><div className="institute-mark">✳</div><div><div className="eyebrow">FOR INSTITUTES & EDUCATORS</div><h2>Your students.<br /><span>One shared direction.</span></h2><p>Bring your faculty, question bank, test schedules, and student progress together with organization workspaces designed for teaching teams.</p></div><a className="button-primary" href="#get-started">Explore institute tools <span>→</span></a></section>

      <section className="closing shell" id="get-started"><div className="closing-card"><div className="eyebrow">THE NEXT STEP IS YOURS</div><h2>Make every practice<br />session <span>count.</span></h2><p>Your goals deserve a platform built around progress.</p><a className="button-light" href="mailto:hello@preppilot.example">Get in touch <span>↗</span></a><div className="closing-decoration">P</div></div></section>

      <footer className="footer shell"><a className="brand" href="#"><span className="brand-mark">P</span> preppilot</a><span>Practice with purpose. Progress with confidence.</span><small>© {new Date().getFullYear()} PrepPilot. Built for what’s next.</small></footer>
    </main>
  );
}
