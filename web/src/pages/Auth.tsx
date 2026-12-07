import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Flame, History } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { api, errorMessage, fieldErrors, type User } from "../lib/api";
import { keys, useAuthConfig, useMe } from "../hooks/queries";
import { Alert, Field, Logo, Spinner } from "../components/ui";
import { TryDemoButton } from "../components/Demo";

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen bg-surface lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link to="/" className="self-start" aria-label="CodeAtlas home"><Logo /></Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
          <p className="mt-1.5 text-ink-2">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </div>
      <div className="relative hidden overflow-hidden bg-primary lg:flex lg:flex-col lg:justify-center lg:px-16">
        <div className="absolute -right-24 -top-24 size-96 rounded-full bg-brand opacity-60" />
        <div className="absolute -bottom-32 -left-16 size-96 rounded-full bg-on-primary-container opacity-30" />
        <div className="relative max-w-md text-white">
          <p className="font-display text-4xl font-bold leading-tight tracking-tight">Every problem you solve, turned into something you remember.</p>
          <ul className="mt-10 space-y-5 text-[15px] text-white/90">
            <li className="flex gap-3"><Flame className="mt-0.5 size-5 shrink-0" /> Track solves, streaks and your LeetCode stats in one place.</li>
            <li className="flex gap-3"><BookOpen className="mt-0.5 size-5 shrink-0" /> Keep a note of the approach and the trick for each problem.</li>
            <li className="flex gap-3"><History className="mt-0.5 size-5 shrink-0" /> Revise at the right time before interviews.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function GoogleButton() {
  const { data } = useAuthConfig();
  if (!data?.google) return null;
  return (
    <>
      <a href="/api/auth/google" className="btn-secondary h-11 w-full">
        <svg viewBox="0 0 24 24" className="size-4" aria-hidden><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9z"/></svg>
        Continue with Google
      </a>
      <div className="my-6 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
    </>
  );
}

function useAuthSubmit(path: "/auth/login" | "/auth/signup") {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  return useMutation({
    mutationFn: async (body: Record<string, string>) => (await api.post<{ user: User }>(path, body)).data.user,
    onSuccess: (user) => {
      qc.setQueryData(keys.me, user);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(path === "/auth/signup" || !user.leetcodeUsername ? "/connect" : from || "/dashboard", { replace: true });
    },
  });
}

const googleErrors: Record<string, string> = {
  google: "Google sign-in didn't complete. Please try again.",
  google_disabled: "Google sign-in isn't set up on this server yet.",
};

export function LoginPage() {
  const { data: me } = useMe();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ email: "", password: "" });
  const submit = useAuthSubmit("/auth/login");
  // After a successful submit, useAuthSubmit decides where to go.
  if (me && !submit.isSuccess) return <Navigate to="/dashboard" replace />;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate(form);
  };
  const urlError = googleErrors[params.get("error") ?? ""];

  return (
    <AuthShell title="Welcome back" subtitle="Log in to continue your practice.">
      <GoogleButton />
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {(submit.error || urlError) && <Alert>{submit.error ? errorMessage(submit.error) : urlError}</Alert>}
        <Field label="Email">
          <input className="input h-11" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Password">
          <input className="input h-11" type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <button className="btn-primary h-11 w-full" disabled={submit.isPending}>
          {submit.isPending && <Spinner />} Log in
        </button>
      </form>
      <p className="mt-6 text-center text-ink-2">New to CodeAtlas? <Link to="/signup" className="font-medium text-primary hover:underline">Create an account</Link></p>
      <div className="mt-3 text-center text-[13px] text-ink-2">Just looking around? <TryDemoButton className="inline-flex items-center gap-1 font-medium text-primary hover:underline [&>svg]:size-3.5" label="Try the demo" /></div>
    </AuthShell>
  );
}

export function SignupPage() {
  const { data: me } = useMe();
  const [form, setForm] = useState({ email: "", username: "", password: "" });
  const submit = useAuthSubmit("/auth/signup");
  if (me && !submit.isSuccess) return <Navigate to="/dashboard" replace />;
  const errors = fieldErrors(submit.error);
  const topError = submit.error && !Object.keys(errors).length ? errorMessage(submit.error) : null;

  return (
    <AuthShell title="Create your account" subtitle="Free. Takes about a minute.">
      <GoogleButton />
      <form onSubmit={(e) => { e.preventDefault(); submit.mutate(form); }} className="space-y-4" noValidate>
        {topError && <Alert>{topError}</Alert>}
        <Field label="Email" error={errors.email}>
          <input className="input h-11" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Username" error={errors.username} hint="Shown to friends. Letters, numbers and underscores.">
          <input className="input h-11" autoComplete="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} />
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters.">
          <input className="input h-11" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <button className="btn-primary h-11 w-full" disabled={submit.isPending}>
          {submit.isPending && <Spinner />} Create account
        </button>
      </form>
      <p className="mt-6 text-center text-ink-2">Already have an account? <Link to="/login" className="font-medium text-primary hover:underline">Log in</Link></p>
    </AuthShell>
  );
}
