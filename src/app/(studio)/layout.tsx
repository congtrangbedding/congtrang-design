import { Sidebar } from "@/components/sidebar";
import { requireMember } from "@/lib/auth";
import { environmentLabel } from "@/lib/supabase/env";
import { signOutAction } from "./auth-actions";

export const dynamic = "force-dynamic";

/** Every page in the studio requires a signed-in HOMIES member. */
export default async function StudioLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const member = await requireMember();
  return (
    <div className="min-h-screen md:flex">
      <Sidebar email={member.email} signOut={signOutAction} environment={environmentLabel()} />
      <main className="min-w-0 flex-1 md:ml-64">
        <div className="mx-auto max-w-7xl px-5 py-8 md:px-10">{children}</div>
      </main>
    </div>
  );
}
