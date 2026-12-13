'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { createServer, updateContainerOptions } from '@/lib/api';
import {
  buildFields,
  forEditing,
  initialValues,
  isVisible,
  optionsToValues,
  parseServerError,
  requiredMemoryMb,
  requiresEula,
  toOptions,
  validateFields,
  type FieldErrors,
  type FieldValue,
  type FormValues,
  type GameInfo,
} from '@/lib/game-form';
import { cn } from '@/lib/utils';
import { IconCpu } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DeployProgress } from './deploy-progress';
import { MemoryHint } from './memory-hint';
import { OptionField } from './option-field';

const MAX_NAME_LENGTH = 64;
const MAX_SUBDOMAIN_LENGTH = 40;
const EULA_URL = 'https://aka.ms/MinecraftEULA';

/** Ein vorhandener Server, dessen Einstellungen das Formular ändert (statt einen neuen anzulegen). */
export interface EditedServer {
  containerId: string;
  /** Subdomain eines Web-Spiels; sie lässt sich nicht ändern. */
  subdomain: string | null;
  /** Läuft er, startet der Server nach dem Ändern wieder. */
  running: boolean;
  /** Gespeicherte Optionen ohne Geheimnisse (GET /container/:id/options). */
  currentOptions: Record<string, unknown>;
}

interface DeployFormProps {
  game: GameInfo;
  /** Vorschlag für den Servernamen; sonst „My <Spiel> server“. */
  defaultName?: string;
  /** Optionswerte, die die Auswahl überschreiben (z. B. ein gewähltes Modpack). */
  presetOptions?: FormValues;
  /** Für die Event-Verbindung zum Deploy-Fortschritt (ein EventSource bekommt den basePath nicht automatisch). */
  basePath: string;
  /** Verfügbarer Arbeitsspeicher des Hosts (GET /system); null/undefined, wenn unbekannt. */
  availableMemoryMb?: number | null;
  /** Gesetzt: vorhandenen Server ändern; Passwörter bleiben leer und behalten dann ihren Wert. */
  editing?: EditedServer;
}

export function DeployForm({
  game,
  defaultName,
  presetOptions,
  basePath,
  availableMemoryMb,
  editing,
}: DeployFormProps) {
  const fields = useMemo(
    () => (editing ? forEditing(buildFields(game)) : buildFields(game)),
    [game, editing]
  );
  const [name, setName] = useState(defaultName ?? `My ${game.name} server`);
  const [subdomain, setSubdomain] = useState('');
  const [startOnDeploy, setStartOnDeploy] = useState(false);
  const [eula, setEula] = useState(false);
  const [values, setValues] = useState<FormValues>(() =>
    editing ? optionsToValues(fields, editing.currentOptions) : initialValues(fields, presetOptions)
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [generalErrors, setGeneralErrors] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);

  const needsEula = !editing && requiresEula(game.id);

  const clearError = (key: string) =>
    setErrors((previous) => {
      const rest = { ...previous };
      delete rest[key];
      return rest;
    });

  const changeOption = (fieldName: string, value: FieldValue) => {
    setValues((previous) => ({ ...previous, [fieldName]: value }));
    clearError(fieldName);
  };

  // Schlüssel der Basisfelder tragen ein Präfix, damit sie nie mit einer Option kollidieren.
  const baseErrors = (): FieldErrors => ({
    ...(name.trim() === '' ? { _name: 'Required' } : {}),
    ...(needsEula && !eula ? { _eula: 'You must accept the EULA to deploy' } : {}),
  });

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const found = { ...baseErrors(), ...validateFields(fields, values) };
    setErrors(found);
    setGeneralErrors([]);
    if (Object.keys(found).length > 0) return;

    setPending(true);
    const options = toOptions(fields, values);
    const { data, error } = editing
      ? await updateContainerOptions(editing.containerId, { name: name.trim(), options })
      : await createServer({
          game: game.id,
          name: name.trim(),
          subdomain: game.http ? subdomain.trim() || undefined : undefined,
          options,
          startOnDeploy,
        });

    if (error || !data) {
      const parsed = parseServerError(error ?? 'Unknown error', [
        'name',
        'subdomain',
        ...fields.map((field) => field.name),
      ]);
      const { name: nameError, subdomain: subdomainError, ...optionErrors } = parsed.fields;
      setErrors({
        ...optionErrors,
        ...(nameError ? { _name: nameError } : {}),
        ...(subdomainError ? { _subdomain: subdomainError } : {}),
      });
      setGeneralErrors(parsed.general);
      toast.error(editing ? 'Saving the settings failed' : 'Deployment failed');
      setPending(false);
      return;
    }

    setPending(false);
    setJobId(data.jobId);
  }

  if (jobId) {
    return (
      <DeployProgress
        jobId={jobId}
        serverName={name.trim()}
        startOnDeploy={editing ? editing.running : startOnDeploy}
        mode={editing ? 'update' : 'deploy'}
        basePath={basePath}
        onBack={() => setJobId(null)}
      />
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Configuration</CardTitle>
        <CardDescription>
          {editing
            ? `Change the settings of this ${game.name} server. It restarts to apply them.`
            : `Customize your ${game.name} server.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
          {generalErrors.length > 0 && (
            <div role="alert" className="bg-destructive/15 text-destructive p-4 rounded-md text-sm">
              {generalErrors.map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
          )}

          <Field data-invalid={Boolean(errors._name)}>
            <FieldLabel htmlFor="server-name">
              Server name<span aria-hidden="true">*</span>
            </FieldLabel>
            <Input
              id="server-name"
              value={name}
              maxLength={MAX_NAME_LENGTH}
              aria-invalid={Boolean(errors._name)}
              onChange={(event) => {
                setName(event.target.value);
                clearError('_name');
              }}
            />
            {errors._name && <FieldError>{errors._name}</FieldError>}
          </Field>

          {game.http && editing && (
            <Field>
              <FieldLabel htmlFor="server-subdomain">Subdomain</FieldLabel>
              <Input id="server-subdomain" value={editing.subdomain ?? ''} disabled readOnly />
              <FieldDescription>The subdomain cannot be changed.</FieldDescription>
            </Field>
          )}

          {game.http && !editing && (
            <Field data-invalid={Boolean(errors._subdomain)}>
              <FieldLabel htmlFor="server-subdomain">Subdomain</FieldLabel>
              <Input
                id="server-subdomain"
                value={subdomain}
                maxLength={MAX_SUBDOMAIN_LENGTH}
                placeholder="optional"
                autoComplete="off"
                aria-invalid={Boolean(errors._subdomain)}
                onChange={(event) => {
                  setSubdomain(event.target.value);
                  clearError('_subdomain');
                }}
              />
              <FieldDescription>
                {subdomain.trim() ? `${subdomain.trim()}.…` : 'Derived from the server name.'}
              </FieldDescription>
              {errors._subdomain && <FieldError>{errors._subdomain}</FieldError>}
            </Field>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {fields
              .filter((field) => isVisible(field, values))
              .map((field) => (
                <div
                  key={field.name}
                  className={cn(
                    (field.kind === 'switch' || field.kind === 'slider') && 'md:col-span-2'
                  )}
                >
                  <OptionField
                    spec={field}
                    value={values[field.name]}
                    error={errors[field.name]}
                    onChange={(value) => changeOption(field.name, value)}
                  />
                </div>
              ))}
          </div>

          {!editing && (
            <Card>
              <CardContent className="flex flex-col gap-4">
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor="start-on-deploy">Start on deploy</FieldLabel>
                    <FieldDescription>Start the server right after it is created.</FieldDescription>
                  </FieldContent>
                  <Switch
                    id="start-on-deploy"
                    checked={startOnDeploy}
                    onCheckedChange={setStartOnDeploy}
                  />
                </Field>
                {needsEula && (
                  <Field orientation="horizontal" data-invalid={Boolean(errors._eula)}>
                    <Checkbox
                      id="accept-eula"
                      checked={eula}
                      aria-invalid={Boolean(errors._eula)}
                      onCheckedChange={(checked) => {
                        setEula(checked === true);
                        clearError('_eula');
                      }}
                    />
                    <FieldContent>
                      <FieldLabel htmlFor="accept-eula">
                        I accept the Minecraft EULA<span aria-hidden="true">*</span>
                      </FieldLabel>
                      <FieldDescription>
                        <a href={EULA_URL} target="_blank" rel="noopener noreferrer">
                          Minecraft End User License Agreement
                        </a>
                      </FieldDescription>
                      {errors._eula && <FieldError>{errors._eula}</FieldError>}
                    </FieldContent>
                  </Field>
                )}
              </CardContent>
            </Card>
          )}

          <MemoryHint
            requiredMb={requiredMemoryMb(game, fields, values)}
            availableMb={availableMemoryMb}
          />

          <Button type="submit" className="w-full" size="lg" disabled={pending}>
            {pending ? <Spinner /> : <IconCpu className="w-4 h-4 mr-2" />}
            {editing
              ? pending
                ? 'Saving...'
                : 'Save changes'
              : pending
                ? 'Deploying...'
                : 'Deploy server'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
