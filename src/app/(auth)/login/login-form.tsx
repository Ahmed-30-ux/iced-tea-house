"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginAction } from "@/actions/auth";

export function LoginForm({ businessName }: { hasData: boolean; businessName: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-[28px] font-bold tracking-[-0.02em] text-[#31211a]">Sign in</h1>
        <p className="mt-1 text-sm text-[#70584c]">{businessName}</p>
      </div>

      <form
        action={async (formData: FormData) => {
          setError(null);
          setPending(true);
          const res = await loginAction(null, formData);
          setPending(false);
          if (res.ok) {
            toast.success("Signed in");
            router.push((res as { ok: true; data?: { redirect?: string } }).data?.redirect || "/dashboard");
            router.refresh();
          } else {
            setError(res.error);
          }
        }}
        className="space-y-4"
      >
        <div>
          <Label htmlFor="email" className="text-[#5a4339]">Account</Label>
          <Input
            id="email"
            name="email"
            type="text"
            autoComplete="username"
            required
            placeholder="Email or account name"
            className="border-[#ad8874] bg-white text-[#31211a] placeholder:text-[#806a5f] focus-visible:ring-[#82361f]"
          />
        </div>
        <div>
          <Label htmlFor="password" className="text-[#5a4339]">Password</Label>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              placeholder="Password"
              className="border-[#ad8874] bg-white pr-10 text-[#31211a] placeholder:text-[#806a5f] focus-visible:ring-[#82361f]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#70584c] hover:bg-[#fbe7d8] hover:text-[#31211a]"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {error && (
          <p className="rounded-[8px] border border-[#f0c2aa] bg-[#fde8e3] px-3 py-2 text-sm text-[#992f27]" role="alert">
            {error}
          </p>
        )}

        <Button type="submit" disabled={pending} className="h-11 w-full bg-[#a83f21] text-white hover:bg-[#90361d]">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
          {pending ? "Signing in..." : "Sign in"}
        </Button>
      </form>
    </div>
  );
}
