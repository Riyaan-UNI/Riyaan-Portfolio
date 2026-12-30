import { useEffect, useMemo, useRef, useState } from "react";
import type { NotePost, NoteReply } from "../db/repository";

const TAGS = ["devlog", "ship", "thought", "lab"] as const;
type NoteTag = (typeof TAGS)[number];

const MAX_CHARS = 600;
const MAX_REPLY_CHARS = 400;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

interface Props {
  initialPosts: NotePost[];
  initialIsAdmin: boolean;
  initialAuthConfigured: boolean;
  initialNeedsSetup: boolean;
}

function formatRelativeTime(isoUtc: string): string {
  const normalized = isoUtc.includes("T") ? isoUtc : `${isoUtc.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  const ts = date.getTime();
  if (Number.isNaN(ts)) return "";

  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  return date.toLocaleDateString("en", { month: "short", day: "numeric" });
}

function getAvatarLabel(author: string): string {
  const clean = author.trim();
  if (clean.toLowerCase().includes("riyaan")) return "PR";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase() || "V";
}

function renderRichContent(text: string) {
  const tokens = text.split(/(https?:\/\/[^\s]+|#[A-Za-z0-9_]+)/g);
  return tokens.map((token, idx) => {
    if (/^https?:\/\/[^\s]+$/.test(token)) {
      return (
        <a
          key={idx}
          href={token}
          target="_blank"
          rel="noreferrer noopener"
          className="notes-social__link"
        >
          {token}
        </a>
      );
    }
    if (/^#[A-Za-z0-9_]+$/.test(token)) {
      return (
        <span key={idx} className="notes-social__hashtag">
          {token}
        </span>
      );
    }
    return <span key={idx}>{token}</span>;
  });
}

export default function NotesFeed({
  initialPosts,
  initialIsAdmin,
  initialAuthConfigured,
  initialNeedsSetup,
}: Props) {
  const [posts, setPosts] = useState<NotePost[]>(initialPosts);
  const [isAdmin, setIsAdmin] = useState(initialIsAdmin);
  const [authConfigured, setAuthConfigured] = useState(initialAuthConfigured);
  const [needsSetup, setNeedsSetup] = useState(initialNeedsSetup);
  const [showAuthForm, setShowAuthForm] = useState(initialNeedsSetup && !initialIsAdmin);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [content, setContent] = useState("");
  const [selectedTag, setSelectedTag] = useState<NoteTag | null>(null);
  const [filterTag, setFilterTag] = useState<"all" | NoteTag>("all");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [likedIds, setLikedIds] = useState<Record<number, boolean>>(() => {
    const initial: Record<number, boolean> = {};
    for (const post of initialPosts) {
      if (post.likedByMe) initial[post.id] = true;
    }
    return initial;
  });
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [openThreadId, setOpenThreadId] = useState<number | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [replyAuthor, setReplyAuthor] = useState("");
  const [replySubmittingId, setReplySubmittingId] = useState<number | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  useEffect(() => {
    if (!lightboxUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxUrl(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxUrl]);

  const visiblePosts = useMemo(() => {
    if (filterTag === "all") return posts;
    return posts.filter((post) => post.tag === filterTag);
  }, [posts, filterTag]);

  const remaining = MAX_CHARS - content.length;

  function autoResize(el: HTMLTextAreaElement | null) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 260)}px`;
  }

  function handleImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
      setError("Attach a PNG, JPEG, WebP, or GIF image.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Image must be 4 MB or smaller.");
      e.target.value = "";
      return;
    }

    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setError(null);
  }

  function clearImage() {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleLogin(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!password || authBusy) return;

    if (needsSetup) {
      if (password.length < 12) {
        setAuthError("Choose a password with at least 12 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setAuthError("Passwords do not match.");
        return;
      }
    }

    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/notes/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: needsSetup ? "setup" : "login",
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data?.error ?? (needsSetup ? "Could not save password." : "Sign-in failed."));
        return;
      }
      setIsAdmin(true);
      setAuthConfigured(true);
      setNeedsSetup(false);
      setPassword("");
      setConfirmPassword("");
      setShowAuthForm(false);
    } catch {
      setAuthError("Network error while contacting server.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    try {
      await fetch("/api/notes/auth", { method: "DELETE" });
    } finally {
      setIsAdmin(false);
      setConfirmDeleteId(null);
    }
  }

  async function handleSubmit(e?: React.SyntheticEvent<HTMLFormElement>) {
    e?.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || submitting || !isAdmin) return;

    setSubmitting(true);
    setError(null);
    try {
      let res: Response;
      if (imageFile) {
        const form = new FormData();
        form.append("content", trimmed);
        form.append("author", "P M Riyaan");
        form.append("handle", "@riyaan");
        if (selectedTag) form.append("tag", selectedTag);
        form.append("image", imageFile);
        res = await fetch("/api/notes", { method: "POST", body: form });
      } else {
        res = await fetch("/api/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: trimmed,
            author: "P M Riyaan",
            handle: "@riyaan",
            tag: selectedTag,
          }),
        });
      }

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? "Could not publish note.");
        if (res.status === 401) setIsAdmin(false);
        return;
      }

      const newPost = data.post as NotePost;
      setPosts((prev) => {
        const pinned = prev.filter((p) => p.pinned);
        const rest = prev.filter((p) => !p.pinned);
        return [...pinned, newPost, ...rest];
      });
      setContent("");
      setSelectedTag(null);
      clearImage();
      if (textareaRef.current) textareaRef.current.style.height = "auto";
    } catch {
      setError("Network error while saving note.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLike(id: number) {
    const wasLiked = Boolean(likedIds[id]);
    const nextLiked = !wasLiked;

    setLikedIds((prev) => ({ ...prev, [id]: nextLiked }));
    setPosts((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, likes: Math.max(0, p.likes + (nextLiked ? 1 : -1)), likedByMe: nextLiked }
          : p,
      ),
    );

    try {
      const res = await fetch(`/api/notes/${id}`, { method: "PATCH" });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      if (data?.post) {
        setPosts((prev) => prev.map((p) => (p.id === id ? data.post : p)));
      }
      if (typeof data?.liked === "boolean") {
        setLikedIds((prev) => ({ ...prev, [id]: data.liked }));
      }
    } catch {
      setLikedIds((prev) => ({ ...prev, [id]: wasLiked }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === id
            ? { ...p, likes: Math.max(0, p.likes + (wasLiked ? 1 : -1)), likedByMe: wasLiked }
            : p,
        ),
      );
    }
  }

  async function handleDelete(id: number) {
    if (!isAdmin) return;
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }

    const previous = posts;
    setPosts((prev) => prev.filter((p) => p.id !== id));
    setConfirmDeleteId(null);

    try {
      const res = await fetch(`/api/notes/${id}`, { method: "DELETE" });
      if (!res.ok) {
        if (res.status === 401) setIsAdmin(false);
        throw new Error("Delete failed");
      }
    } catch {
      setPosts(previous);
      setError("Could not delete note.");
    }
  }

  async function handleReplySubmit(e: React.SyntheticEvent<HTMLFormElement>, postId: number) {
    e.preventDefault();
    const draft = (replyDrafts[postId] ?? "").trim();
    if (!draft || replySubmittingId === postId) return;

    setReplySubmittingId(postId);
    setReplyError(null);
    try {
      const res = await fetch(`/api/notes/${postId}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: draft,
          author: isAdmin ? "P M Riyaan" : replyAuthor.trim() || "Visitor",
          handle: isAdmin ? "@riyaan" : "@guest",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReplyError(data?.error ?? "Could not post reply.");
        return;
      }

      const reply = data.reply as NoteReply;
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, replies: [...(p.replies ?? []), reply] } : p,
        ),
      );
      setReplyDrafts((prev) => ({ ...prev, [postId]: "" }));
    } catch {
      setReplyError("Network error while posting reply.");
    } finally {
      setReplySubmittingId(null);
    }
  }

  async function handleDeleteReply(postId: number, replyId: number) {
    if (!isAdmin) return;
    const previous = posts;
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, replies: p.replies.filter((r) => r.id !== replyId) }
          : p,
      ),
    );
    try {
      const res = await fetch(`/api/notes/${postId}/replies?replyId=${replyId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      setPosts(previous);
    }
  }

  async function handleCopy(post: NotePost) {
    try {
      await navigator.clipboard.writeText(post.content);
      setCopiedId(post.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === post.id ? null : cur));
      }, 1500);
    } catch {}
  }

  return (
    <div className="notes-social">
      {/* Admin status bar */}
      <div className="notes-auth-bar">
        {isAdmin ? (
          <>
            <span className="notes-auth-status">
              <span className="notes-auth-dot is-on" aria-hidden="true" />
              Signed in as admin · P M Riyaan
            </span>
            <button type="button" className="notes-tag-pill" onClick={() => void handleLogout()}>
              Sign out
            </button>
          </>
        ) : (
          <>
            <span className="notes-auth-status">
              <span className="notes-auth-dot" aria-hidden="true" />
              {needsSetup
                ? "First-time setup · Create a private admin password to unlock posting"
                : authConfigured
                  ? "Read-only feed · Sign in to post or delete"
                  : "Admin auth unavailable"}
            </span>
            <button
              type="button"
              className="notes-tag-pill"
              onClick={() => {
                setShowAuthForm((v) => !v);
                setAuthError(null);
              }}
            >
              {showAuthForm ? "Close" : needsSetup ? "Create password" : "Admin sign in"}
            </button>
          </>
        )}
      </div>

      {/* Admin setup / login form */}
      {!isAdmin && showAuthForm && (
        <form className="notes-auth-form" onSubmit={(e) => void handleLogin(e)}>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={needsSetup ? "Create password (min 12 chars)" : "Admin password"}
            autoComplete={needsSetup ? "new-password" : "current-password"}
            aria-label={needsSetup ? "Create admin password" : "Admin password"}
          />
          {needsSetup && (
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm password"
              autoComplete="new-password"
              aria-label="Confirm admin password"
            />
          )}
          <button
            type="submit"
            className="studio-btn studio-btn--primary notes-composer__btn"
            disabled={authBusy || !password || (needsSetup && !confirmPassword)}
          >
            {authBusy ? "Saving…" : needsSetup ? "Save & unlock" : "Unlock"}
          </button>
          {authError && <p className="notes-composer__error" role="alert">{authError}</p>}
        </form>
      )}

      {/* Admin composer */}
      {isAdmin && (
        <form className="notes-composer" onSubmit={handleSubmit}>
          <div className="notes-composer__row">
            <div className="notes-avatar" aria-hidden="true">
              PR
            </div>
            <div className="notes-composer__main">
              <textarea
                ref={textareaRef}
                className="notes-composer__input"
                placeholder="Post a note, devlog, or screenshot..."
                value={content}
                maxLength={MAX_CHARS}
                rows={3}
                onChange={(e) => {
                  setContent(e.target.value);
                  autoResize(e.target);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    void handleSubmit();
                  }
                }}
              />

              {imagePreview && (
                <div className="notes-upload-preview">
                  <img src={imagePreview} alt="Attachment preview" />
                  <button
                    type="button"
                    className="notes-upload-remove"
                    onClick={clearImage}
                    aria-label="Remove attached image"
                  >
                    ×
                  </button>
                </div>
              )}

              <div className="notes-composer__bar">
                <div className="notes-composer__tags" role="group" aria-label="Post tag and image">
                  {TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`notes-tag-pill ${selectedTag === tag ? "is-active" : ""}`}
                      onClick={() => setSelectedTag((cur) => (cur === tag ? null : tag))}
                    >
                      #{tag}
                    </button>
                  ))}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleImageSelect}
                    hidden
                  />
                  <button
                    type="button"
                    className="notes-tag-pill notes-tag-pill--subtle"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {imageFile ? "Change image" : "+ Image"}
                  </button>
                </div>

                <div className="notes-composer__submit-group">
                  <span className={`notes-composer__count ${remaining < 60 ? "is-low" : ""}`}>
                    {remaining}
                  </span>
                  <button
                    type="submit"
                    className="studio-btn studio-btn--primary notes-composer__btn"
                    disabled={submitting || !content.trim()}
                  >
                    {submitting ? "Posting…" : "Post"}
                  </button>
                </div>
              </div>

              {error && <p className="notes-composer__error" role="alert">{error}</p>}
            </div>
          </div>
        </form>
      )}

      {/* Filter toolbar */}
      <div className="notes-toolbar">
        <div className="notes-filters" role="tablist" aria-label="Filter notes by tag">
          <button
            type="button"
            role="tab"
            aria-selected={filterTag === "all"}
            className={`notes-tag-pill ${filterTag === "all" ? "is-active" : ""}`}
            onClick={() => setFilterTag("all")}
          >
            All
          </button>
          {TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              role="tab"
              aria-selected={filterTag === tag}
              className={`notes-tag-pill ${filterTag === tag ? "is-active" : ""}`}
              onClick={() => setFilterTag(tag)}
            >
              #{tag}
            </button>
          ))}
        </div>
        <span className="notes-toolbar__count">
          {visiblePosts.length} {visiblePosts.length === 1 ? "post" : "posts"}
        </span>
      </div>

      {/* Feed */}
      <div className="notes-stream">
        {visiblePosts.length === 0 ? (
          <div className="notes-empty">
            No posts in <strong>#{filterTag}</strong> yet.
          </div>
        ) : (
          visiblePosts.map((post) => {
            const isThreadOpen = openThreadId === post.id;
            const replyCount = post.replies?.length ?? 0;

            return (
              <article key={post.id} className={`notes-post ${post.pinned ? "is-pinned" : ""}`}>
                <div className="notes-avatar notes-avatar--sm" aria-hidden="true">
                  {getAvatarLabel(post.author)}
                </div>

                <div className="notes-post__body">
                  <header className="notes-post__header">
                    <div className="notes-post__meta">
                      <span className="notes-post__author">{post.author}</span>
                      <span className="notes-post__handle">{post.handle}</span>
                      <span aria-hidden="true" className="notes-post__dot">·</span>
                      <time className="notes-post__time" dateTime={post.createdAt}>
                        {formatRelativeTime(post.createdAt)}
                      </time>
                    </div>
                    <div className="notes-post__badges">
                      {post.pinned && <span className="notes-badge">Pinned</span>}
                      {post.tag && <span className="notes-badge notes-badge--tag">#{post.tag}</span>}
                    </div>
                  </header>

                  <p className="notes-post__content">{renderRichContent(post.content)}</p>

                  {post.imageUrl && (
                    <button
                      type="button"
                      className="notes-post__image-btn"
                      onClick={() => setLightboxUrl(post.imageUrl)}
                      aria-label="Open attached image"
                    >
                      <img src={post.imageUrl} alt="" loading="lazy" />
                    </button>
                  )}

                  <footer className="notes-post__actions">
                    <button
                      type="button"
                      className={`notes-action ${likedIds[post.id] ? "is-liked" : ""}`}
                      onClick={() => void handleLike(post.id)}
                      aria-label={`Like post by ${post.author}`}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill={likedIds[post.id] ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                      </svg>
                      <span>{post.likes}</span>
                    </button>

                    <button
                      type="button"
                      className={`notes-action ${isThreadOpen ? "is-active" : ""}`}
                      onClick={() => {
                        setOpenThreadId((cur) => (cur === post.id ? null : post.id));
                        setReplyError(null);
                      }}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                      </svg>
                      <span>{replyCount > 0 ? replyCount : "Reply"}</span>
                    </button>

                    <button
                      type="button"
                      className="notes-action"
                      onClick={() => void handleCopy(post)}
                    >
                      {copiedId === post.id ? "Copied" : "Copy"}
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        className={`notes-action notes-action--delete ${confirmDeleteId === post.id ? "is-confirm" : ""}`}
                        onClick={() => void handleDelete(post.id)}
                        onBlur={() => setConfirmDeleteId((cur) => (cur === post.id ? null : cur))}
                      >
                        {confirmDeleteId === post.id ? "Confirm delete" : "Delete"}
                      </button>
                    )}
                  </footer>

                  {/* Threaded replies */}
                  {isThreadOpen && (
                    <div className="notes-thread">
                      {post.replies.map((reply) => (
                        <div key={reply.id} className="notes-reply">
                          <div className="notes-avatar notes-avatar--xs" aria-hidden="true">
                            {getAvatarLabel(reply.author)}
                          </div>
                          <div className="notes-reply__body">
                            <div className="notes-post__meta">
                              <span className="notes-post__author">{reply.author}</span>
                              {reply.isAdmin && <span className="notes-badge">Author</span>}
                              <span aria-hidden="true" className="notes-post__dot">·</span>
                              <time className="notes-post__time" dateTime={reply.createdAt}>
                                {formatRelativeTime(reply.createdAt)}
                              </time>
                              {isAdmin && (
                                <button
                                  type="button"
                                  className="notes-action notes-action--delete"
                                  onClick={() => void handleDeleteReply(post.id, reply.id)}
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                            <p className="notes-reply__content">{renderRichContent(reply.content)}</p>
                          </div>
                        </div>
                      ))}

                      <form
                        className="notes-reply-form"
                        onSubmit={(e) => void handleReplySubmit(e, post.id)}
                      >
                        {!isAdmin && (
                          <input
                            type="text"
                            className="notes-reply-form__name"
                            value={replyAuthor}
                            onChange={(e) => setReplyAuthor(e.target.value)}
                            placeholder="Your name (optional)"
                            maxLength={60}
                            aria-label="Your name"
                          />
                        )}
                        <div className="notes-reply-form__row">
                          <input
                            type="text"
                            className="notes-reply-form__input"
                            value={replyDrafts[post.id] ?? ""}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                            }
                            placeholder={isAdmin ? "Reply as P M Riyaan..." : "Add a reply..."}
                            maxLength={MAX_REPLY_CHARS}
                            aria-label="Write a reply"
                          />
                          <button
                            type="submit"
                            className="studio-btn notes-composer__btn"
                            disabled={
                              replySubmittingId === post.id ||
                              !(replyDrafts[post.id] ?? "").trim()
                            }
                          >
                            {replySubmittingId === post.id ? "Sending…" : "Reply"}
                          </button>
                        </div>
                        {replyError && (
                          <p className="notes-composer__error" role="alert">{replyError}</p>
                        )}
                      </form>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Image lightbox */}
      {lightboxUrl && (
        <div
          className="notes-lightbox"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
        >
          <img src={lightboxUrl} alt="" onClick={(e) => e.stopPropagation()} />
          <button
            type="button"
            className="notes-lightbox__close"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close image preview"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
