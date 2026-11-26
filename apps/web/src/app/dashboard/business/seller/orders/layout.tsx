import { ProtectedRoute } from "@/components/protected-route";
import { SellerWorkspaceShell } from "../dashboard/SellerWorkspace";

export default function SellerOrdersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ProtectedRoute roles={["SELLER"]}>
      <SellerWorkspaceShell>{children}</SellerWorkspaceShell>
    </ProtectedRoute>
  );
}
