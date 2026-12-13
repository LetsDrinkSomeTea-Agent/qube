'use client';

import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  FREQUENCY_LABELS,
  WEEKDAYS,
  scheduleFromDraft,
  type Frequency,
  type ScheduleDraft,
} from '@/lib/automation';

const FREQUENCIES = Object.keys(FREQUENCY_LABELS) as Frequency[];
const SELECT_CLASS = 'w-full data-[size=default]:h-10';

interface ScheduleFieldsProps {
  value: ScheduleDraft;
  error?: string;
  disabled?: boolean;
  onChange: (value: ScheduleDraft) => void;
}

/** Frequenz-Auswahl des Backup-Zeitplans und die Felder, die die gewählte Frequenz braucht. */
export function ScheduleFields({ value, error, disabled, onChange }: ScheduleFieldsProps) {
  const needsTime = value.frequency === 'daily' || value.frequency === 'weekly';

  const changeFrequency = (frequency: Frequency) => {
    // Wer zu „Custom“ wechselt, startet mit dem Cron der bisherigen Wahl statt mit einem leeren Feld.
    const cron =
      frequency === 'custom' && !value.cron ? (scheduleFromDraft(value) ?? '') : value.cron;
    onChange({ ...value, frequency, cron });
  };

  return (
    <div className="flex flex-col gap-4">
      <Field>
        <FieldLabel htmlFor="backup-frequency">Frequency</FieldLabel>
        <Select value={value.frequency} onValueChange={changeFrequency} disabled={disabled}>
          <SelectTrigger id="backup-frequency" className={SELECT_CLASS}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FREQUENCIES.map((frequency) => (
              <SelectItem key={frequency} value={frequency}>
                {FREQUENCY_LABELS[frequency]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {needsTime && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {value.frequency === 'weekly' && (
            <Field>
              <FieldLabel htmlFor="backup-weekday">Day</FieldLabel>
              <Select
                value={String(value.weekday)}
                onValueChange={(weekday) => onChange({ ...value, weekday: Number(weekday) })}
                disabled={disabled}
              >
                <SelectTrigger id="backup-weekday" className={SELECT_CLASS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WEEKDAYS.map((day) => (
                    <SelectItem key={day.value} value={String(day.value)}>
                      {day.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor="backup-time">Time</FieldLabel>
            <Input
              id="backup-time"
              type="time"
              className="h-10"
              value={value.time}
              disabled={disabled}
              aria-invalid={Boolean(error)}
              onChange={(event) => onChange({ ...value, time: event.target.value })}
            />
            <FieldDescription>Server time.</FieldDescription>
            {error && <FieldError>{error}</FieldError>}
          </Field>
        </div>
      )}

      {value.frequency === 'custom' && (
        <Field data-invalid={Boolean(error)}>
          <FieldLabel htmlFor="backup-cron">Cron expression</FieldLabel>
          <Input
            id="backup-cron"
            className="h-10 font-mono"
            value={value.cron}
            placeholder="0 4 * * *"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            disabled={disabled}
            aria-invalid={Boolean(error)}
            onChange={(event) => onChange({ ...value, cron: event.target.value })}
          />
          <FieldDescription>
            Five fields: minute hour day-of-month month day-of-week, in server time. For example “30
            3 * * 1-5” runs on weekdays at 03:30.
          </FieldDescription>
          {error && <FieldError>{error}</FieldError>}
        </Field>
      )}
    </div>
  );
}
