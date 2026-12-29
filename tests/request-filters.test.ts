// Run: npx tsx --test tests/request-filters.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFilters } from "../src/modules/request-form/queries";

test("validation requests open on pending approval, and only when nothing was asked for", () => {
  assert.equal(parseFilters({}).status, "REVISION_PENDING_APPROVAL");
  assert.equal(parseFilters({ filtered: "1" }).status, ""); // "all statuses" or "Clear filters"
  assert.equal(parseFilters({ stage: "REQUEST" }).status, ""); // dashboard links
  assert.equal(parseFilters({ q: "" }).status, ""); // top-bar search
  assert.equal(parseFilters({ status: "DRAFT" }).status, "DRAFT");
});
