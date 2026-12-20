import type { ClerkClient, User } from "@clerk/backend";
type Binding = { authPolicy?: string; phone?: string; enrolled?: boolean };
const conflict = () =>
  Object.assign(Error("Binding unavailable"), {
    status: 409,
    code: "BINDING_UNAVAILABLE",
  });
export function enrollmentState(user: User) {
  const binding = user.privateMetadata.glide as Binding | undefined;
  if (
    user.banned ||
    user.locked ||
    user.privateMetadata.glideSpike ||
    // Sandbox email accounts may lack Clerk verification metadata.
    !user.emailAddresses.length
  )
    throw conflict();
  if (binding === undefined) return "new";
  if (
    binding?.authPolicy === "CLERK_PLUS_GLIDE" &&
    binding.enrolled &&
    binding.phone
  )
    return "enrolled";
  throw conflict();
}
export function matchesEnrollment(user: User, phone: string) {
  const g = user.privateMetadata.glide as Binding | undefined;
  return (
    !user.banned &&
    !user.locked &&
    g?.authPolicy === "CLERK_PLUS_GLIDE" &&
    g.enrolled === true &&
    g.phone === phone
  );
}
// Single sandbox process. Serialize writes so two users can't claim the same number.
let writing = false;
export async function enroll(clerk: ClerkClient, id: string, phone: string) {
  if (writing) throw conflict();
  writing = true;
  try {
    const user = await clerk.users.getUser(id);
    if (enrollmentState(user) !== "new") throw conflict();
    // Small sandbox. Check both Clerk phone identifiers and private MFA bindings.
    for (let offset = 0; ;) {
      const { data, totalCount } = await clerk.users.getUserList({
        limit: 100,
        offset,
      });
      for (const other of data)
        if (
          other.id !== id &&
          (other.phoneNumbers.some((n) => n.phoneNumber === phone) ||
            (other.privateMetadata.glide as Binding | undefined)?.phone ===
              phone)
        )
          throw conflict();
      offset += data.length;
      if (offset >= totalCount) break;
      if (!data.length) throw conflict();
    }
    await clerk.users.updateUserMetadata(id, {
      privateMetadata: {
        glide: { authPolicy: "CLERK_PLUS_GLIDE", enrolled: true, phone },
      },
    });
  } finally {
    writing = false;
  }
}

export function enrolledPhone(user: User) {
  const phone = (user.privateMetadata.glide as Binding | undefined)?.phone;
  if (
    enrollmentState(user) !== "enrolled" ||
    !phone ||
    !matchesEnrollment(user, phone) ||
    !/^\+121255501(01|10|20|44|50)$/.test(phone)
  )
    throw conflict();
  return phone;
}
