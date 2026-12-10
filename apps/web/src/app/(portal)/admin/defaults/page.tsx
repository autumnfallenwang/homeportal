"use client";

import { type AccessEntry, type AdminApp, FAMILY_ROLES, type FamilyRole } from "@homeportal/shared";
import { Check } from "lucide-react";
import { useState } from "react";
import { AccessEditor } from "@/components/admin/access-editor";
import { PageHead } from "@/components/admin/page-head";
import { useLoad } from "@/components/admin/use-load";
import { FormError, Loading, SubmitButton } from "@/components/form";
import { api, messageOf } from "@/lib/api";
import { FAMILY_ROLE_LABEL } from "@/lib/format";

const load = async () => {
  const [apps, defaults] = await Promise.all([api.apps(), api.defaults()]);
  return { apps, defaults };
};

export default function DefaultsPage() {
  const { data, error } = useLoad(load);
  return (
    <div className="space-y-5">
      <PageHead
        title="Defaults"
        description="The apps filled in when you add a Parent or a Kid. Changing them doesn't change anyone already added."
      />
      <FormError>{error}</FormError>
      {!data && !error && <Loading />}
      {data && (
        <div className="grid gap-6 md:grid-cols-2">
          {FAMILY_ROLES.map((role) => (
            <DefaultsForm key={role} role={role} apps={data.apps} initial={data.defaults[role]} />
          ))}
        </div>
      )}
    </div>
  );
}

function DefaultsForm({
  role,
  apps,
  initial,
}: {
  role: FamilyRole;
  apps: AdminApp[];
  initial: AccessEntry[];
}) {
  const [access, setAccess] = useState(initial);
  const [state, setState] = useState<"same" | "changed" | "busy" | "saved">("same");
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setState("busy");
    setError(null);
    try {
      await api.setDefaults(role, access);
      setState("saved");
    } catch (err) {
      setError(messageOf(err));
      setState("changed");
    }
  }

  return (
    <section aria-label={FAMILY_ROLE_LABEL[role]} className="space-y-3">
      <h2 className="font-medium">{FAMILY_ROLE_LABEL[role]}</h2>
      <AccessEditor
        apps={apps}
        value={access}
        onChange={(value) => {
          setAccess(value);
          setState("changed");
        }}
      />
      <FormError>{error}</FormError>
      <div className="flex items-center gap-3">
        <SubmitButton
          type="button"
          size="sm"
          busy={state === "busy"}
          disabled={state !== "changed"}
          onClick={() => void save()}
        >
          Save
        </SubmitButton>
        {state === "saved" && (
          <span role="status" className="flex items-center gap-1 text-sm text-muted-foreground">
            <Check className="size-4 text-ok" /> Saved
          </span>
        )}
      </div>
    </section>
  );
}
