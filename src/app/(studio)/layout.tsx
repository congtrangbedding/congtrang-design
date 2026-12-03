import { GlobalRouteProgress } from "@/components/global-route-progress";
import { Sidebar } from "@/components/sidebar";
import { WorkflowPrefsProvider } from "@/components/workflow-prefs";
import { requireMember } from "@/lib/auth";
import { environmentLabel } from "@/lib/supabase/env";
import { getWorkflowSettings } from "@/modules/workflow/settings";
import { signOutAction } from "./auth-actions";

export const dynamic = "force-dynamic";

/** Every page in the studio requires a signed-in HOMIES member. */
export default async function StudioLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const member = await requireMember();
  const workflow = await getWorkflowSettings(member.supabase);
  return (
    <WorkflowPrefsProvider autoAdvance={workflow.autoAdvance} showProcessingStatus={workflow.showProcessingStatus}>
      <GlobalRouteProgress />
      <div className="min-h-screen md:flex">
        <Sidebar email={member.email} signOut={signOutAction} environment={environmentLabel()} />
        <main className="min-w-0 flex-1 md:ml-64">
          <div className="mx-auto max-w-7xl px-5 py-8 md:px-10">{children}</div>
        </main>
      </div>
    </WorkflowPrefsProvider>
  );
}
