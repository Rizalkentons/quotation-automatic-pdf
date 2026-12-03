import { GlyphOrbit } from "../components/GlyphOrbit";
import { Typewriter } from "../components/Typewriter";
import { Link } from "../router";

const facts = [
  { value: "1", unit: "baris", text: "per produk — rincian bahan disembunyikan" },
  { value: "1", unit: "gambar", text: "per jenis produk, dengan keterangan nomor item" },
  { value: "0", unit: "file", text: "PDF customer yang dikirim ke server" },
  { value: "SQ_", unit: "nama.pdf", text: "langsung siap dikirim ke customer" },
];

const steps = [
  {
    title: "Upload PDF dari SAP",
    text: "Pakai PDF quotation apa adanya dari SAP. Tidak perlu diedit atau di-export ulang.",
  },
  {
    title: "Diringkas otomatis",
    text: "Kawat per meter, eye splice, dan rincian bahan lain disembunyikan. QTY diambil dari tulisan seperti “Qty 10 Potong”, “x 10 potong” atau “10 potong”, lalu Unit Price = Subtotal ÷ QTY.",
  },
  {
    title: "Gambar dari library",
    text: "Produk yang sejenis memakai satu gambar saja, lengkap dengan keterangan “Gambar ini untuk item No. 1 - 5”.",
  },
  {
    title: "Cek, lalu download",
    text: "Lihat preview-nya, lalu download sebagai SQ_NAMA_CUSTOMER.pdf. Kop surat dan footer tetap persis seperti dari SAP.",
  },
];

function Eyebrow({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-3 font-mono text-xs text-muted-foreground">
      <span className="h-px w-8 bg-border" />
      {children}
    </p>
  );
}

export function Landing() {
  return (
    <main>
      {/* Hero */}
      <section className="relative mx-auto flex min-h-[calc(100vh-4rem)] max-w-7xl items-center overflow-hidden px-6 md:px-10">
        <div className="relative z-10 max-w-4xl py-20 animate-rise">
          <Eyebrow>Alat internal PT. Anugrah Sukses Marine</Eyebrow>
          <h1 className="mt-8 text-[clamp(3rem,7.5vw,6.75rem)] font-light leading-[0.95] tracking-[-0.035em]">
            Quotation SAP,
            <br />
            jadi <Typewriter words={["rapi.", "bergambar.", "siap kirim."]} />
          </h1>
          <p className="mt-8 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Upload PDF quotation dari SAP. Setiap produk jadi satu baris, rincian bahan disembunyikan, dan gambar sling
            dari library masuk otomatis.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Link
              href="/alat"
              className="rounded-full bg-foreground px-7 py-3.5 text-background transition-opacity hover:opacity-85"
            >
              Proses quotation
            </Link>
            <Link
              href="/#cara-kerja"
              className="rounded-full border border-border px-7 py-3.5 transition-colors hover:bg-secondary"
            >
              Lihat cara kerja
            </Link>
          </div>
        </div>
        <GlyphOrbit className="pointer-events-none absolute right-[-30%] top-1/2 h-[min(92vh,880px)] w-[min(92vh,880px)] -translate-y-1/2 opacity-35 md:right-[-12%] md:opacity-70 lg:right-[-8%] lg:opacity-90" />
      </section>

      {/* Facts */}
      <section className="border-y border-border bg-background/70">
        <div className="mx-auto grid max-w-7xl grid-cols-2 md:grid-cols-4">
          {facts.map((f, i) => (
            <div key={f.text} className={`px-6 py-10 md:px-10 ${i > 0 ? "border-l border-border" : ""} ${i === 2 ? "max-md:border-l-0" : ""} ${i > 1 ? "max-md:border-t" : ""}`}>
              <p className="text-4xl font-light tracking-tight">
                {f.value}
                <span className="ml-1 font-serif text-2xl italic text-muted-foreground">{f.unit}</span>
              </p>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="cara-kerja" className="mx-auto max-w-7xl scroll-mt-16 px-6 py-28 md:px-10">
        <Eyebrow>Cara kerja</Eyebrow>
        <h2 className="mt-6 max-w-3xl text-[clamp(2.25rem,4.5vw,3.75rem)] font-light leading-[1.02] tracking-[-0.03em]">
          Dari PDF SAP ke penawaran yang <span className="font-serif italic">rapi</span>, dalam empat langkah.
        </h2>
        <div className="mt-16 grid border-l border-t border-border md:grid-cols-2">
          {steps.map((s, i) => (
            <article key={s.title} className="group border-b border-r border-border bg-background/60 p-8 transition-colors hover:bg-card md:p-10">
              <p className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</p>
              <h3 className="mt-10 text-2xl tracking-tight">{s.title}</h3>
              <p className="mt-3 max-w-md leading-relaxed text-muted-foreground">{s.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Privacy */}
      <section className="mx-auto max-w-7xl px-6 pb-28 md:px-10">
        <div className="grid gap-10 rounded-[var(--radius)] bg-foreground p-10 text-background md:grid-cols-[1fr_1.4fr] md:p-14">
          <div>
            <p className="font-mono text-xs text-background/60">Privasi data customer</p>
            <p className="mt-6 text-3xl font-light leading-tight tracking-tight">
              Quotation tidak pernah <span className="font-serif italic">meninggalkan</span> komputer Anda.
            </p>
          </div>
          <div className="space-y-4 self-end leading-relaxed text-background/70">
            <p>
              PDF dibaca dan disusun ulang langsung di browser. Harga, nama customer, dan nomor rekening tidak dikirim ke
              server mana pun.
            </p>
            <p>Server hanya menyimpan library gambar produk beserta kata kuncinya.</p>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-6 py-20 md:flex-row md:items-end md:px-10">
          <h2 className="max-w-2xl text-[clamp(2rem,4vw,3.25rem)] font-light leading-[1.05] tracking-[-0.03em]">
            Siap merapikan quotation berikutnya?
          </h2>
          <Link href="/alat" className="rounded-full bg-foreground px-7 py-3.5 text-background transition-opacity hover:opacity-85">
            Proses quotation
          </Link>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-8 font-mono text-xs text-muted-foreground md:px-10">
          <p>Dibuat oleh Muhammad Rizal Baihaqi · Alat internal</p>
          <p className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
            Diproses di browser
          </p>
        </div>
      </footer>
    </main>
  );
}
