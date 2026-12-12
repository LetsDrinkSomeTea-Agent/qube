import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth/login-form';
import Navbar from '@/components/navigation/navbar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getSession } from '@/lib/auth';
import { readAuthConfig } from '@/lib/credentials';
import { sanitizeNextPath } from '@/lib/next-path';

interface PageProps {
  searchParams: Promise<{ next?: string | string[] }>;
}

export default async function Page({ searchParams }: PageProps) {
  const { next: rawNext } = await searchParams;
  const next = sanitizeNextPath(Array.isArray(rawNext) ? rawNext[0] : rawNext);

  if (await getSession()) redirect(next);

  const auth = readAuthConfig();

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar showBrowse={false} />
      <main className="container mx-auto flex flex-1 items-center justify-center px-4 py-8">
        <Card className="w-full max-w-sm">
          <CardHeader>
            <CardTitle>Anmelden</CardTitle>
            <CardDescription>Melde dich an, um Server zu verwalten.</CardDescription>
          </CardHeader>
          <CardContent>
            {auth.ok ? (
              <LoginForm next={next} />
            ) : (
              <div
                role="alert"
                className="rounded-md bg-destructive/15 p-4 text-sm text-destructive"
              >
                <p className="font-medium">Login nicht konfiguriert. Auf dem Server fehlt:</p>
                <ul className="mt-2 list-inside list-disc font-mono text-xs">
                  {auth.problems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
