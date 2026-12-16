"use client";

import { type LucideIcon, Monitor, Moon, Sun } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { onAppearanceChange } from "@/components/appearance-sync";
import { Section } from "@/components/shell/section";
import { Page } from "@/components/shell/shell";
import {
  readMode,
  readSize,
  saveAppearance,
  TEXT_SIZES,
  type TextSize,
  type ThemeMode,
} from "@/lib/appearance";
import { cn } from "@/lib/utils";

const MODES: { key: ThemeMode; label: string; icon: LucideIcon }[] = [
  { key: "light", label: "Light", icon: Sun },
  { key: "dark", label: "Dark", icon: Moon },
  { key: "system", label: "System", icon: Monitor },
];

/** Settings › Appearance: for the portal only, in this browser only. */
export default function AppearancePage() {
  const [mode, setMode] = useState(readMode);
  const [size, setSize] = useState(readSize);

  // Another tab of the portal may change them.
  useEffect(
    () =>
      onAppearanceChange(() => {
        setMode(readMode());
        setSize(readSize());
      }),
    [],
  );

  return (
    <Page
      title="Appearance"
      description="Saved in this browser only, so a tablet and a laptop can differ. The other home apps keep their own."
    >
      <div className="max-w-xl space-y-6">
        <Section title="Mode" description="System follows this device's light or dark setting.">
          <Choices
            name="mode"
            label="Mode"
            value={mode}
            options={MODES.map(({ key, label, icon: Icon }) => ({
              key,
              label: (
                <>
                  <Icon aria-hidden="true" className="size-4" />
                  {label}
                </>
              ),
            }))}
            onChange={(next) => {
              setMode(next);
              saveAppearance({ mode: next });
            }}
          />
        </Section>
        <Section title="Text size">
          <Choices
            name="size"
            label="Text size"
            value={size}
            options={TEXT_SIZES.map(({ key, label, scale }) => ({
              key,
              label: (
                <>
                  <span
                    aria-hidden="true"
                    style={{ fontSize: `${scale}em` }}
                    className="font-medium"
                  >
                    Aa
                  </span>
                  {label}
                </>
              ),
            }))}
            onChange={(next: TextSize) => {
              setSize(next);
              saveAppearance({ size: next });
            }}
          />
        </Section>
      </div>
    </Page>
  );
}

/** A row of choices, one picked: radio buttons that look like buttons. */
function Choices<T extends string>({
  name,
  label,
  value,
  options,
  onChange,
}: {
  name: string;
  label: string;
  value: T;
  options: { key: T; label: ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.key}
            className={cn(
              "flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3.5 text-sm transition-colors",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand",
              value === option.key
                ? "border-brand bg-brand-soft font-medium text-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.key}
              checked={value === option.key}
              onChange={() => onChange(option.key)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
