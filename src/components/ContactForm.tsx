import { startTransition, useState, type SyntheticEvent } from "react";

type FormState = { message: string; tone: "plain" | "error" | "success" };

export default function ContactForm() {
  const [pending, setPending] = useState(false);
  const [state, setState] = useState<FormState>({ message: "", tone: "plain" });

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setPending(true);
    setState({ message: "Folding the note into an envelope…", tone: "plain" });

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const result = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error ?? "The message could not be saved.");

      startTransition(() => {
        setState({ message: result.message ?? "Message saved.", tone: "success" });
        form.reset();
      });
    } catch (error) {
      setState({
        message: error instanceof Error ? error.message : "The message could not be saved.",
        tone: "error",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="form-layout" onSubmit={submit}>
      <div className="form-field">
        <label htmlFor="contact-name">Your name</label>
        <input id="contact-name" name="name" autoComplete="name" maxLength={100} required />
      </div>
      <div className="form-field">
        <label htmlFor="contact-email">Email address</label>
        <input
          id="contact-email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
        />
      </div>
      <div className="form-field">
        <label htmlFor="contact-message">The note</label>
        <textarea id="contact-message" name="message" minLength={10} maxLength={4000} required />
      </div>
      <button className="submit-button" type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send the note"} <span aria-hidden="true">↗</span>
      </button>
      <p className="form-message" role="status" aria-live="polite" data-tone={state.tone}>
        {state.message}
      </p>
    </form>
  );
}
