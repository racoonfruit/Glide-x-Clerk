import test from "node:test";
import assert from "node:assert/strict";
import { provision } from "./identity.ts";
const phone = "+12125550100";
const user = {
  privateMetadata: { glideSpike: true },
  phoneNumbers: [{ phoneNumber: phone, verification: { status: "verified" } }],
};
function fixture(data) {
  return {
    users: {
      getUserList: async () => ({ data, totalCount: data.length }),
      createUser: async (args) => {
        assert.equal(data.length, 0);
        return args;
      },
    },
  };
}
test("new phone-only user", async () => {
  const u = await provision(fixture([]), phone);
  assert.deepEqual(u.phoneNumber, [phone]);
  assert.equal(u.skipPasswordRequirement, true);
});
test("reuse the spike account", async () =>
  assert.equal(await provision(fixture([user]), phone), user));
test("refuse unrelated, ambiguous, disabled and unverified accounts", async () => {
  for (const data of [
    [{}],
    [user, user],
    [{ ...user, banned: true }],
    [{ ...user, locked: true }],
    [{ ...user, phoneNumbers: [] }],
  ])
    await assert.rejects(provision(fixture(data), phone), { status: 409 });
});
test("MFA overrides legacy spike marker", async () => {
  await assert.rejects(
    provision(
      fixture([
        {
          ...user,
          privateMetadata: {
            glideSpike: true,
            glide: { authPolicy: "CLERK_PLUS_GLIDE" },
          },
        },
      ]),
      phone,
    ),
    { status: 409 },
  );
});
test("new primary binding works only for its verified number", async () => {
  const created = await provision(fixture([]), phone);
  const bound = { ...user, privateMetadata: created.privateMetadata };
  assert.equal(await provision(fixture([bound]), phone), bound);
  await assert.rejects(provision(fixture([bound]), "+12125550110"), {
    status: 409,
  });
});
test("concurrent attempts cannot provision twice", async () => {
  const pending = provision(fixture([]), phone);
  await assert.rejects(provision(fixture([]), phone), { status: 409 });
  await pending;
});
