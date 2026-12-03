import { useId } from 'react';
import type { Retailer } from './api';

const retailers: Retailer[] = ['walmart', 'amazon', 'target'];
export function BrandMark({ retailer }: { retailer: Retailer }) {
  if (retailer === 'target')
    return (
      <svg className="brand-mark target-mark" viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="11" fill="none" stroke="currentColor" strokeWidth="4" />
        <circle cx="14" cy="14" r="4" fill="currentColor" />
      </svg>
    );
  if (retailer === 'amazon')
    return (
      <svg className="brand-mark amazon-mark" viewBox="0 0 28 28" aria-hidden="true">
        <text
          x="7"
          y="19"
          fontFamily="Georgia,serif"
          fontWeight="700"
          fontSize="25"
          fill="currentColor"
        >
          a
        </text>
        <path
          d="M5 23q9 5 18-1m-4-1 4 1-1 3"
          stroke="#d97706"
          fill="none"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  return (
    <svg className="brand-mark walmart-mark" viewBox="0 0 28 28" aria-hidden="true">
      <text
        x="2"
        y="21"
        fontFamily="Trebuchet MS,sans-serif"
        fontWeight="700"
        fontSize="23"
        fill="currentColor"
      >
        W
      </text>
    </svg>
  );
}
export function RetailerSwitch({
  value,
  onChange,
}: {
  value: Retailer;
  onChange: (value: Retailer) => void;
}) {
  const groupName = useId();
  return (
    <fieldset
      className="retailer-switch"
      style={{ '--selected': retailers.indexOf(value) } as React.CSSProperties}
      title="Choose a retailer. Unofficial demo; no affiliation."
    >
      <legend className="sr-only">Choose retailer</legend>
      <span className="switch-thumb" aria-hidden="true" />
      {retailers.map((retailer) => (
        <label className="retailer-option" key={retailer}>
          <input
            type="radio"
            name={groupName}
            value={retailer}
            checked={value === retailer}
            onChange={() => onChange(retailer)}
          />
          <span className="retailer-label">
            <BrandMark retailer={retailer} />
            <span className="retailer-name" aria-hidden="true">
              {retailer[0].toUpperCase() + retailer.slice(1)}
            </span>
            <span className="sr-only">{retailer[0].toUpperCase() + retailer.slice(1)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
