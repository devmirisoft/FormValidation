"use client";

import { useState } from "react";
import { CheckboxGrid } from "@/src/components/ui/CheckboxGrid";
import { Toast } from "@/src/components/ui/Toast";

import { INTEGRITY_TESTS, INTEGRITY_TEST_LABELS, STUDIES, STUDY_LABELS } from "../../options";
import { TextArea, type SectionProps } from "./fields";

/**
 * Section 2. Integrity sub-options only exist while integrity study is ticked. "All studies" also picks the
 * diffusion flow test, with a heads-up, unless an integrity test is already chosen.
 */
export function StudiesSelection({ value, onChange, errors }: SectionProps<"studies">) {
  const integrity = value.selected.includes("INTEGRITY");
  const [notice, setNotice] = useState(0); // the key: each new notice shows again for its full time
  return (
    <>
      <CheckboxGrid
        id="studies-selected"
        allLabel="All studies"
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
        onChange={(selected, viaAll) => {
          if (!selected.includes("INTEGRITY")) {
            setNotice(0);
            return onChange({ selected, integrityTests: [] });
          }
          if (!viaAll) return onChange({ selected });
          if (value.integrityTests.length) return onChange({ selected: [...STUDIES] });
          onChange({ selected: [...STUDIES], integrityTests: ["DIFFUSION_FLOW"] });
          setNotice((n) => n + 1);
        }}
      />
      {notice > 0 && <Toast key={notice} message="Diffusion flow test is selected for the integrity study. You can change it under Integrity study." />}
      <TextArea path="studies.remarks" label="Remarks" fullWidth errors={errors} value={value.remarks} onChange={(remarks) => onChange({ remarks })} rows={4} />
    </>
  );
}
