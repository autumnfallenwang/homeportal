"use client";

import { PASSWORD_MIN } from "@homeportal/shared";
import { type SyntheticEvent, useCallback, useEffect, useState } from "react";
import { Entrance, entranceCard } from "@/components/entrance";
import { Field, FormError, Loading, SubmitButton } from "@/components/form";
import { Button } from "@/components/ui/button";
import { api, messageOf } from "@/lib/api";
import { sentBackJustNow } from "@/lib/return-loop";

type Target = { url: string; name: string } | null;
type Mode = "loading" | "sign-in" | "setup" | "loop" | "unreachable";

/**
 * Sign in, then go back to the app that sent you (`?return=<its page>`) or to the front page. On first run it creates
 * the portal's admin instead. The API decides which return addresses are ours.
 */
export default function SignInPage() {
  const [mode, setMode] = useState<Mode>("loading");
  const [target, setTarget] = useState<Target>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setMode("loading");
    const wanted = new URLSearchParams(window.location.search).get("return");
    try {
      const [back, me, setup] = await Promise.all([
        wanted ? api.returnTarget(wanted) : null,
        api.me(),
        api.setupState(),
      ]);
      setTarget(back);
      if (!me) return setMode(setup.needsAdmin ? "setup" : "sign-in");
      if (back && sentBackJustNow(window.sessionStorage, back.url)) return setMode("loop");
      window.location.replace(back?.url ?? "/");
    } catch {
      setMode("unreachable");
    }
  }, []);

  useEffect(() => void load(), [load]);

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "setup") await api.setup({ name, email, password });
      else await api.signIn({ email, password });
      window.location.replace(target?.url ?? "/");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  if (mode === "loading")
    return (
      <Entrance title="Home">
        <Loading />
      </Entrance>
    );

  if (mode === "unreachable")
    return (
      <Entrance title="Can't reach the portal" description="It may be restarting.">
        <Button className="w-full" onClick={() => void load()}>
          Try again
        </Button>
      </Entrance>
    );

  if (mode === "loop" && target)
    return (
      <Entrance
        title={`${target.name} didn't let you in`}
        description={`You're signed in here, but ${target.name} sent you back to sign in. Tell a portal admin if it keeps happening.`}
      >
        <div className="flex flex-col gap-2">
          <Button asChild>
            <a href={target.url}>Try {target.name} again</a>
          </Button>
          <Button asChild variant="outline">
            <a href="/">Go to the front page</a>
          </Button>
        </div>
      </Entrance>
    );

  const setup = mode === "setup";
  return (
    <Entrance
      title={setup ? "Set up the portal" : "Sign in"}
      description={
        setup
          ? "Create the portal's admin. You add everyone else afterwards."
          : target
            ? `To open ${target.name}`
            : "One sign-in for all the home apps"
      }
    >
      <form onSubmit={submit} className={entranceCard}>
        {setup && (
          <Field
            label="Your name"
            autoComplete="name"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
        <Field
          label="Email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label="Password"
          type="password"
          autoComplete={setup ? "new-password" : "current-password"}
          required
          {...(setup
            ? { minLength: PASSWORD_MIN, hint: `At least ${PASSWORD_MIN} characters.` }
            : {})}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <FormError>{error}</FormError>
        <SubmitButton busy={busy} className="w-full">
          {setup ? "Create admin" : "Sign in"}
        </SubmitButton>
      </form>
      {!setup && (
        <p className="text-center text-xs text-muted-foreground">
          Forgot your password? Ask a portal admin for a new link.
        </p>
      )}
    </Entrance>
  );
}
