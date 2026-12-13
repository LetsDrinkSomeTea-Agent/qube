'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { resetAutomation, updateAutomation } from '@/lib/api';
import {
  MAX_BACKUPS_KEPT,
  MAX_IDLE_MINUTES,
  MIN_BACKUPS_KEPT,
  MIN_IDLE_MINUTES,
  describeAutoStop,
  describeBackup,
  settingsFromValues,
  valuesFromSettings,
  type AutomationFormErrors,
  type AutomationFormValues,
  type AutomationInfo,
} from '@/lib/automation';
import { IconDeviceFloppy, IconRestore } from '@tabler/icons-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ScheduleFields } from './schedule-fields';

interface AutomationFormProps {
  containerId: string;
  /** Stand beim Laden der Seite (GET /container/:id/automation). */
  initial: AutomationInfo;
  /** Ohne Datenordner gibt es nichts zu sichern; dann entfällt der Backup-Teil. */
  hasData: boolean;
}

const NOT_SUPPORTED = 'Not available for this game: it has no player list.';

export function AutomationForm({ containerId, initial, hasData }: AutomationFormProps) {
  const [info, setInfo] = useState(initial);
  const [values, setValues] = useState<AutomationFormValues>(() =>
    valuesFromSettings(initial.settings)
  );
  const [errors, setErrors] = useState<AutomationFormErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [pending, setPending] = useState<'save' | 'reset' | null>(null);

  const change = (patch: Partial<AutomationFormValues>, field?: keyof AutomationFormErrors) => {
    setValues((previous) => ({ ...previous, ...patch }));
    if (field) setErrors((previous) => ({ ...previous, [field]: undefined }));
  };

  const adopt = (next: AutomationInfo) => {
    setInfo(next);
    setValues(valuesFromSettings(next.settings));
    setErrors({});
  };

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setApiError(null);
    const result = settingsFromValues(values, info);
    if (result.errors) return setErrors(result.errors);

    setPending('save');
    const { data, error } = await updateAutomation(containerId, result.settings);
    setPending(null);
    if (error || !data) return setApiError(error ?? 'Unknown error');
    adopt(data);
    toast.success('Automation saved');
  }

  async function onReset() {
    setApiError(null);
    setPending('reset');
    const { data, error } = await resetAutomation(containerId);
    setPending(null);
    if (error || !data) return setApiError(error ?? 'Unknown error');
    adopt(data);
    toast.success('Automation reset to defaults');
  }

  const busy = pending !== null;
  const autoStopDisabled = !info.autoStopSupported || busy;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Automation</CardTitle>
        <CardDescription>
          Scheduled backups and stopping an idle server. Applies immediately, no restart.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
          {info.isDefault && (
            <div className="flex flex-col gap-1 rounded-md bg-muted p-3 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">Using the defaults</p>
              {hasData && <p>Backups: {describeBackup(info.defaults.backup)}</p>}
              <p>Auto-stop: {describeAutoStop(info.defaults.autoStop)}</p>
            </div>
          )}
          {apiError && (
            <div role="alert" className="bg-destructive/15 text-destructive p-4 rounded-md text-sm">
              {apiError}
            </div>
          )}

          {hasData && (
            <FieldSet>
              <FieldLegend>Backups</FieldLegend>
              <ScheduleFields
                value={values.schedule}
                error={errors.schedule}
                disabled={busy}
                onChange={(schedule) => change({ schedule }, 'schedule')}
              />
              <Field data-invalid={Boolean(errors.keep)}>
                <FieldLabel htmlFor="backup-keep">Keep</FieldLabel>
                <Input
                  id="backup-keep"
                  type="number"
                  inputMode="numeric"
                  className="h-10"
                  min={MIN_BACKUPS_KEPT}
                  max={MAX_BACKUPS_KEPT}
                  value={values.keep}
                  disabled={busy}
                  aria-invalid={Boolean(errors.keep)}
                  onChange={(event) => change({ keep: event.target.value }, 'keep')}
                />
                <FieldDescription>
                  Newest backups kept, manual ones included ({MIN_BACKUPS_KEPT}–{MAX_BACKUPS_KEPT}).
                </FieldDescription>
                {errors.keep && <FieldError>{errors.keep}</FieldError>}
              </Field>
            </FieldSet>
          )}

          <FieldSet>
            <FieldLegend>Auto-stop</FieldLegend>
            <Field orientation="horizontal" className="min-h-10">
              <FieldContent>
                <FieldLabel htmlFor="auto-stop">Stop when nobody is online</FieldLabel>
                <FieldDescription>
                  {info.autoStopSupported
                    ? 'Stops the server after it has had no players for a while.'
                    : NOT_SUPPORTED}
                </FieldDescription>
              </FieldContent>
              <Switch
                id="auto-stop"
                checked={info.autoStopSupported && values.autoStopOn}
                disabled={autoStopDisabled}
                onCheckedChange={(autoStopOn) => change({ autoStopOn })}
              />
            </Field>
            {info.autoStopSupported && values.autoStopOn && (
              <Field data-invalid={Boolean(errors.idleMinutes)}>
                <FieldLabel htmlFor="idle-minutes">Minutes without players</FieldLabel>
                <Input
                  id="idle-minutes"
                  type="number"
                  inputMode="numeric"
                  className="h-10"
                  min={MIN_IDLE_MINUTES}
                  max={MAX_IDLE_MINUTES}
                  value={values.idleMinutes}
                  disabled={busy}
                  aria-invalid={Boolean(errors.idleMinutes)}
                  onChange={(event) => change({ idleMinutes: event.target.value }, 'idleMinutes')}
                />
                <FieldDescription>
                  {MIN_IDLE_MINUTES}–{MAX_IDLE_MINUTES} minutes.
                </FieldDescription>
                {errors.idleMinutes && <FieldError>{errors.idleMinutes}</FieldError>}
              </Field>
            )}
          </FieldSet>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" size="lg" className="sm:flex-1" disabled={busy}>
              {pending === 'save' ? <Spinner /> : <IconDeviceFloppy />}
              {pending === 'save' ? 'Saving...' : 'Save automation'}
            </Button>
            {!info.isDefault && (
              <Button type="button" variant="outline" size="lg" disabled={busy} onClick={onReset}>
                {pending === 'reset' ? <Spinner /> : <IconRestore />}
                Reset to defaults
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
