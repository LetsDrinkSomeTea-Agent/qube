import { IconCube } from '@tabler/icons-react';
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

interface NavbarProps {
  showBrowse?: boolean;
}

export default async function Navbar({ showBrowse = true }: NavbarProps) {
  const session = await getSession();

  return (
    <nav className="w-full border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60">
      <div className="container mx-auto flex h-14 items-center relative">
        <div className="flex items-center">
          <Link href="/" className="mr-6 flex items-center space-x-2">
            <IconCube className="h-6 w-6" />
            <span className="hidden font-bold sm:inline-block">Qube</span>
          </Link>
        </div>

        <div className="hidden md:flex absolute left-1/2 -translate-x-1/2">
          <NavigationMenu>
            <NavigationMenuList>
              {showBrowse && (
                <NavigationMenuItem>
                  <NavigationMenuLink asChild>
                    <Link href="/browse">Browse</Link>
                  </NavigationMenuLink>
                </NavigationMenuItem>
              )}
              <NavigationMenuItem>
                <NavigationMenuLink asChild>
                  <Link href="/container">Containers</Link>
                </NavigationMenuLink>
              </NavigationMenuItem>
            </NavigationMenuList>
          </NavigationMenu>
        </div>

        <div className="flex flex-1 items-center justify-end space-x-2">
          <nav className="flex items-center gap-2">
            {session ? (
              <form action={logout}>
                <Button variant="ghost" size="sm" type="submit">
                  Logout
                </Button>
              </form>
            ) : (
              <Button variant="ghost" size="sm" asChild>
                <Link href="/login">Login</Link>
              </Button>
            )}
            <ModeToggle />
          </nav>
        </div>
      </div>
    </nav>
  );
}
