import { IconCube, IconLogout } from '@tabler/icons-react';
import { ModeToggle } from '../core/theme-toggle';
import Link from 'next/link';
import { logout } from '@/app/login/actions';
import { getSession } from '@/lib/auth';
import { Button } from '../ui/button';
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from '../ui/navigation-menu';
import { BottomNav } from './bottom-nav';
import { NAV_LINKS } from './nav-links';

export default async function Navbar() {
  const session = await getSession();

  return (
    <>
      <nav className="z-40 w-full border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60 max-md:sticky max-md:top-0">
        <div className="container mx-auto flex h-14 items-center relative px-4">
          <div className="flex items-center">
            <Link href="/" className="mr-6 flex items-center space-x-2">
              <IconCube className="h-6 w-6" />
              <span className="font-bold">Qube</span>
            </Link>
          </div>

          {session && (
            <div className="hidden md:flex absolute left-1/2 -translate-x-1/2">
              <NavigationMenu>
                <NavigationMenuList>
                  {NAV_LINKS.map(({ href, label }) => (
                    <NavigationMenuItem key={href}>
                      <NavigationMenuLink asChild>
                        <Link href={href}>{label}</Link>
                      </NavigationMenuLink>
                    </NavigationMenuItem>
                  ))}
                </NavigationMenuList>
              </NavigationMenu>
            </div>
          )}

          <div className="flex flex-1 items-center justify-end space-x-2">
            <div className="flex items-center gap-2">
              {session && (
                <form action={logout}>
                  <Button
                    variant="ghost"
                    size="sm"
                    type="submit"
                    aria-label="Logout"
                    className="max-md:size-10"
                  >
                    <IconLogout className="md:hidden" />
                    <span className="max-md:hidden">Logout</span>
                  </Button>
                </form>
              )}
              <ModeToggle />
            </div>
          </div>
        </div>
      </nav>
      {session && <BottomNav />}
    </>
  );
}
