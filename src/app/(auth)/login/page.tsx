import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const session = await getSession();
  if (session) redirect(session.role === "STAFF" ? "/orders/new" : "/dashboard");

  const business = await prisma.business.findFirst({ include: { _count: { select: { users: true } } } });
  const hasData = !!business && business._count.users > 0;

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#faf5ed] px-4 py-10">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 -top-40 h-[36rem] w-[36rem] rounded-full bg-[#f0c2aa]/60 blur-[120px]" />
        <div className="absolute -bottom-40 -right-32 h-[34rem] w-[34rem] rounded-full bg-[#fbe7d8]/80 blur-[120px]" />
      </div>

      <div className="relative z-10 w-full max-w-[392px]">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-10 w-fit items-center justify-center rounded-[12px] bg-[#fbe7d8] px-4 text-[28px] font-bold tracking-[-0.055em] text-[#a83f21]">
            iced.
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8a6a5a]">TEA HOUSE</p>
        </div>

        <div className="rounded-[16px] border border-[#e6cfc0] bg-[#fffbf7] p-6 shadow-[0_8px_30px_rgba(49,33,26,0.06)]">
          <LoginForm hasData={hasData} businessName={business?.name ?? "Iced Tea House"} />
        </div>
      </div>
    </div>
  );
}
