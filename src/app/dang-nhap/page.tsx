import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EnvironmentBadge } from "@/components/environment-badge";
import { environmentLabel, readSupabasePublicEnv } from "@/lib/supabase/env";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Đăng nhập" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ tiep?: string; loi?: string }> }) {
  const { tiep, loi } = await searchParams;
  const configured = readSupabasePublicEnv() !== null;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-sidebar px-4">
      <EnvironmentBadge env={environmentLabel()} />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <div className="text-xl font-bold tracking-[0.2em] text-sidebar">HOMIES</div>
          <CardTitle className="mt-2">Đăng nhập</CardTitle>
          <CardDescription>AI Design Studio · chỉ dành cho thành viên HOMIES được cấp quyền.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!configured ? (
            <Alert variant="warning">
              Supabase chưa được cấu hình. Điền NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY trong
              .env.local (xem docs/SUPABASE_SETUP.md).
            </Alert>
          ) : (
            <>
              {loi === "khong-co-quyen" ? (
                <Alert variant="destructive">Tài khoản này chưa được cấp quyền truy cập HOMIES.</Alert>
              ) : null}
              <LoginForm next={tiep ?? "/"} />
              <p className="text-xs text-muted-foreground">Không có đăng ký công khai. Liên hệ quản trị viên để được cấp tài khoản.</p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
