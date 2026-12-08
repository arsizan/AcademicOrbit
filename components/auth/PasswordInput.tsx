"use client";

// Password field with an eye button to show or hide what was typed.

import { useState, type ChangeEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { AUTH_INPUT } from "./AuthShell";

/**
 * Used by the login, sign-up and reset-password pages. All props come from that page's form state
 * (value/onChange) plus field id, autocomplete hint and error state.
 */
export default function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  placeholder,
  describedBy,
  invalid,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  autoComplete: "current-password" | "new-password";
  placeholder?: string;
  describedBy?: string;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const [shown, setShown] = useState(false);

  return (
    <div className="relative">
      <input
        id={id}
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        className={`${AUTH_INPUT} pr-12 disabled:opacity-60`}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
      />
      {/* Eye button: show / hide the password */}
      <button
        type="button"
        onClick={() => setShown((current) => !current)}
        aria-label={shown ? "Hide what you typed" : "Show what you typed"}
        aria-pressed={shown}
        className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        {shown ? <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" /> : <Eye className="h-[18px] w-[18px]" aria-hidden="true" />}
      </button>
    </div>
  );
}
