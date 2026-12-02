import StudentDirectory from "./student-directory";
import StudentManager from "./student-manager";
export default function InstituteStudentsPage() {
  return <div className="institute-page"><p className="eyebrow">PEOPLE</p><h1>Students</h1><p className="page-lead">Invite learners and manage students in your active institute.</p><StudentManager /><StudentDirectory /></div>;
}
