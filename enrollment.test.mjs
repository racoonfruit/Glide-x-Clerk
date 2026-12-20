import test from "node:test";
import assert from "node:assert/strict";
import { enroll, enrollmentState, matchesEnrollment } from "./enrollment.ts";
const phone = "+12125550101";
const user = {
  id: "enrolling",
  privateMetadata: { unrelated: "keep" },
  emailAddresses: [{ verification: { status: "verified" } }],
  phoneNumbers: [],
};
function fixture(other) {
  const writes = [];
  const users = {
    getUser: async () => user,
    getUserList: async () => ({ data: [user, other], totalCount: 2 }),
    updateUserMetadata: async (id, update) => writes.push({ id, update }),
  };
  return { users, writes };
}
test("only add Glide metadata", async () => {
  const c = fixture({ ...user, id: "other" });
  await enroll(c, user.id, phone);
  assert.deepEqual(c.writes, [
    {
      id: user.id,
      update: {
        privateMetadata: {
          glide: { authPolicy: "CLERK_PLUS_GLIDE", enrolled: true, phone },
        },
      },
    },
  ]);
  const saved = {
    ...user,
    privateMetadata: c.writes[0].update.privateMetadata,
  };
  assert.equal(enrollmentState(saved), "enrolled");
  assert(matchesEnrollment(saved, phone));
  assert(!matchesEnrollment(saved, "+12125550100"));
});
test("reject phone identifiers and private enrollments belonging to others", async () => {
  for (const fields of [
    { phoneNumbers: [{ phoneNumber: phone }] },
    { privateMetadata: { glide: { phone } } },
  ]) {
    const c = fixture({ ...user, id: "other", ...fields });
    await assert.rejects(enroll(c, user.id, phone), { status: 409 });
    assert.equal(c.writes.length, 0);
  }
});
test("refuse disabled, email-less, spike and existing primary accounts", () => {
  for (const fields of [
    { locked: true },
    { banned: true },
    { emailAddresses: [] },
    { privateMetadata: { glideSpike: true } },
    { privateMetadata: { glide: { authPolicy: "PHONE_PRIMARY" } } },
  ]) {
    assert.throws(() => enrollmentState({ ...user, ...fields }), {
      status: 409,
    });
  }
});
import { enrolledPhone } from "./enrollment.ts";
test("returning verification requires a valid enrolled sandbox target", () => {
  const binding = { authPolicy: "CLERK_PLUS_GLIDE", enrolled: true, phone };
  const target = (fields) =>
    enrolledPhone({
      ...user,
      privateMetadata: { glide: { ...binding, ...fields } },
    });
  assert.equal(target({}), phone);
  for (const fields of [
    { enrolled: false },
    { phone: "+12125550100" },
    { authPolicy: "PHONE_PRIMARY" },
    { phone: undefined },
  ])
    assert.throws(() => target(fields), { status: 409 });
});

test("sandbox accepts email accounts with missing or unverified status", () => {
  for (const verification of [undefined, null, { status: "unverified" }]) {
    const account = { ...user, emailAddresses: [{ verification }] };
    assert.equal(enrollmentState(account), "new");
    const glide = { authPolicy: "CLERK_PLUS_GLIDE", enrolled: true, phone };
    assert.equal(
      enrolledPhone({ ...account, privateMetadata: { glide } }),
      phone,
    );
  }
});
