import Link from "next/link";

const PAGES = [
  { href: "/", label: "Today" },
  { href: "/meals", label: "Meals" },
  { href: "/plan", label: "Plan" },
  { href: "/review", label: "Review" },
  { href: "/settings", label: "Settings" },
] as const;

export type NavPage = (typeof PAGES)[number]["href"];

export function Nav({ current }: { current?: NavPage }) {
  return (
    <nav className="nav" aria-label="Main">
      {PAGES.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
