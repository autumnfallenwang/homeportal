"use client";

import { PASSWORD_MIN } from "@homeportal/shared";
import { type SyntheticEvent, useEffect, useState } from "react";
import { Entrance, entranceCard } from "@/components/entrance";
import { Field, FormError, Loading, SubmitButton } from "@/components/form";
import { Button } from "@/components/ui/button";
import { api, messageOf } from "@/lib/api";

/** Opened from a one-time link. The token is after the #, so it never reaches a server log. */
export default function SetPasswordPage() {
  const [token, setToken] = useState("");
  const [person, setPerson] = useState<{ name: string; email: string } | null>(null);
  const [dead, setDead] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const open = () => {
      const value = window.location.hash.slice(1);
      setToken(value);
      setPerson(null);
      setDead(null);
      api.passwordLink(value).then(setPerson, (err) => setDead(messageOf(err)));
    };
    open();
    // A second link opened in the same tab changes only the part after the #.
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    if (password !== confirm) return setError("The passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      await api.setPassword({ token, password });
      window.location.replace("/");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  if (dead)
    return (
      <Entrance title="This link doesn't work" description={dead}>
        <Button asChild variant="outline" className="w-full">
          <a href="/">Go to sign-in</a>
        </Button>
      </Entrance>
    );

  if (!person)
    return (
      <Entrance title="Home">
        <Loading />
      </Entrance>
    );

  return (
    <Entrance title={`Hi ${person.name}`} description="Choose your password for the home apps.">
      <form onSubmit={submit} className={entranceCard}>
        <Field
          label="Email"
          type="email"
          autoComplete="username"
          readOnly
          value={person.email}
          hint="You sign in with this."
        />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN}
          hint={`At least ${PASSWORD_MIN} characters.`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Field
          label="Password again"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <FormError>{error}</FormError>
        <SubmitButton busy={busy} className="w-full">
          Save and sign in
        </SubmitButton>
      </form>
    </Entrance>
  );
}
