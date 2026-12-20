import type { ClerkClient, User } from "@clerk/backend";
const busy = new Set<string>();
export function primary(u: User, phone: string) {
  const meta = u.privateMetadata;
  const policy = meta?.glide as
    { authPolicy?: string; enrolled?: boolean; phone?: string } | undefined;
  // Only the known sandbox number can reuse the original spike binding.
  const eligible =
    policy === undefined
      ? meta?.glideSpike === true && phone === "+12125550100"
      : policy?.authPolicy === "PHONE_PRIMARY" &&
        policy.enrolled === true &&
        policy.phone === phone;
  return (
    eligible &&
    !u.banned &&
    !u.locked &&
    u.phoneNumbers.some(
      (p) => p.phoneNumber === phone && p.verification?.status === "verified",
    )
  );
}
export async function provision(clerk: ClerkClient, phone: string) {
  const conflict = () =>
    Object.assign(Error("Binding unavailable"), {
      status: 409,
      code: "BINDING_UNAVAILABLE",
    });
  if (busy.has(phone)) throw conflict();
  busy.add(phone);
  try {
    const { data, totalCount } = await clerk.users.getUserList({
      phoneNumber: [phone],
    });
    if (totalCount === 0)
      return await clerk.users.createUser({
        phoneNumber: [phone],
        skipPasswordRequirement: true,
        privateMetadata: {
          glide: { authPolicy: "PHONE_PRIMARY", enrolled: true, phone },
        },
      });
    if (totalCount !== 1 || !primary(data[0], phone)) throw conflict();
    return data[0];
  } finally {
    busy.delete(phone);
  }
}
