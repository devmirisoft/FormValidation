"use client";

import { segmentedItem, segmentedTrack, useSlidingThumb } from "@/src/components/ui/SegmentedTabs";

/** Radio group drawn as a segmented control (ui_design.md §5, §13). Native radios, so arrow keys work. */
export function Segmented<T extends string>({
  name,
  legend,
  value,
  options,
  onChange,
}: {
  name: string;
  legend: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const { thumbEl, itemRef, itemClass } = useSlidingThumb(options.findIndex((o) => o.value === value));
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-medium text-slate-700">
        {legend}
        <span className="ml-0.5 text-slate-400" aria-hidden>*</span>
      </legend>
      <div className={segmentedTrack}>
        {thumbEl}
        {options.map((o, i) => (
          <label
            key={o.value}
            ref={itemRef(i)}
            className={`${segmentedItem} has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-600/40 ${itemClass(value === o.value)}`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
