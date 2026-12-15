"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Save } from "lucide-react";
import { Button, buttonClass } from "@/src/components/ui/Button";
import { CheckboxGrid } from "@/src/components/ui/CheckboxGrid";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { iconProps, input, label, textLink } from "@/src/components/ui/styles";
import type { Gender, StaffLevel } from "@/src/generated/prisma/enums";
import { ROLE_LABELS, STAFF_LEVELS, STAFF_LEVEL_LABELS } from "@/src/lib/permissions";
import { CITIES_BY_STATE, REGION_LABELS, SALES_REGIONS, cityKey, stateOfCity, type SalesRegion } from "@/src/lib/territory";
import { Section } from "@/src/modules/dealers/components/DealerForm";
import { Segmented } from "@/src/modules/dealers/components/Segmented";
import { saveStaff, type StaffActionResult } from "../actions";
import type { StaffFormContext } from "../queries";
import { adultCutoff } from "../schema";

/** Internal roles only: dealer logins are given from the dealer's contacts. */
const ROLES = ["ADMIN", "STAFF", "QC_HEAD"] as const;
const GENDERS: { value: Gender; label: string }[] = [
  { value: "MALE", label: "Male" },
  { value: "FEMALE", label: "Female" },
  { value: "OTHER", label: "Other" },
];

export type StaffFormValues = {
  id?: string;
  name: string;
  username: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  role: (typeof ROLES)[number];
  staffLevel: StaffLevel | "";
  region: SalesRegion | "";
  /** SM only: the ASM they report to, if any. Every other manager is derived on the server. */
  reportsToId: string;
  territoryStates: string[];
  territoryCities: string[];
  city: string;
  state: string;
  gender: Gender | "";
};

type TextKey = "name" | "username" | "email" | "phone" | "dateOfBirth" | "city" | "state";

export function StaffForm({
  initial,
  context,
  invited,
}: {
  initial: StaffFormValues;
  context: StaffFormContext;
  /** True for a new user, or one who hasn't set a password yet: saving emails them an invite link. */
  invited: boolean;
}) {
  const [v, setV] = useState(initial);
  const [result, setResult] = useState<StaffActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const errors = result?.fieldErrors ?? {};
  const set = (patch: Partial<StaffFormValues>) => setV((prev) => ({ ...prev, ...patch }));

  // Everything below is derived from the current values, so switching role, level or region never leaves stale picks.
  // Admin → (QC Head, NSM → RSM → ASM → SM): the QC Head, NSM and SM pick their manager; RSM and ASM get theirs from the region.
  const level = v.role === "STAFF" ? v.staffLevel : "";
  const underAdmin = v.role === "QC_HEAD" || level === "NSM";
  const adminId = context.admins.some((a) => a.id === v.reportsToId)
    ? v.reportsToId
    : context.admins.length === 1
      ? context.admins[0].id // the only choice
      : "";
  const picksRegion = level === "RSM" || level === "ASM";
  const asm = level === "SM" ? context.asms.find((a) => a.id === v.reportsToId) : undefined;
  const regionInfo = picksRegion && v.region ? context.regions[v.region] : null;
  const regionName = v.region ? REGION_LABELS[v.region] : "";
  const otherRsm = regionInfo?.rsm && regionInfo.rsm.id !== v.id ? regionInfo.rsm : null;
  const nsm = context.nsm && context.nsm.id !== v.id ? context.nsm : null;
  const allowedStates = level === "SM" ? (asm?.territoryStates ?? []) : level === "ASM" ? (regionInfo?.states ?? []) : [];
  const territoryStates = v.territoryStates.filter((s) => allowedStates.includes(s));
  const territoryCities = v.territoryCities.filter((c) => allowedStates.includes(stateOfCity(c) ?? ""));

  // RSM and ASM: who the region gives them, or why it can't yet.
  const boss = level === "RSM" ? nsm && { ...nsm, title: "NSM" } : otherRsm && { ...otherRsm, title: `${regionName}'s RSM` };
  const reportsTo = !boss
    ? { ok: false, text: level === "RSM" ? "There's no NSM yet. Add the NSM first." : `${regionName} has no RSM yet. Add the RSM first.` }
    : boss.deactivated
      ? { ok: false, text: `${boss.title}, ${boss.name}, is deactivated. Reactivate them first.` }
      : { ok: true, text: `${boss.name} (${level === "RSM" ? "NSM" : "RSM"})` };

  const submit = () =>
    startTransition(async () => {
      const res = await saveStaff({
        ...v,
        staffLevel: level,
        region: picksRegion ? v.region : "",
        reportsToId: underAdmin ? adminId : (asm?.id ?? ""),
        territoryStates: level === "ASM" ? territoryStates : [],
        territoryCities: level === "SM" ? territoryCities : [],
      });
      // Success redirects to the staff list, so only failures come back.
      if (res) {
        setResult(res);
        document.getElementById(Object.keys(res.fieldErrors ?? {})[0] ?? "")?.focus();
      }
    });

  const text = (key: TextKey, labelText: string, opts: { required?: boolean; hint?: string; type?: string; placeholder?: string; max?: string } = {}) => (
    <FieldRow id={key} label={labelText} required={opts.required} hint={opts.hint} error={errors[key]}>
      <input
        {...fieldProps(key, errors[key], opts.hint)}
        type={opts.type ?? "text"}
        value={v[key]}
        placeholder={opts.placeholder}
        max={opts.max}
        autoComplete="off"
        onChange={(e) => set({ [key]: e.target.value } as Partial<StaffFormValues>)}
        className={`${input} ${opts.type === "tel" || opts.type === "date" ? "tabular-nums" : ""}`}
      />
    </FieldRow>
  );

  const radioError = (key: "role" | "staffLevel") =>
    errors[key] && (
      <div className="mt-1.5">
        <InlineMessage tone="danger" size="xs">{errors[key]}</InlineMessage>
      </div>
    );

  const noStates = level === "ASM" && regionInfo && regionInfo.states.length === 0 && (
    <InlineMessage tone="warning">
      <span>
        {regionName} has no states yet. Set them on the{" "}
        <Link href="/staff/regions" className={textLink}>Regions page</Link> first.
      </span>
    </InlineMessage>
  );

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="max-w-3xl"
    >
      <Section first title="Details" description="They sign in with either the username or the email.">
        {text("name", "Full name", { required: true })}
        <div className="grid gap-5 sm:grid-cols-2">
          {text("username", "Username", { required: true, hint: "3–32 letters, numbers, dots, dashes or underscores." })}
          {text("email", "Email", { required: true, type: "email", hint: invited ? "The invite link is sent here." : undefined })}
          {text("phone", "Phone", { type: "tel", placeholder: "+91 98765 43210" })}
          {text("dateOfBirth", "Date of birth", { type: "date", max: adultCutoff(), hint: "Optional. They must be at least 18." })}
        </div>
      </Section>

      <Section title="Role" description="Decides what they can open and which dealers they see.">
        <div>
          <Segmented
            name="role"
            legend="Role"
            value={v.role}
            options={ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
            onChange={(role) => set({ role })}
          />
          {radioError("role")}
        </div>
        {v.role === "STAFF" && (
          <div>
            <Segmented
              name="staffLevel"
              legend="Staff level"
              value={v.staffLevel}
              options={STAFF_LEVELS.map((l) => ({ value: l, label: STAFF_LEVEL_LABELS[l] }))}
              onChange={(staffLevel) => set({ staffLevel })}
            />
            {level === "NSM" && <p className="mt-1.5 text-xs text-slate-500">The NSM sees every dealer and has no region. There can be only one.</p>}
            {radioError("staffLevel")}
          </div>
        )}
        {underAdmin && (
          <FieldRow
            id="reportsToId"
            label="Reports to (admin)"
            required
            error={errors.reportsToId}
            hint={context.admins.length ? undefined : "There's no admin who isn't deactivated."}
          >
            <select
              {...fieldProps("reportsToId", errors.reportsToId)}
              value={adminId}
              onChange={(e) => set({ reportsToId: e.target.value })}
              className={input}
            >
              <option value="">Choose…</option>
              {context.admins.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </FieldRow>
        )}
      </Section>

      {(picksRegion || level === "SM") && (
        <Section
          title="Territory"
          description={
            level === "RSM"
              ? "An RSM covers every state in their region and reports to the NSM."
              : level === "ASM"
                ? "An ASM reports to their region's RSM and covers some of the region's states."
                : "An SM reports to an ASM and covers cities in that ASM's states."
          }
        >
          {picksRegion && (
            <FieldRow
              id="region"
              label="Region"
              required
              error={errors.region}
              hint={level === "RSM" && regionInfo ? `Covers ${regionInfo.states.join(", ") || "no states yet"}.` : undefined}
            >
              <select
                {...fieldProps("region", errors.region)}
                value={v.region}
                onChange={(e) => set({ region: e.target.value as SalesRegion | "" })}
                className={input}
              >
                <option value="">Choose…</option>
                {SALES_REGIONS.map((r) => {
                  const holder = context.regions[r].rsm;
                  const taken = level === "RSM" && holder && holder.id !== v.id;
                  return (
                    <option key={r} value={r} disabled={!!taken}>
                      {REGION_LABELS[r]}
                      {taken ? ` · RSM: ${holder.name}` : ""}
                    </option>
                  );
                })}
              </select>
            </FieldRow>
          )}

          {picksRegion && v.region && (
            <div>
              <p className={label}>Reports to</p>
              {reportsTo.ok ? (
                <p className="text-sm text-slate-700">{reportsTo.text}</p>
              ) : (
                <InlineMessage tone="warning">{reportsTo.text}</InlineMessage>
              )}
            </div>
          )}

          {level === "SM" && (
            <FieldRow
              id="reportsToId"
              label="Reports to (ASM)"
              required
              error={errors.reportsToId}
              hint={
                asm?.region
                  ? `Region: ${REGION_LABELS[asm.region]}.`
                  : context.asms.length
                    ? undefined
                    : "There are no ASMs yet. Add one first: every SM reports to an ASM."
              }
            >
              <select
                {...fieldProps("reportsToId", errors.reportsToId)}
                value={asm?.id ?? ""}
                onChange={(e) => set({ reportsToId: e.target.value })}
                className={input}
              >
                <option value="">Choose…</option>
                {SALES_REGIONS.map((r) => {
                  const group = context.asms.filter((a) => a.region === r);
                  return (
                    group.length > 0 && (
                      <optgroup key={r} label={REGION_LABELS[r]}>
                        {group.map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </optgroup>
                    )
                  );
                })}
              </select>
            </FieldRow>
          )}

          {noStates}

          {level === "ASM" && allowedStates.length > 0 && (
            <CheckboxGrid
              id="territoryStates"
              legend="States"
              required
              columns="sm:grid-cols-3"
              error={errors.territoryStates}
              value={territoryStates}
              options={allowedStates.map((s) => ({ value: s, label: s }))}
              onChange={(next) => set({ territoryStates: next })}
            />
          )}

          {level === "SM" && allowedStates.length > 0 && (
            <fieldset>
              <legend className={label}>
                Cities
                <span className="ml-0.5 text-slate-400" aria-hidden>*</span>
              </legend>
              <div className="space-y-4">
                {allowedStates.map((s, i) => (
                  <CheckboxGrid
                    key={s}
                    id={i === 0 ? "territoryCities" : `territoryCities-${i}`}
                    legend={s}
                    columns="grid-cols-2 sm:grid-cols-3"
                    value={territoryCities}
                    options={(CITIES_BY_STATE.get(s) ?? []).map((c) => ({ value: cityKey(s, c), label: c }))}
                    onChange={(next) => set({ territoryCities: next })}
                  />
                ))}
              </div>
              {errors.territoryCities && (
                <div className="mt-1.5">
                  <InlineMessage tone="danger" size="xs">{errors.territoryCities}</InlineMessage>
                </div>
              )}
            </fieldset>
          )}
        </Section>
      )}

      <Section title="Other details" description="Optional. Shown and filterable in the staff list.">
        <div className="grid gap-5 sm:grid-cols-2">
          {text("city", "City")}
          {text("state", "State")}
          <FieldRow id="gender" label="Gender" error={errors.gender}>
            <select
              {...fieldProps("gender", errors.gender)}
              value={v.gender}
              onChange={(e) => set({ gender: e.target.value as Gender | "" })}
              className={input}
            >
              <option value="">Not set</option>
              {GENDERS.map((g) => (
                <option key={g.value} value={g.value}>{g.label}</option>
              ))}
            </select>
          </FieldRow>
        </div>
      </Section>

      <div className="sticky bottom-0 z-10 mt-10 -mx-4 border-t border-slate-200 bg-white px-4 py-3 sm:-mx-6 sm:px-6">
        {result?.error && (
          <div className="mb-3">
            <InlineMessage tone="danger">{result.error}</InlineMessage>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Link href="/staff" className={buttonClass("secondary")}>Cancel</Link>
          <Button type="submit" variant="primary" pending={pending} icon={<Save {...iconProps} />}>
            {!v.id ? "Add and send invite" : invited ? "Save and resend invite" : "Save changes"}
          </Button>
        </div>
      </div>
    </form>
  );
}
