import Link from "next/link";
import "./institute.css";
import OrganizationSwitcher from "./organization-switcher";

const navigation = [
  { href: "/institute/dashboard", label: "Overview" },
  { href: "/institute/students", label: "Students" },
  { href: "/institute/faculty", label: "Faculty" },
  { href: "/institute/questions", label: "Question bank" },
  { href: "/institute/tests", label: "Tests" },
];

export default function InstituteLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="institute-shell">
      <aside className="institute-sidebar">
        <Link className="institute-brand" href="/institute/dashboard">PrepPilot <span>INSTITUTE</span></Link>
        <nav aria-label="Institute navigation">
          {navigation.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}
        </nav>
        <Link className="institute-back" href="/dashboard">← Student workspace</Link>
      </aside>
      <main className="institute-main"><OrganizationSwitcher />{children}</main>
    </div>
  );
}
