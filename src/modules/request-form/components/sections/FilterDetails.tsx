"use client";

import { useState, useTransition } from "react";
import { Dialog } from "@/src/components/ui/Dialog";
import { Badge } from "@/src/components/ui/Badge";
import { Button } from "@/src/components/ui/Button";
import { CheckboxGrid, RadioGrid } from "@/src/components/ui/CheckboxGrid";
import { FieldRow, fieldProps } from "@/src/components/ui/FieldRow";
import { InlineMessage } from "@/src/components/ui/InlineMessage";
import { Reveal } from "@/src/components/ui/Reveal";
import { input } from "@/src/components/ui/styles";
import {
  CYCLE_LABELS,
  CYCLE_OPTIONS,
  FILTER_SIZES,
  FILTER_TYPES,
  FILTER_TYPE_LABELS,
  GAMMA_DOSES,
  PORE_SIZES,
  STERILIZATION_LABELS,
  STERILIZATION_METHODS,
  isRecommendedPoreSize,
  type Study,
} from "../../options";
import { NumberField, TextField, type SectionProps } from "./fields";

/** Section 3. Sizes follow the filter type; sterilization and "Other" cycles reveal their own fields. */
export function FilterDetails({
  value,
  onChange,
  errors,
  studies,
  membraneOptions,
  addMembrane,
}: SectionProps<"filter"> & {
  /** Selected studies; they decide which pore sizes are recommended. */
  studies: readonly Study[];
  membraneOptions: string[];
  /** Saves a new membrane type for everyone; returns the stored value. */
  addMembrane: (name: string) => Promise<{ ok: true; value: string } | { ok: false; error?: string }>;
}) {
  const sizes = value.filterType ? FILTER_SIZES[value.filterType] : [];
  const gammaDose = value.gammaDoseKGy == null ? null : (String(value.gammaDoseKGy) as `${(typeof GAMMA_DOSES)[number]}`);

  return (
    <>
      <MembraneField
        value={value.membraneType}
        options={membraneOptions}
        error={errors["filter.membraneType"]}
        onChange={(membraneType) => onChange({ membraneType })}
        addMembrane={addMembrane}
      />

      <CheckboxGrid
        id="filter-poreSizes"
        legend="Pore size"
        required
        hint="Select one or more. Recommended sizes depend on the studies you selected."
        columns="grid-cols-1 sm:grid-cols-3"
        error={errors["filter.poreSizes"]}
        value={value.poreSizes}
        options={PORE_SIZES.map((size) => ({
          value: size,
          label: <>{size} {isRecommendedPoreSize(size, studies) && <Badge dot={false}>Recommended</Badge>}</>,
        }))}
        onChange={(poreSizes) => onChange({ poreSizes })}
      />

      <FieldRow id="filter-filterType" label="Type of filter" required error={errors["filter.filterType"]} horizontal>
        <select
          {...fieldProps("filter-filterType", errors["filter.filterType"])}
          className={input}
          value={value.filterType ?? ""}
          onChange={(e) => {
            const filterType = FILTER_TYPES.find((type) => type === e.target.value) ?? null;
            onChange({ filterType, sizes: filterType ? value.sizes.filter((size) => FILTER_SIZES[filterType].includes(size)) : [] });
          }}
        >
          <option value="">Choose a filter type</option>
          {FILTER_TYPES.map((type) => <option key={type} value={type}>{FILTER_TYPE_LABELS[type]}</option>)}
        </select>
      </FieldRow>

      {value.filterType ? (
        <CheckboxGrid
          id="filter-sizes"
          legend="Size of filter"
          required
          hint="Select one or more."
          columns="grid-cols-2 sm:grid-cols-4"
          error={errors["filter.sizes"]}
          value={value.sizes}
          options={sizes.map((s) => ({ value: s, label: s }))}
          onChange={(next) => onChange({ sizes: next })}
        />
      ) : (
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">
            Size of filter<span className="ml-0.5 text-slate-400" aria-hidden>*</span>
          </p>
          <p id="filter-sizes" tabIndex={-1} className="text-sm text-slate-500">Choose the type of filter first.</p>
          {errors["filter.sizes"] && (
            <div className="mt-1.5">
              <InlineMessage tone="danger" size="xs">{errors["filter.sizes"]}</InlineMessage>
            </div>
          )}
        </div>
      )}

      <TextField path="filter.catNo" label="Cat. No." errors={errors} value={value.catNo} onChange={(catNo) => onChange({ catNo })} maxLength={100} />

      <RadioGrid
        id="filter-sterilization"
        name="sterilization"
        legend="Sterilization condition"
        required
        columns="grid-cols-1 sm:grid-cols-3"
        error={errors["filter.sterilization"]}
        value={value.sterilization}
        options={STERILIZATION_METHODS.map((m) => ({ value: m, label: STERILIZATION_LABELS[m] }))}
        onChange={(sterilization) => onChange({ sterilization, autoclaveTempC: null, autoclaveTimeMin: null, gammaDoseKGy: null, cycles: [], otherCycles: null })}
      >
        <Reveal show={value.sterilization === "AUTOCLAVE"} className="mt-4 space-y-3">
          <NumberField path="filter.autoclaveTempC" label="Temperature (°C)" required errors={errors} value={value.autoclaveTempC} onChange={(autoclaveTempC) => onChange({ autoclaveTempC })} min={1} max={200} />
          <NumberField path="filter.autoclaveTimeMin" label="Time (minutes)" required errors={errors} value={value.autoclaveTimeMin} onChange={(autoclaveTimeMin) => onChange({ autoclaveTimeMin })} min={1} step="1" />
        </Reveal>
        <Reveal show={value.sterilization === "GAMMA"} className="mt-4">
          <RadioGrid
            id="filter-gammaDoseKGy"
            name="gammaDose"
            legend="Dose"
            required
            columns="grid-cols-2 sm:grid-cols-4"
            error={errors["filter.gammaDoseKGy"]}
            value={gammaDose}
            options={GAMMA_DOSES.map((d) => ({ value: String(d) as `${typeof d}`, label: `${d} kGy` }))}
            onChange={(d) => onChange({ gammaDoseKGy: Number(d) as (typeof GAMMA_DOSES)[number] })}
          />
        </Reveal>
      </RadioGrid>

      <Reveal show={value.sterilization === "AUTOCLAVE"}>
        <CheckboxGrid
          id="filter-cycles"
          legend="No. of sterilization cycles"
          required
          hint="Select at least one."
          columns="grid-cols-3 sm:grid-cols-5"
          error={errors["filter.cycles"]}
          value={value.cycles}
          options={CYCLE_OPTIONS.map((c) => ({ value: c, label: CYCLE_LABELS[c] }))}
          onChange={(cycles) => onChange({ cycles, otherCycles: cycles.includes("OTHER") ? value.otherCycles : null })}
        >
          <Reveal show={value.cycles.includes("OTHER")} className="mt-4">
            <NumberField path="filter.otherCycles" label="Other number of cycles" required hint="A whole number from 1 to 999." errors={errors} value={value.otherCycles} onChange={(otherCycles) => onChange({ otherCycles })} min={1} max={999} step="1" />
          </Reveal>
        </CheckboxGrid>
      </Reveal>
    </>
  );
}

function MembraneField({
  value,
  options: initialOptions,
  error,
  onChange,
  addMembrane,
}: {
  value: string | null;
  options: string[];
  error?: string;
  onChange: (v: string) => void;
  addMembrane: (name: string) => Promise<{ ok: true; value: string } | { ok: false; error?: string }>;
}) {
  const [options, setOptions] = useState(() => (value && !initialOptions.includes(value) ? [...initialOptions, value] : initialOptions));
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const add = () =>
    start(async () => {
      setAddError(null);
      const res = await addMembrane(name).catch(() => ({ ok: false as const, error: "The membrane type couldn’t be added. Try again." }));
      if (!res.ok) return setAddError(res.error ?? "Couldn't add this type. Try again.");
      setOptions((o) => (o.includes(res.value) ? o : [...o, res.value]));
      onChange(res.value);
      setAdding(false);
      setName("");
    });

  return (
    <div>
      <FieldRow id="filter-membraneType" label="Type of membrane" required error={error} horizontal>
        <select
          {...fieldProps("filter-membraneType", error)}
          value={value ?? ""}
          onChange={(e) => e.target.value === "+ Add" ? setAdding(true) : onChange(e.target.value)}
          className={input}
        >
          <option value="" disabled>Choose a membrane type</option>
          {options.map((option) => <option key={option} value={option}>{option}</option>)}
          <option value="+ Add">+ Add</option>
        </select>
      </FieldRow>
      <Dialog
        title="Add membrane type"
        open={adding}
        onClose={() => { setAdding(false); setName(""); setAddError(null); }}
        actions={<>
          <Button variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
          <Button pending={pending} onClick={add} disabled={name.trim().length < 2}>Add membrane type</Button>
        </>}
      >
        <FieldRow id="new-membrane" label="Membrane name" error={addError ?? undefined} required>
          <input
            {...fieldProps("new-membrane", addError ?? undefined)}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (name.trim().length >= 2 && !pending) add();
            }}
            className={input}
          />
        </FieldRow>
      </Dialog>
    </div>
  );
}
