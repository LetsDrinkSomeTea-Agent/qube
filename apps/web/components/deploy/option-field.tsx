'use client';

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import type { FieldSpec, FieldValue } from '@/lib/game-form';

interface OptionFieldProps {
  spec: FieldSpec;
  value: FieldValue;
  error?: string;
  onChange: (value: FieldValue) => void;
}

/** Ein Eingabefeld für eine Spiel-Option; welches Element, bestimmt spec.kind. */
export function OptionField({ spec, value, error, onChange }: OptionFieldProps) {
  const id = `option-${spec.name}`;
  const text = typeof value === 'string' ? value : '';
  const label = (
    <FieldLabel htmlFor={id}>
      {spec.label}
      {spec.required && <span aria-hidden="true">*</span>}
    </FieldLabel>
  );
  const help = spec.description && <FieldDescription>{spec.description}</FieldDescription>;
  const problem = error && <FieldError>{error}</FieldError>;

  if (spec.kind === 'switch') {
    return (
      <Field orientation="horizontal" data-invalid={Boolean(error)}>
        <FieldContent>
          {label}
          {help}
          {problem}
        </FieldContent>
        <Switch id={id} checked={value === true} onCheckedChange={onChange} />
      </Field>
    );
  }

  return (
    <Field data-invalid={Boolean(error)}>
      {spec.kind === 'slider' ? (
        <div className="flex justify-between">
          {label}
          <span className="text-sm text-muted-foreground">{text}</span>
        </div>
      ) : (
        label
      )}
      {spec.kind === 'select' && (
        <Select value={text} onValueChange={onChange}>
          <SelectTrigger id={id} className="w-full" aria-invalid={Boolean(error)}>
            <SelectValue placeholder="Select..." />
          </SelectTrigger>
          <SelectContent>
            {spec.choices?.map((choice) => (
              <SelectItem key={choice.value} value={String(choice.value)}>
                {choice.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {spec.kind === 'slider' && (
        <Slider
          id={id}
          min={spec.minimum}
          max={spec.maximum}
          step={spec.step}
          value={[Number(text) || spec.minimum || 0]}
          onValueChange={([next]) => onChange(String(next))}
        />
      )}
      {(spec.kind === 'text' || spec.kind === 'password' || spec.kind === 'number') && (
        <Input
          id={id}
          type={spec.kind === 'password' ? 'password' : spec.kind === 'number' ? 'number' : 'text'}
          value={text}
          min={spec.minimum}
          max={spec.maximum}
          maxLength={spec.maxLength}
          autoComplete={spec.kind === 'password' ? 'new-password' : 'off'}
          aria-invalid={Boolean(error)}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {help}
      {problem}
    </Field>
  );
}
