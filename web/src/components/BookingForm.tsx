import type { FormEvent } from 'react';

export interface BookingFormValues {
  parentName: string;
  parentEmail: string;
  childName: string;
}

export type FieldErrors = Partial<Record<keyof BookingFormValues, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateForm(v: BookingFormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!v.parentName.trim()) errors.parentName = 'Please enter your name.';
  if (!v.parentEmail.trim()) errors.parentEmail = 'Please enter your email so we can send the class link.';
  else if (!EMAIL.test(v.parentEmail.trim())) errors.parentEmail = 'That email address doesn’t look right.';
  if (!v.childName.trim()) errors.childName = "Please enter your child's name.";
  return errors;
}

interface Props {
  values: BookingFormValues;
  errors: FieldErrors;
  onChange: (values: BookingFormValues) => void;
  onSubmit: () => void;
  submitting: boolean;
  /** Full label of the selected slot, or null if none selected yet. */
  selectedLabel: string | null;
}

const FIELDS: Array<{ name: keyof BookingFormValues; label: string; type: string; autoComplete: string; placeholder: string }> = [
  { name: 'parentName', label: 'Your name', type: 'text', autoComplete: 'name', placeholder: 'e.g. Priya Patel' },
  { name: 'parentEmail', label: 'Email', type: 'email', autoComplete: 'email', placeholder: 'you@example.com' },
  { name: 'childName', label: "Child's first name", type: 'text', autoComplete: 'off', placeholder: 'e.g. Aarav' },
];

export function BookingForm({ values, errors, onChange, onSubmit, submitting, selectedLabel }: Props) {
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <form className="booking-form" onSubmit={handleSubmit} noValidate aria-busy={submitting}>
      <div className="form-fields">
        {FIELDS.map((f) => {
          const error = errors[f.name];
          const errorId = `${f.name}-error`;
          return (
            <div key={f.name} className={`field${error ? ' has-error' : ''}`}>
              <label htmlFor={f.name}>{f.label}</label>
              <input
                id={f.name}
                name={f.name}
                type={f.type}
                autoComplete={f.autoComplete}
                placeholder={f.placeholder}
                value={values[f.name]}
                maxLength={f.name === 'parentEmail' ? 254 : 100}
                aria-invalid={!!error}
                aria-describedby={error ? errorId : undefined}
                onChange={(e) => onChange({ ...values, [f.name]: e.target.value })}
              />
              {error && (
                <p id={errorId} className="field__error">
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="booking-summary" aria-live="polite">
        {selectedLabel ? (
          <>
            <span className="booking-summary__label">Your class</span>
            <strong>{selectedLabel}</strong>
          </>
        ) : (
          <span className="muted">Pick a time above to continue.</span>
        )}
      </div>

      <button type="submit" className="btn btn--primary btn--block" disabled={!selectedLabel || submitting}>
        {submitting ? (
          <>
            <span className="spinner spinner--inline" aria-hidden="true" /> Booking your class…
          </>
        ) : (
          'Book free trial class'
        )}
      </button>
    </form>
  );
}
