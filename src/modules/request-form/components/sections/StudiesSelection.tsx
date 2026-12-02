"use client";

import { CheckboxGrid } from "@/src/components/ui/CheckboxGrid";

import { INTEGRITY_TESTS, INTEGRITY_TEST_LABELS, STUDIES, STUDY_LABELS } from "../../options";
import { TextArea, type SectionProps } from "./fields";

/** Section 2. Integrity sub-options only exist while integrity study is ticked. */
export function StudiesSelection({ value, onChange, errors }: SectionProps<"studies">) {
  const integrity = value.selected.includes("INTEGRITY");
  return (
    <>
      <CheckboxGrid
        id="studies-selected"
        legend="Studies"
        required
        hint="Select at least one."
        columns="grid-cols-2"
        error={errors["studies.selected"]}
        value={value.selected}
        options={[0, 3, 1, 4, 2, 5].map((i) => {
          const study = STUDIES[i];
          return {
            value: study,
            label: STUDY_LABELS[study],
            below: study === "INTEGRITY" && integrity ? (
              <div className="ml-3 border-l border-slate-200 pl-3 sm:ml-6">
                <CheckboxGrid
                  id="studies-integrityTests"
                  legend="Integrity study tests"
                  required
                  columns="grid-cols-1"
                  error={errors["studies.integrityTests"]}
                  value={value.integrityTests}
                  options={INTEGRITY_TESTS.map((t) => ({ value: t, label: INTEGRITY_TEST_LABELS[t] }))}
                  onChange={(integrityTests) => onChange({ integrityTests })}
                />
              </div>
            ) : undefined,
          };
        })}
        onChange={(selected) =>
          onChange({ selected, ...(selected.includes("INTEGRITY") ? {} : { integrityTests: [] }) })
        }
      />
      <TextArea path="studies.remarks" label="Remarks" fullWidth errors={errors} value={value.remarks} onChange={(remarks) => onChange({ remarks })} rows={4} />
    </>
  );
}
