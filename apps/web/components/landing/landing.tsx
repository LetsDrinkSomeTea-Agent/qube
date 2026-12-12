import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { IconCpu, IconCube, IconDeviceGamepad, IconServer } from '@tabler/icons-react';

export default function Landing() {
  return (
    <div className="flex flex-col min-h-screen">
      <main className="flex-1">
        <section className="w-full py-12 md:py-24 lg:py-32 xl:py-48 bg-linear-to-b from-background to-muted/50">
          <div className="container mx-auto px-4 md:px-6">
            <div className="flex flex-col items-center space-y-4 text-center">
              <div className="space-y-2">
                <h1 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl lg:text-6xl/none">
                  Qube Game Server Management
                </h1>
                <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl">
                  Deploy and manage game servers as Docker containers from one web interface.
                </p>
              </div>
              <div className="space-x-4">
                <Button asChild size="lg">
                  <Link href="/container">Get started</Link>
                </Button>
                <Button variant="outline" size="lg" asChild>
                  <Link href="https://github.com/zaroc-dev/qube" target="_blank">
                    GitHub
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        <section className="w-full py-12 md:py-24 lg:py-32" id="features">
          <div className="container mx-auto px-4 md:px-6">
            <div className="grid gap-6 lg:grid-cols-3 lg:gap-12">
              <Card>
                <CardHeader>
                  <IconCube className="h-10 w-10 mb-2 text-primary" />
                  <CardTitle>Container Native</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription>
                    Every server runs isolated in its own Docker container, with its own data volume
                    and memory limit where the game defines one.
                  </CardDescription>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <IconCpu className="h-10 w-10 mb-2 text-primary" />
                  <CardTitle>Simple management</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription>
                    Create, start, stop and delete servers, read their logs and download a backup of
                    the server data.
                  </CardDescription>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <IconServer className="h-10 w-10 mb-2 text-primary" />
                  <CardTitle>Many games, one form</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription>
                    Games are defined in the API. Each one appears here with its own deploy form and
                    shows the address your players connect to.
                  </CardDescription>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        <section className="w-full py-12 md:py-24 lg:py-32 bg-muted/50">
          <div className="container mx-auto px-4 md:px-6">
            <div className="grid gap-10 sm:px-10 md:gap-16 md:grid-cols-2">
              <div className="space-y-4">
                <div className="inline-block rounded-lg bg-foreground text-background px-3 py-1 text-sm">
                  Games
                </div>
                <h2 className="lg:leading-tighter text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl xl:text-[3.4rem] 2xl:text-[3.75rem]">
                  Pick a game, deploy it
                </h2>
                <Button className="w-full sm:w-auto" asChild>
                  <Link href="/container">Open dashboard</Link>
                </Button>
              </div>
              <div className="flex flex-col items-start space-y-4">
                <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl">
                  Choose a game, adjust its options and deploy. Minecraft modpacks from CurseForge
                  can be installed with a few clicks.
                </p>
                <div className="grid gap-4 min-[400px]:grid-cols-2">
                  <div className="flex items-center gap-2">
                    <IconDeviceGamepad className="h-5 w-5" />
                    <span>Minecraft Java & Bedrock</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <IconServer className="h-5 w-5" />
                    <span>CurseForge modpack installer</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <footer className="w-full border-t py-6">
        <div className="container mx-auto flex flex-col items-center gap-2 px-4 md:px-6 sm:flex-row">
          <p className="text-xs text-muted-foreground">
            &copy; 2026 Qube Platform. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
