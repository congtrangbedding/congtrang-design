import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { getSettings } from "@/modules/settings/settings";
import { SettingsForm } from "./settings-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cài đặt" };

export default async function SettingsPage() {
  const { supabase } = await requireMember();
  const settings = await getSettings(supabase);
  return (
    <>
      <PageHeader title="Cài đặt" description="Cấu hình cơ bản. Giá nhà cung cấp AI, thông số in và rubric sẽ được bổ sung ở các giai đoạn sau." />
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Ngân sách & giới hạn</CardTitle>
            <CardDescription>Giá trị được lưu trong cơ sở dữ liệu và giữ nguyên sau khi khởi động lại.</CardDescription>
          </CardHeader>
          <CardContent>
            <SettingsForm values={settings} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Nhà cung cấp AI</CardTitle>
          </CardHeader>
          <CardContent>
            <Alert>Giai đoạn 01 không kết nối API trả phí. Không có lệnh gọi AI nào được thực hiện.</Alert>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
