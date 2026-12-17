import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import styles from "../styles/product-popup.module.css";

// Form controls, icons and the click-to-select preview wrapper shared by the
// "Product tagging posts" and "Show posts on product pages" editors.

type T = Record<string, string>;

export const FONT_WEIGHTS = [400, 500, 600, 700] as const;

export const ICON = (d: string, size = 16) => (
  <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className={styles.section}>
      {title && <h3 className={styles.sectionTitle}>{title}</h3>}
      {children}
    </div>
  );
}

export function SliderField({
  label,
  value,
  min,
  max,
  unit = "px",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (n: number) => void;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, Number.isFinite(n) ? Math.round(n) : min));
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <span className={styles.sliderRow}>
        <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(clamp(Number(e.target.value)))} />
        <span className={styles.numberBox}>
          <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(clamp(Number(e.target.value)))} />
          {unit && <span>{unit}</span>}
        </span>
      </span>
    </label>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <span className={styles.colorBox}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        <input
          type="text"
          value={text.toUpperCase()}
          maxLength={7}
          onChange={(e) => {
            const next = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
            setText(next);
            if (/^#[0-9a-f]{6}$/i.test(next)) onChange(next.toLowerCase());
          }}
          onBlur={() => setText(value)}
        />
      </span>
    </label>
  );
}

export function SelectField<V extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V;
  options: [V, string][];
  onChange: (v: V) => void;
}) {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <select
        className={styles.select}
        value={String(value)}
        onChange={(e) => {
          const match = options.find(([v]) => String(v) === e.target.value);
          if (match) onChange(match[0]);
        }}
      >
        {options.map(([v, text]) => (
          <option key={String(v)} value={String(v)}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function WeightField({ label, value, t, onChange }: { label: string; value: number; t: T; onChange: (n: number) => void }) {
  return (
    <SelectField
      label={label}
      value={value}
      options={FONT_WEIGHTS.map((w) => [w, t[`weight${w}`]] as [number, string])}
      onChange={onChange}
    />
  );
}

export function TextField({
  label,
  value,
  placeholder,
  maxLength = 60,
  showCount = false,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  maxLength?: number;
  showCount?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <input className={styles.textInput} type="text" value={value} placeholder={placeholder} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} />
      {showCount && (
        <span className={styles.counter}>
          {value.length}/{maxLength}
        </span>
      )}
    </label>
  );
}

export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: [V, string][]; onChange: (v: V) => void }) {
  return (
    <div className={styles.segmented} role="radiogroup">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? styles.segmentActive : undefined} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, label, onChange }: { checked: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`${styles.switch} ${checked ? styles.switchOn : ""}`} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

/** A label with a switch on the right ("Show caption", "Auto slide"). */
export function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={styles.switchRow}>
      <span className={styles.label}>{label}</span>
      <Switch checked={checked} label={label} onChange={onChange} />
    </div>
  );
}

export function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={styles.checkRow}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

// ---------- Click-to-select preview wrapper ----------

type PickState = {
  selected: string | null;
  selectMode: boolean;
  onSelect: (id: string) => void;
  /** Element id -> label shown on the highlight. */
  labels: Record<string, string>;
};
export const PickContext = createContext<PickState>({ selected: null, selectMode: false, onSelect: () => {}, labels: {} });

// Wraps a previewed element so it can be highlighted and clicked to select.
// Repeated elements pass label={false} on all but the first.
export function Pick({
  id,
  children,
  label = true,
  className = "",
  style,
  as = "div",
}: {
  id: string;
  children: ReactNode;
  label?: boolean;
  className?: string;
  style?: React.CSSProperties;
  as?: "div" | "span";
}) {
  const { selected, selectMode, onSelect, labels } = useContext(PickContext);
  const Tag = as;
  const active = selected === id;
  return (
    <Tag
      className={`${styles.pick} ${selectMode ? styles.pickable : ""} ${active ? styles.picked : ""} ${className}`}
      style={style}
      onClick={
        selectMode
          ? (event: React.MouseEvent) => {
              event.stopPropagation();
              onSelect(id);
            }
          : undefined
      }
    >
      {active && label && <span className={styles.pickLabel}>{labels[id]}</span>}
      {children}
    </Tag>
  );
}
