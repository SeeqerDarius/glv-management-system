import { redirect } from "next/navigation";
import { StaffForm } from "@/components/staff-form";
import { auth } from "@/lib/auth";
import { isSuperAdminRole } from "@/lib/roles";

export default async function NewStaffPage() {
  const session = await auth();

  if (!isSuperAdminRole(session?.user?.role)) {
    redirect("/staff");
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-950">Add Staff</h1>
        <p className="mt-1 text-sm text-gray-600">
          Staff codes are generated from the name unless you enter one. A linked
          staff login will be created with a random one-time password. If SMS is
          enabled and a valid staff phone is provided, GLV will text the sign-in
          link; share the temporary password separately.
        </p>
      </div>

      <StaffForm />
    </div>
  );
}
