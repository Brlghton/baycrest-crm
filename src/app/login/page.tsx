import Image from "next/image";
import { login } from "@/app/login/actions";
import { SubmitButton } from "@/components/submit-button";
import { Input } from "@/components/ui/input";
import { firstParam } from "@/lib/text";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const error = firstParam((await searchParams).error);
  const configured = Boolean(process.env.APP_PASSWORD && process.env.SESSION_SECRET);

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          <Image src="/brand/baycrest-mark.png" alt="" width={128} height={128} className="size-28 sm:size-32" priority />
          <h1 className="mt-5 font-brand text-[clamp(1.75rem,6vw,2.25rem)] leading-none font-semibold tracking-[0.08em] uppercase">
            Baycrest
          </h1>
        </div>
        <form
          action={login}
          className="mt-8 grid gap-4 rounded-3xl border border-ink/10 bg-card p-6 shadow-[0_8px_30px_-12px_rgba(38,41,43,0.12)]"
        >
          <label className="grid gap-1.5 text-sm font-medium" htmlFor="password">
            Password
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              autoFocus
            />
          </label>
          <SubmitButton className="h-12 w-full text-base" pendingLabel="Checking…">
            Enter
          </SubmitButton>
          {!configured || error === "config" ? (
            <p className="rounded-2xl bg-deep px-4 py-3 text-sm">
              The server needs APP_PASSWORD and SESSION_SECRET before anyone can sign in.
            </p>
          ) : null}
          {error === "1" ? (
            <p className="rounded-2xl bg-deep px-4 py-3 text-sm">That password did not match.</p>
          ) : null}
        </form>
      </div>
    </main>
  );
}
