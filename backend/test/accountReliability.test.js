const test = require("node:test");
const assert = require("node:assert/strict");
const { suggestedEmail, normalizeEmail } = require("../src/utils/emailAddress");
const { uniqueRoles, portalRole, withRoles, isAllowedRoleCombination } = require("../src/utils/userRoles");

test("common email domain mistakes are caught before sending", () => {
  assert.equal(suggestedEmail(" Person@GMIAL.com "), "person@gmail.com");
  assert.equal(suggestedEmail("person@example.com"), null);
  assert.equal(normalizeEmail(" Person@Example.com "), "person@example.com");
});

test("participant, trainer, and assessor-compatible roles may combine but administration stays dedicated", () => {
  assert.equal(isAllowedRoleCombination(["USER", "TRAINER"]), true);
  assert.equal(isAllowedRoleCombination(["ADMIN"]), true);
  assert.equal(isAllowedRoleCombination(["SUPER_ADMIN"]), true);
  assert.equal(isAllowedRoleCombination(["USER", "ADMIN"]), false);
  assert.equal(isAllowedRoleCombination(["TRAINER", "SUPER_ADMIN"]), false);
  assert.equal(isAllowedRoleCombination(["ADMIN", "SUPER_ADMIN"]), false);
});

test("one non-administrator identity can hold participant and trainer workspace roles", () => {
  const user = { id: 7, role: "USER", roleGrants: [{ role: "USER" }, { role: "TRAINER" }] };
  assert.deepEqual(uniqueRoles(user), ["USER", "TRAINER"]);
  assert.equal(portalRole("TRAINER", uniqueRoles(user)), "TRAINER");
  assert.equal(portalRole("ADMIN", uniqueRoles(user)), null);
  assert.equal(portalRole("SUPER_ADMIN", uniqueRoles(user)), null);
  assert.deepEqual(withRoles(user, "TRAINER").roles, ["USER", "TRAINER"]);
});
