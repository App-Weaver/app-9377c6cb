import Link from "next/link";
import AuthForm from "@/components/AuthForm";

export const metadata = { title: "Sign up — Purrductive" };

export default function SignUpPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <Link href="/" className="text-2xl font-extrabold text-accent-dark">🐾 Purrductive</Link>
      <AuthForm mode="sign-up" />
    </main>
  );
}
