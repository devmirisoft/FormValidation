"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Save } from "lucide-react";
import { Button, buttonClass } from "@/src/components/ui/Button";
import { CheckboxGrid } from "@/src/components/ui/CheckboxGrid";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { PhoneInput } from "@/src/components/ui/PhoneInput";
import { focusRing, iconProps, input, label, textLink } from "@/src/components/ui/styles";
import type { Gender, MaritalStatus, Qualification, StaffLevel, Warehouse } from "@/src/generated/prisma/enums";
import { ALL_STAFF_LEVELS, ROLE_LABELS, STAFF_LEVEL_LABELS } from "@/src/lib/permissions";
import { CITIES_BY_STATE, REGION_LABELS, SALES_REGIONS, STATE_NAMES, cityKey, stateOfCity, type SalesRegion } from "@/src/lib/territory";
import { Section } from "@/src/modules/customers/components/CustomerForm";
import { Segmented } from "@/src/modules/customers/components/Segmented";
import { saveStaff, type StaffActionResult } from "../actions";
import type { StaffFormContext } from "../queries";
import { adultCutoff } from "../schema";

/** Internal roles only: customer logins are given from the customer's contacts. Admin only when editing one: this form never makes an admin. */
const ROLES = ["ADMIN", "STAFF", "QC_HEAD"] as const;
type Option<T extends string> = { value: T; label: string };
const GENDERS: Option<Gender>[] = [
  { value: "MALE", label: "Male" },
  { value: "FEMALE", label: "Female" },
  { value: "OTHER", label: "Other" },
];
const MARITAL_STATUSES: Option<MaritalStatus>[] = [
  { value: "SINGLE", label: "Single" },
  { value: "MARRIED", label: "Married" },
  { value: "DIVORCED", label: "Divorced" },
  { value: "WIDOWED", label: "Widowed" },
];
const QUALIFICATIONS: Option<Qualification>[] = [
  { value: "TWELFTH_PASS", label: "12th pass" },
  { value: "BACHELORS", label: "Bachelor's" },
  { value: "MASTERS", label: "Master's" },
  { value: "PHD", label: "PhD" },
];
const WAREHOUSES: Option<Warehouse>[] = [
  { value: "AHMEDABAD", label: "Ahmedabad" },
  { value: "AMBALA", label: "Ambala" },
];

export type StaffFormValues = {
  id?: string;
  name: string;
  username: string;
  email: string;
  phone: string;
  alternatePhone: string;
  emergencyPhone1: string;
  emergencyPhone2: string;
  dateOfBirth: string;
  permanentAddress: string;
  localAddress: string;
  nationality: string;
  maritalStatus: MaritalStatus | "";
  qualification: Qualification | "";
  role: (typeof ROLES)[number];
  staffLevel: StaffLevel | "";
  region: SalesRegion | "";
  /** SM only: the ASM they report to, if any. Every other manager is derived on the server. */
  reportsToId: string;
  territoryStates: string[];
  territoryCities: string[];
  warehouse: Warehouse | "";
  linkedRsmIds: string[];
  city: string;
  state: string;
  gender: Gender | "";
};

type TextKey = "name" | "username" | "email" | "dateOfBirth" | "nationality";
type PhoneKey = "phone" | "alternatePhone" | "emergencyPhone1" | "emergencyPhone2";
type SelectKey = "gender" | "maritalStatus" | "qualification" | "warehouse" | "state" | "city";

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
  const [sameAddress, setSameAddress] = useState(!!initial.permanentAddress && initial.localAddress === initial.permanentAddress);
  const [result, setResult] = useState<StaffActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const errors = result?.fieldErrors ?? {};
  const set = (patch: Partial<StaffFormValues>) => setV((prev) => ({ ...prev, ...patch }));

  // Everything below is derived from the current values, so switching role, level or region never leaves stale picks.
  // Admin → (QC Head, NSM → RSM → ASM → SM). The QC Head and NSM pick their admin; sales staff report to the
  // nearest level above that exists (an SM may pick its ASM), and move up the chain automatically when it's filled.
  const level = v.role === "STAFF" ? v.staffLevel : "";
  const underAdmin = v.role === "QC_HEAD" || level === "NSM";
  const adminId = context.admins.some((a) => a.id === v.reportsToId)
    ? v.reportsToId
    : context.admins.length === 1
      ? context.admins[0].id // the only choice
      : "";
  const picksRegion = level === "RSM" || level === "ASM" || level === "SM";
  const regionInfo = picksRegion && v.region ? context.regions[v.region] : null;
  const regionName = v.region ? REGION_LABELS[v.region] : "";
  const asmOptions = level === "SM" ? context.asms.filter((a) => a.region === v.region) : [];
  const asm = asmOptions.find((a) => a.id === v.reportsToId);
  const rsm = regionInfo?.rsm && regionInfo.rsm.id !== v.id && !regionInfo.rsm.deactivated ? regionInfo.rsm : null;
  const nsm = context.nsm && context.nsm.id !== v.id && !context.nsm.deactivated ? context.nsm : null;
  const allowedStates = level === "SM" && asm ? asm.territoryStates : level === "ASM" || level === "SM" ? (regionInfo?.states ?? []) : [];
  const territoryStates = v.territoryStates.filter((s) => allowedStates.includes(s));
  const territoryCities = v.territoryCities.filter((c) => allowedStates.includes(stateOfCity(c) ?? ""));
  const roles = initial.role === "ADMIN" ? ROLES : ROLES.filter((r) => r !== "ADMIN");
  const rsmOptions = SALES_REGIONS.flatMap((r) => {
    const holder = context.regions[r].rsm;
    return holder ? [{ value: holder.id, label: `${holder.name} · ${REGION_LABELS[r]}${holder.deactivated ? " (deactivated)" : ""}` }] : [];
  });
  const linkedRsmIds = v.linkedRsmIds.filter((id) => rsmOptions.some((o) => o.value === id));

  // Same order as resolveTerritory (territory.ts): the nearest manager above that exists.
  const chain: [string, string][] = [
    ...(asm ? [[asm.name, "ASM"] as [string, string]] : []),
    ...(rsm && level !== "RSM" ? [[rsm.name, "RSM"] as [string, string]] : []),
    ...(nsm ? [[nsm.name, "NSM"] as [string, string]] : []),
  ];
  const reportsTo = chain[0] ? `${chain[0][0]} (${chain[0][1]})` : "You, as admin";
  const gap =
    level === "RSM" && !nsm
      ? "There's no NSM yet. They'll move to the NSM automatically once one is added."
      : level === "ASM" && !rsm
        ? `${regionName} has no RSM yet. They'll move to the RSM automatically once one is added.`
        : level === "SM" && !asm
          ? "They'll move to a new ASM in this region automatically if it covers all their states."
          : undefined;

  const submit = () =>
    startTransition(async () => {
      const res = await saveStaff({
        ...v,
        staffLevel: level,
        region: picksRegion ? v.region : "",
        reportsToId: underAdmin ? adminId : (asm?.id ?? ""),
        territoryStates: level === "ASM" ? territoryStates : [],
        territoryCities: level === "SM" ? territoryCities : [],
        warehouse: level === "WAREHOUSE" ? v.warehouse : "",
        linkedRsmIds: level === "WAREHOUSE" ? linkedRsmIds : [],
        localAddress: sameAddress ? v.permanentAddress : v.localAddress,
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
        className={`${input} ${opts.type === "date" ? "tabular-nums" : ""}`}
      />
    </FieldRow>
  );

  const phone = (key: PhoneKey, labelText: string, required = false) => (
    <FieldRow id={key} label={labelText} required={required} hint="10 digits." error={errors[key]}>
      <PhoneInput
        {...fieldProps(key, errors[key], "10 digits.")}
        value={v[key]}
        placeholder="9876543210"
        onChange={(value) => set({ [key]: value } as Partial<StaffFormValues>)}
      />
    </FieldRow>
  );

  const select = (
    key: SelectKey,
    labelText: string,
    options: readonly Option<string>[],
    opts: { required?: boolean; empty?: string; disabled?: boolean; onChange?: (value: string) => void } = {},
  ) => (
    <FieldRow id={key} label={labelText} required={opts.required} error={errors[key]}>
      <select
        {...fieldProps(key, errors[key])}
        value={v[key]}
        disabled={opts.disabled}
        onChange={(e) => (opts.onChange ? opts.onChange(e.target.value) : set({ [key]: e.target.value } as Partial<StaffFormValues>))}
        className={`${input} disabled:cursor-not-allowed disabled:bg-slate-50`}
      >
        <option value="">{opts.empty ?? (opts.required ? "Choose…" : "Not set")}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </FieldRow>
  );

  const textarea = (key: "permanentAddress" | "localAddress", labelText: string, required?: boolean) => (
    <FieldRow id={key} label={labelText} required={required} error={errors[key]}>
      <textarea
        {...fieldProps(key, errors[key])}
        rows={3}
        value={v[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        className={`${input} h-auto py-2`}
      />
    </FieldRow>
  );

  const radioError = (key: "role" | "staffLevel") =>
    errors[key] && (
      <div className="mt-1.5">
        <InlineMessage tone="danger" size="xs">{errors[key]}</InlineMessage>
      </div>
    );

  const noStates = regionInfo && level !== "RSM" && !asm && regionInfo.states.length === 0 && (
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
          {phone("phone", "Mobile number", true)}
          {phone("alternatePhone", "Alternate number")}
          {text("dateOfBirth", "Date of birth", { required: true, type: "date", max: adultCutoff(), hint: "They must be at least 18." })}
          {select("gender", "Gender", GENDERS, { required: true })}
        </div>
      </Section>

      <Section title="Role" description="Decides what they can open and which customers they see.">
        <div>
          <Segmented
            name="role"
            legend="Role"
            value={v.role}
            options={roles.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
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
              options={ALL_STAFF_LEVELS.map((l) => ({ value: l, label: STAFF_LEVEL_LABELS[l] }))}
              onChange={(staffLevel) => set({ staffLevel })}
            />
            {level === "NSM" && <p className="mt-1.5 text-xs text-slate-500">The NSM sees every customer and has no region. There can be only one.</p>}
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

      {picksRegion && (
        <Section
          title="Territory"
          description={
            level === "RSM"
              ? "An RSM covers every state in their region and reports to the NSM."
              : level === "ASM"
                ? "An ASM reports to their region's RSM and covers some of the region's states."
                : "An SM reports to an ASM and covers cities in that ASM's states, or the region's."
          }
        >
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

          {level === "SM" && v.region && (
            <FieldRow
              id="reportsToId"
              label="ASM"
              error={errors.reportsToId}
              hint={asmOptions.length ? undefined : `No ASMs in ${regionName} yet.`}
            >
              <select
                {...fieldProps("reportsToId", errors.reportsToId)}
                value={asm?.id ?? ""}
                onChange={(e) => set({ reportsToId: e.target.value })}
                className={input}
              >
                <option value="">None yet</option>
                {asmOptions.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </FieldRow>
          )}

          {v.region && (
            <div>
              <p className={label}>Reports to</p>
              <p className="text-sm text-slate-700">{reportsTo}</p>
              {gap && <p className="mt-1.5 text-xs text-slate-500">{gap}</p>}
            </div>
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

      {level === "WAREHOUSE" && (
        <Section title="Warehouse" description="Warehouse staff report to no one. They see the customers of the RSMs you link, in any region.">
          {select("warehouse", "Warehouse", WAREHOUSES, { required: true })}
          {rsmOptions.length > 0 ? (
            <CheckboxGrid
              id="linkedRsmIds"
              legend="RSMs"
              columns="sm:grid-cols-2"
              error={errors.linkedRsmIds}
              value={linkedRsmIds}
              options={rsmOptions}
              onChange={(next) => set({ linkedRsmIds: next })}
            />
          ) : (
            <div>
              <p className={label}>RSMs</p>
              <p className="text-sm text-slate-500">No RSMs yet. You can link them later.</p>
            </div>
          )}
        </Section>
      )}

      <Section title="Address" description="Where they live now and their permanent address.">
        {textarea("permanentAddress", "Permanent address", true)}
        <label className="flex items-center gap-2.5 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={sameAddress}
            onChange={(e) => setSameAddress(e.target.checked)}
            className={`h-4 w-4 rounded border-slate-300 accent-brand-600 ${focusRing}`}
          />
          Local address is the same as permanent
        </label>
        {!sameAddress && textarea("localAddress", "Local address")}
      </Section>

      <Section title="Other details" description="Optional. Location is shown and filterable in the staff list.">
        <div className="grid gap-5 sm:grid-cols-2">
          {select("state", "State", STATE_NAMES.map((s) => ({ value: s, label: s })), { onChange: (state) => set({ state, city: "" }) })}
          {select("city", "City", (CITIES_BY_STATE.get(v.state) ?? []).map((c) => ({ value: c, label: c })), {
            disabled: !v.state,
            empty: v.state ? "Not set" : "Choose a state first",
          })}
          {text("nationality", "Nationality")}
          {select("maritalStatus", "Marital status", MARITAL_STATUSES)}
          {select("qualification", "Qualification", QUALIFICATIONS)}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          {phone("emergencyPhone1", "Emergency contact 1")}
          {phone("emergencyPhone2", "Emergency contact 2")}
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
