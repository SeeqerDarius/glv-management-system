import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { updateStaff } from "@/actions/staff";
import { StaffProfileImageField } from "@/components/staff-profile-image-field";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { auth } from "@/lib/auth";
import {
  assistantAdminPermissions,
  permissionLabels,
} from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { isSuperAdminRole } from "@/lib/roles";

type EditStaffPageProps = {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{
    error?: string;
  }>;
};

export default async function EditStaffPage({
  params,
  searchParams,
}: EditStaffPageProps) {
  const { id } = await params;
  const { error } = await searchParams;
  const session = await auth();
  const canManageStaff = isSuperAdminRole(session?.user?.role);

  if (!canManageStaff) {
    redirect(`/staff/${id}`);
  }

  const staff = await prisma.staff.findUnique({
    where: {
      id,
    },
    include: {
      user: true,
    },
  });

  if (!staff) {
    notFound();
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-950">Edit Staff</h1>
        <p className="mt-1 text-sm text-gray-600">
          Update contact details, position, access, assignment code, and status.
        </p>
      </div>

      <form
        action={updateStaff}
        encType="multipart/form-data"
        className="space-y-4 rounded-lg border bg-white p-5"
      >
        <input type="hidden" name="id" value={staff.id} />

        {error === "profile-image" ? (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            Unable to upload that profile picture. Use a JPG, PNG, WebP, or GIF
            up to 5MB and make sure Blob storage is configured.
          </p>
        ) : null}

        <StaffProfileImageField
          name={staff.fullName}
          currentImageUrl={staff.user?.profileImageUrl}
        />

        <label className="block space-y-1">
          <span className="text-sm font-medium text-gray-700">Full Name</span>
          <input
            name="fullName"
            defaultValue={staff.fullName}
            className="w-full border p-3 rounded"
            required
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium text-gray-700">Email</span>
          <input
            name="email"
            type="email"
            defaultValue={staff.email}
            className="w-full border p-3 rounded"
            required
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium text-gray-700">Phone</span>
          <input
            name="phone"
            defaultValue={staff.phone ?? ""}
            className="w-full border p-3 rounded"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium text-gray-700">
            Position / Rank
          </span>
          <input
            name="position"
            defaultValue={staff.position ?? ""}
            className="w-full rounded border p-3"
            placeholder="e.g. Procurement Officer, Supervisor"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium text-gray-700">Staff Code</span>
          <input
            name="code"
            defaultValue={staff.code}
            className="w-full border p-3 rounded uppercase"
            required
          />
        </label>

        <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
          <input
            type="checkbox"
            name="active"
            defaultChecked={staff.active}
            className="size-4"
          />
          Active
        </label>

        {canManageStaff ? (
          <label className="block space-y-1 rounded-md border border-lime-200 bg-lime-50 p-4">
            <span className="text-sm font-semibold text-gray-900">Monthly Salary</span>
            <input
              name="monthlySalary"
              type="number"
              min="0"
              step="0.01"
              defaultValue={staff.monthlySalary}
              className="w-full rounded border p-3"
            />
            <span className="block text-xs text-gray-600">Editable monthly payroll amount for this staff member.</span>
          </label>
        ) : null}

        {canManageStaff && staff.user ? (
          <fieldset className="space-y-3 rounded-md border border-blue-200 bg-blue-50 p-4">
            <div>
              <legend className="font-semibold text-gray-950">
                System Role
              </legend>
              <p className="mt-1 text-xs text-gray-600">
                Admin access follows the selected privileges. All Admin
                accounts must set up two-factor authentication.
              </p>
            </div>
            {staff.user.role === "SUPER_ADMIN" ? (
              <>
                <input type="hidden" name="role" value="SUPER_ADMIN" />
                <p className="rounded-md border bg-white p-3 text-sm font-medium text-gray-800">
                  Super Admin — this protected role cannot be changed here.
                </p>
              </>
            ) : (
              <label className="block space-y-1">
                <span className="text-sm font-medium text-gray-700">
                  Access level
                </span>
                <select
                  name="role"
                  defaultValue={staff.user.role}
                  className="w-full rounded border bg-white p-3"
                >
                  <option value="STAFF">Staff</option>
                  <option value="ADMIN">Admin</option>
                </select>
              </label>
            )}
          </fieldset>
        ) : null}

        {canManageStaff && staff.user ? (
          <fieldset className="space-y-3 rounded-md border border-lime-200 bg-lime-50 p-4">
            <div>
              <legend className="font-semibold text-gray-950">
                Assistant Admin Privileges
              </legend>
              <p className="mt-1 text-xs text-gray-600">
                These permissions control which modules the user can access.
                Super Admins retain full access.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {assistantAdminPermissions.map((permission) => (
                <label
                  key={permission}
                  className="flex items-center gap-2 rounded-md border bg-white p-3 text-sm text-gray-700"
                >
                  <input
                    type="checkbox"
                    name="permissions"
                    value={permission}
                    defaultChecked={staff.user?.permissions.includes(permission)}
                    className="size-4"
                  />
                  {permissionLabels[permission]}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        <div className="flex gap-3">
          <SubmitButton pendingLabel="Saving">Save Changes</SubmitButton>
          <Button asChild type="button" variant="outline">
            <Link href="/staff">Cancel</Link>
          </Button>
        </div>
      </form>
    </div>
  );
}
