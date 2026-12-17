"use client";

/** Radio group drawn as a segmented control (ui_design.md §5). Native radios, so arrow keys work. */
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
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-medium text-slate-700">
        {legend}
        <span className="ml-0.5 text-slate-400" aria-hidden>*</span>
      </legend>
      <div className="inline-flex rounded-lg bg-slate-100 p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150 ease-out has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-600/40 ${
              value === o.value ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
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
