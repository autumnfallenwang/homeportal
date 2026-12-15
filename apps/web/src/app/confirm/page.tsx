"use client";

import type { Me, ReturnTarget } from "@homeportal/shared";
import { type SyntheticEvent, useCallback, useEffect, useState } from "react";
import { Entrance, entranceCard } from "@/components/entrance";
import { Field, FormError, Loading, SubmitButton } from "@/components/form";
import { Button } from "@/components/ui/button";
import { api, messageOf } from "@/lib/api";
import { signOut as signOutEverywhere } from "@/lib/sign-out";

type State =
  | { mode: "loading" }
  | { mode: "unreachable" }
  | { mode: "nowhere" }
  | { mode: "form"; target: ReturnTarget; me: Me };

/**
 * The password again, for an app that asks for it when it hasn't been used for a while (ADR 0013). The app sends people
 * here with `?return=<its page>`; the right password sends them back. Someone signed out signs in instead, which counts.
 */
export default function ConfirmPage() {
  const [state, setState] = useState<State>({ mode: "loading" });
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState({ mode: "loading" });
    const wanted = new URLSearchParams(window.location.search).get("return");
    try {
      const [target, me] = await Promise.all([wanted ? api.returnTarget(wanted) : null, api.me()]);
      if (!target) return setState({ mode: "nowhere" });
      if (!me) return window.location.replace(`/sign-in?return=${encodeURIComponent(target.url)}`);
      setState({ mode: "form", target, me });
    } catch {
      setState({ mode: "unreachable" });
    }
  }, []);

  useEffect(() => void load(), [load]);

  if (state.mode === "loading")
    return (
      <Entrance title="Home">
        <Loading />
      </Entrance>
    );

  if (state.mode === "unreachable")
    return (
      <Entrance title="Can't reach the portal" description="It may be restarting.">
        <Button className="w-full" onClick={() => void load()}>
          Try again
        </Button>
      </Entrance>
    );

  if (state.mode === "nowhere")
    return (
      <Entrance title="Nothing to open" description="This link doesn't lead back to a home app.">
        <Button asChild className="w-full">
          <a href="/">Go to the front page</a>
        </Button>
      </Entrance>
    );

  const { target, me } = state;

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.confirm({ app: target.key, password });
      window.location.replace(target.url);
    } catch (err) {
      setError(messageOf(err));
      setPassword("");
      setBusy(false);
    }
  }

  async function signOut() {
    await signOutEverywhere();
    window.location.replace(`/sign-in?return=${encodeURIComponent(target.url)}`);
  }

  return (
    <Entrance
      title="Enter your password again"
      description={`${target.name} asks for it when it hasn't been used for a while.`}
    >
      <form onSubmit={submit} className={entranceCard}>
        <p className="text-sm">
          Signed in as <span className="font-medium">{me.name}</span>
        </p>
        {/* For password managers: which account this password belongs to. */}
        <input
          type="email"
          name="username"
          autoComplete="username"
          value={me.email}
          readOnly
          hidden
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <FormError>{error}</FormError>
        <SubmitButton busy={busy} className="w-full">
          Open {target.name}
        </SubmitButton>
      </form>
      <p className="text-center text-xs text-muted-foreground">
        Not {me.name}?{" "}
        <button type="button" className="underline underline-offset-2" onClick={signOut}>
          Sign out
        </button>
      </p>
    </Entrance>
  );
}
