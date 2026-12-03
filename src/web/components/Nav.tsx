import { Link, usePath } from "../router";

const links = [
  { href: "/#cara-kerja", label: "Cara kerja" },
  { href: "/alat", label: "Proses quotation" },
  { href: "/library", label: "Library gambar" },
];

export function Nav() {
  const path = usePath();
  return (
    <header className="sticky top-0 z-20 border-b border-border/60 bg-background/80 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6 md:px-10">
        <Link href="/" className="flex items-baseline gap-1.5 text-[1.35rem] tracking-tight">
          Picture Marine
          <span className="font-mono text-[0.6rem] uppercase tracking-widest text-muted-foreground">otomatis</span>
        </Link>
        <div className="hidden items-center gap-9 text-sm text-muted-foreground md:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`transition-colors hover:text-foreground ${path !== "/" && l.href.startsWith(path) ? "text-foreground" : ""}`}
            >
              {l.label}
            </Link>
          ))}
        </div>
        <Link
          href="/alat"
          className="rounded-full bg-foreground px-5 py-2 text-sm text-background transition-opacity hover:opacity-85"
        >
          Mulai proses
        </Link>
      </nav>
      {/* Phones: the same links in a second row. */}
      <div className="mx-auto flex max-w-7xl gap-6 overflow-x-auto px-6 pb-3 text-sm text-muted-foreground md:hidden">
        {links.slice(1).map((l) => (
          <Link key={l.href} href={l.href} className={l.href === path ? "text-foreground" : ""}>
            {l.label}
          </Link>
        ))}
      </div>
    </header>
  );
}
