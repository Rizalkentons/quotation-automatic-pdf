import { type FormEvent, useEffect, useState } from "react";
import { Card, Notice, PageHeader, buttonOutline, buttonPrimary, inputClass } from "../components/ui";
import { type Picture, type Session, api, prepareImage } from "../lib/api";

export function Library() {
  const [pictures, setPictures] = useState<Picture[] | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | "new" | null>(null);

  const reload = () =>
    api
      .pictures()
      .then(setPictures)
      .catch((e: Error) => setError(e.message));

  useEffect(() => {
    void reload();
    api.session().then(setSession).catch(() => setSession({ authEnabled: false, authed: true }));
  }, []);

  const canEdit = session?.authed ?? false;

  async function remove(p: Picture) {
    if (!confirm(`Hapus gambar "${p.label}"?`)) return;
    try {
      await api.deletePicture(p.id);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-16 md:px-10">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <PageHeader eyebrow="Library gambar" title="Gambar produk">
          Setiap gambar punya nama. Kalau nama itu ada di deskripsi quotation, sistem otomatis memasang gambarnya —
          walaupun di dalam kalimatnya terselip banyak kata lain.
        </PageHeader>
        {canEdit && editing !== "new" && (
          <button type="button" className={buttonPrimary} onClick={() => setEditing("new")}>
            Tambah gambar
          </button>
        )}
      </div>

      {error && (
        <div className="mt-8">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {session?.authEnabled && !session.authed && <LoginCard onDone={setSession} />}

      {editing === "new" && (
        <div className="mt-10 max-w-3xl">
          <PictureForm
            onCancel={() => setEditing(null)}
            onSaved={async () => {
              setEditing(null);
              await reload();
            }}
          />
        </div>
      )}

      <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {pictures?.map((p) =>
          editing === p.id ? (
            <div key={p.id} className="sm:col-span-2 lg:col-span-3">
              <PictureForm
                picture={p}
                onCancel={() => setEditing(null)}
                onSaved={async () => {
                  setEditing(null);
                  await reload();
                }}
              />
            </div>
          ) : (
            <Card key={p.id} className="flex flex-col overflow-hidden">
              <div className="flex h-44 items-center justify-center border-b border-border bg-white p-4">
                <img src={p.imageUrl} alt={p.label} className="max-h-full max-w-full object-contain" />
              </div>
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-lg tracking-tight">{p.label}</h3>
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {p.keywords.map((k) => (
                    <li key={k} className="rounded-[var(--radius)] bg-secondary px-2 py-1 font-mono text-[0.7rem] text-muted-foreground">
                      {k}
                    </li>
                  ))}
                </ul>
                {canEdit && (
                  <div className="mt-auto flex gap-4 pt-5 text-sm">
                    <button type="button" className="underline-offset-4 hover:underline" onClick={() => setEditing(p.id)}>
                      Ubah
                    </button>
                    <button type="button" className="text-destructive underline-offset-4 hover:underline" onClick={() => remove(p)}>
                      Hapus
                    </button>
                  </div>
                )}
              </div>
            </Card>
          ),
        )}
      </div>

      {pictures?.length === 0 && (
        <p className="mt-4 text-muted-foreground">Belum ada gambar. Tambahkan gambar pertama untuk mulai mencocokkan quotation.</p>
      )}
    </main>
  );
}

function PictureForm({ picture, onCancel, onSaved }: { picture?: Picture; onCancel: () => void; onSaved: () => void }) {
  const [label, setLabel] = useState(picture?.label ?? "");
  const [keywords, setKeywords] = useState(picture?.keywords.join("\n") ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(picture?.imageUrl ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("label", label);
      form.set("keywords", keywords);
      if (file) form.set("image", await prepareImage(file));
      if (picture) await api.updatePicture(picture.id, form);
      else await api.createPicture(form);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-6">
      <form onSubmit={submit} className="grid gap-6 md:grid-cols-[220px_1fr]">
        <label className="relative flex h-44 cursor-pointer items-center justify-center rounded-[var(--radius)] border border-dashed border-border bg-white p-3 text-center text-sm text-muted-foreground hover:border-foreground">
          {preview ? <img src={preview} alt="" className="max-h-full max-w-full object-contain" /> : "Ketuk untuk pilih gambar"}
          <input
            type="file"
            accept="image/*"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <div className="space-y-4">
          <div>
            <label className="font-mono text-xs text-muted-foreground" htmlFor="label">
              Nama (muncul di keterangan PDF)
            </label>
            <input
              id="label"
              className={`${inputClass} mt-1.5`}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Mechanical splice sling with thimble both end"
              required
            />
          </div>
          <div>
            <label className="font-mono text-xs text-muted-foreground" htmlFor="keywords">
              Nama lain (opsional) — satu per baris
            </label>
            <textarea
              id="keywords"
              className={`${inputClass} mt-1.5 min-h-28 font-mono text-xs leading-relaxed`}
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder={"Mechanical splice sling thimble kedua sisi"}
            />
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex gap-3">
            <button type="submit" className={buttonPrimary} disabled={saving || (!picture && !file)}>
              {saving ? "Menyimpan…" : "Simpan"}
            </button>
            <button type="button" className={buttonOutline} onClick={onCancel}>
              Batal
            </button>
          </div>
        </div>
      </form>
    </Card>
  );
}

function LoginCard({ onDone }: { onDone: (s: Session) => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Card className="mt-10 max-w-md p-6">
      <p className="text-sm text-muted-foreground">Masukkan password untuk menambah atau mengubah gambar.</p>
      <form
        className="mt-4 flex gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            onDone(await api.login(password));
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <input
          type="password"
          aria-label="Password"
          autoComplete="current-password"
          className={inputClass}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button type="submit" className={buttonPrimary}>
          Masuk
        </button>
      </form>
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
    </Card>
  );
}
