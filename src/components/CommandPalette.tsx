import React, { useEffect, useMemo, useRef, useState } from "react";

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  action: () => void;
}

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const commands = useMemo<CommandItem[]>(() => {
    const go = (href: string) => () => {
      setOpen(false);
      window.location.href = href;
    };

    const toggleTheme = () => {
      const current = document.documentElement.dataset.theme;
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const isDark = current === "dark" || (current !== "light" && prefersDark);
      const next = isDark ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem("folio_theme", next);
      } catch {}
      const btn = document.querySelector<HTMLButtonElement>("#theme-toggle");
      if (btn) btn.textContent = next === "dark" ? "Light" : "Dark";
      setOpen(false);
    };

    const toggleMode = () => {
      const isPro = document.documentElement.dataset.mode === "professional";
      const next = isPro ? "playful" : "professional";
      document.documentElement.dataset.mode = next;
      try {
        localStorage.setItem("folio_mode", next);
      } catch {}
      const proBtn = document.querySelector<HTMLButtonElement>("#pro-mode-toggle");
      if (proBtn) {
        proBtn.setAttribute("aria-pressed", String(next === "professional"));
        proBtn.textContent = next === "professional" ? "Playful Mode" : "Professional Mode";
      }
      document.querySelectorAll<HTMLElement>("[data-playful][data-pro]").forEach((el) => {
        const text = next === "professional" ? el.dataset.pro : el.dataset.playful;
        if (text) el.textContent = text;
      });
      setOpen(false);
    };

    const replayIntro = () => {
      setOpen(false);
      try {
        sessionStorage.removeItem("signal_entered_v2");
      } catch {}
      if (window.location.pathname === "/") {
        window.dispatchEvent(new CustomEvent("signal:replay"));
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        window.location.href = "/";
      }
    };

    const copyLogo = async () => {
      const svg = document.querySelector("#brand-lockup svg");
      if (svg && navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(svg.outerHTML);
        } catch {}
      }
      setOpen(false);
    };

    return [
      { id: "home", group: "Navigate", label: "Home — Signal → Form", hint: "/", action: go("/") },
      { id: "projects", group: "Navigate", label: "Projects & Live GitHub", hint: "/projects/", action: go("/projects/") },
      { id: "lab", group: "Navigate", label: "3D Physics & Vision Lab", hint: "/lab/", action: go("/lab/") },
      { id: "notes", group: "Navigate", label: "Engineering Notes", hint: "/notes/", action: go("/notes/") },
      { id: "resume", group: "Navigate", label: "Printable Résumé", hint: "/resume/", action: go("/resume/") },
      { id: "contact", group: "Navigate", label: "Contact / Hire", hint: "/contact/", action: go("/contact/") },
      { id: "quantum", group: "Case Studies", label: "01 · Quantum Lost & Found Bureau", hint: "React 19", action: go("/projects/quantum-bureau/") },
      { id: "harbour", group: "Case Studies", label: "02 · Harbour (HK Arrival App)", hint: "Express", action: go("/projects/harbour/") },
      { id: "theme", group: "Actions", label: "Toggle light / dark theme", hint: "UI", action: toggleTheme },
      { id: "mode", group: "Actions", label: "Toggle Playful / Professional copy", hint: "Copy", action: toggleMode },
      { id: "replay", group: "Actions", label: "Replay particle hero intro", hint: "WebGL", action: replayIntro },
      { id: "logo", group: "Actions", label: "Copy PR monogram SVG to clipboard", hint: "SVG", action: copyLogo },
      {
        id: "xray",
        group: "Dev Tools",
        label: "Toggle DOM X-Ray Layout Inspector",
        hint: "Shift+X",
        action: () => {
          setOpen(false);
          window.dispatchEvent(new CustomEvent("dev:xray"));
        },
      },
      {
        id: "overdrive",
        group: "Dev Tools",
        label: "Toggle CRT Overdrive Mode",
        hint: "Konami",
        action: () => {
          setOpen(false);
          window.dispatchEvent(new CustomEvent("dev:overdrive"));
        },
      },
    ];
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        c.hint.toLowerCase().includes(q),
    );
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }
      if (!open) return;
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === "Enter" && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].action();
      }
    };
    const onExternalOpen = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("cmd:open", onExternalOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("cmd:open", onExternalOpen);
    };
  }, [open, filtered, activeIndex]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return <React.Fragment />;

  return (
    <div
      className="cmd-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={() => setOpen(false)}
    >
      <div className="cmd-panel" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-input-row">
          <span className="cmd-prompt" aria-hidden="true">›</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to route, project, or action…"
            aria-label="Filter commands"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="cmd-kbd">ESC</kbd>
        </div>

        <ul className="cmd-list" role="listbox">
          {filtered.length === 0 ? (
            <li className="cmd-empty">No matching command for “{query}”.</li>
          ) : (
            filtered.map((item, idx) => (
              <li key={item.id} role="option" aria-selected={idx === activeIndex}>
                <button
                  type="button"
                  className={`cmd-item ${idx === activeIndex ? "is-active" : ""}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.action}
                >
                  <span className="cmd-item__group">{item.group}</span>
                  <span className="cmd-item__label">{item.label}</span>
                  <kbd className="cmd-kbd">{item.hint}</kbd>
                </button>
              </li>
            ))
          )}
        </ul>

        <div className="cmd-footer">
          <span>↑↓ navigate</span>
          <span>↵ execute</span>
          <span>⌘K / Ctrl+K toggle</span>
        </div>
      </div>
    </div>
  );
}
