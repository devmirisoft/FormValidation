// Run: npx tsx --test tests/universal-agreement.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { MERGE_FIELDS, renderAgreementHtml, sanitizeAgreementHtml, unknownFields } from "../src/modules/agreement/html";
import { UNIVERSAL_FIELDS, UNIVERSAL_FIELD_GROUPS } from "../src/modules/agreement/universal";

test("the fields panel follows the Create Customer form groups and never offers login fields", () => {
  assert.deepEqual(
    UNIVERSAL_FIELD_GROUPS.map((g) => g.title),
    ["Company details", "Address", "Tax", "Business terms", "Assignment", "Contacts", "Remarks", "Omsons", "Agreement"],
  );
  const keys = [...UNIVERSAL_FIELDS.keys()];
  assert.ok(!keys.some((k) => /user(name)?|password/i.test(k)), keys.join());
  const merge = new Set<string>(MERGE_FIELDS.map((f) => f.key));
  for (const k of keys) assert.ok(merge.has(k), `${k} must resolve when an agreement is sent`);
});

test("with no customer chosen, fields preview as highlighted labels and unknown tokens are flagged", () => {
  const src = "<p>{{customer.name}} at {{customer.address}} and {{nonsense}} <script>x</script></p>";
  const r = renderAgreementHtml(src, null, "placeholders", UNIVERSAL_FIELDS);
  assert.match(r.html, /<span class="merge-field">«Company name»<\/span>/);
  // customer.address is a merge field for one-off agreements but not a Create Customer form field.
  assert.deepEqual(r.unknown.sort(), ["customer.address", "nonsense"]);
  assert.deepEqual(unknownFields(src, UNIVERSAL_FIELDS).sort(), ["customer.address", "nonsense"]);
  assert.ok(!/script/.test(r.html));
  // The placeholder class survives the display sanitiser; any other span class doesn't.
  assert.match(sanitizeAgreementHtml(r.html).html, /class="merge-field"/);
  assert.doesNotMatch(sanitizeAgreementHtml('<span class="merge-field evil">x</span>').html, /class=/);
});

test("labels in placeholders are escaped", () => {
  const known = new Map([["customer.name", "<b>Name</b>"]]);
  assert.match(renderAgreementHtml("{{customer.name}}", null, "placeholders", known).html, /«&lt;b&gt;Name&lt;\/b&gt;»/);
});
