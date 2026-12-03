import { useEffect, useState } from "react";

/** Types each word, pauses, deletes it, then moves to the next. */
export function Typewriter({ words }: { words: string[] }) {
  const [index, setIndex] = useState(0);
  const [length, setLength] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const word = words[index % words.length] ?? "";

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLength(word.length);
      return;
    }
    const done = !deleting && length === word.length;
    const empty = deleting && length === 0;
    const delay = done ? 1800 : empty ? 250 : deleting ? 45 : 85;
    const timer = setTimeout(() => {
      if (done) setDeleting(true);
      else if (empty) {
        setDeleting(false);
        setIndex((i) => i + 1);
      } else setLength((l) => l + (deleting ? -1 : 1));
    }, delay);
    return () => clearTimeout(timer);
  }, [length, deleting, word]);

  return (
    <span className="whitespace-nowrap">
      {word.slice(0, length)}
      <span className="ml-1 inline-block h-[0.8em] w-[0.06em] translate-y-[0.06em] animate-caret bg-foreground align-baseline" />
    </span>
  );
}
