import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ChevronDown,
  Compass,
  Globe2,
  LogOut,
  Map,
  Menu,
  MessageCircle,
  Moon,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  UserCircle2,
  Waypoints,
} from "lucide-react";
import {
  activeDestination,
  mobileLinks,
  travellerLinks,
} from "@/lib/travellerNavigation";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import TravellerCommandMenu from "@/components/traveller/TravellerCommandMenu";
import { SkipLink } from "@/components/a11y/SkipLink";
import { useFellowshipConfig } from "@/hooks/useFellowshipConfig";
import { useAuth } from "@/context/UserContext";
import { useTheme } from "@/context/ThemeContext";
import { avatarSrc, initialsFor } from "@/lib/avatar";
import "./traveller/navigation.css";

const icons: Record<string, typeof Compass> = {
  "/fellowships": Compass,
  "/dashboard": Map,
  "/dashboard?journey=messages": MessageCircle,
  "/fellowships/new": Plus,
  "/profile": UserCircle2,
  "/plan": Waypoints,
};

const startPath = "/fellowships/new";

function AccountMenu({ onSearch }: { onSearch: () => void }) {
  const { user, logout } = useAuth();
  const { isDark, toggleMode } = useTheme();
  const displayName =
    user?.name?.trim() ||
    user?.label ||
    user?.email?.split("@")[0] ||
    "Traveller";
  const ThemeIcon = isDark ? Sun : Moon;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="walk-account"
        aria-label={user ? "Account menu" : "More options"}
      >
        {user ? (
          <>
            <Avatar className="size-9">
              <AvatarImage src={avatarSrc(user.avatarUrl)} alt="" />
              <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">
                {initialsFor(displayName)}
              </AvatarFallback>
            </Avatar>
            <ChevronDown size={16} aria-hidden />
          </>
        ) : (
          <Menu size={22} aria-hidden />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className="walk-menu"
      >
        {user && (
          <>
            <DropdownMenuLabel className="truncate">
              {displayName}
            </DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <Link to="/profile">
                <UserCircle2 />
                My profile
              </Link>
            </DropdownMenuItem>
            {user.handle && (
              <DropdownMenuItem asChild>
                <Link to={"/travelers/" + encodeURIComponent(user.handle)}>
                  <Globe2 />
                  Public travel page
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <Link to="/profile#travel-style">
                <SlidersHorizontal />
                Travel preferences
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/settings">
                <Settings />
                Account settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem asChild>
          <Link to="/plan">
            <Waypoints />
            Plan privately
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onSearch}>
          <Search />
          Jump to a page
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={toggleMode}>
          <ThemeIcon />
          {isDark ? "Light" : "Dark"} mode
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/guidelines">Community guidelines</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/privacy">Privacy</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/terms">Terms</Link>
        </DropdownMenuItem>
        {user && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void logout()}>
              <LogOut />
              Log out
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function Navbar() {
  const { isAuthenticated, user, logout } = useAuth();
  const { isDark, toggleMode } = useTheme();
  const location = useLocation();
  const [commandOpen, setCommandOpen] = useState(false);
  const { data } = useFellowshipConfig();
  const creation = !!data?.enabled;
  const messaging = !!data?.navigation;
  const links = travellerLinks(isAuthenticated, true, creation, messaging);
  const tabs = mobileLinks(isAuthenticated, creation, messaging);
  const current = (path: string): "page" | undefined =>
    activeDestination(path, location) ? "page" : undefined;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <SkipLink />
      <header className="partner-nav fixed inset-x-0 top-0 z-40 border-b border-border/70 bg-background/95 backdrop-blur-xl">
        <div className="container walk-header mx-auto">
          <Link to="/" aria-label="waytowalk home" className="walk-brand">
            <img
              src={
                isDark
                  ? "/brand/waytowalk-logo-reverse.svg"
                  : "/brand/waytowalk-logo-name.svg"
              }
              alt=""
              width="148"
              height="30"
            />
          </Link>
          <nav className="walk-desktop" aria-label="Main">
            {links
              .filter((item) => item.path !== startPath)
              .map(({ path, label }) => (
                <Link key={path} to={path} aria-current={current(path)}>
                  {label}
                </Link>
              ))}
          </nav>
          <div className="walk-controls">
            {creation && (
              <Link
                className="walk-start"
                to={startPath}
                aria-current={current(startPath)}
                aria-label="Start a fellowship"
              >
                <Plus size={18} aria-hidden />
                Start
              </Link>
            )}
            {!isAuthenticated && (
              <Link className="walk-signin" to="/auth">
                Sign in
              </Link>
            )}
            <AccountMenu onSearch={() => setCommandOpen(true)} />
          </div>
        </div>
      </header>
      <nav className="walk-bottom" aria-label="Main">
        {tabs.map(({ path, label }) => {
          const Icon = icons[path];
          return (
            <Link
              key={path}
              to={path}
              aria-current={current(path)}
              aria-label={path === startPath ? "Start a fellowship" : undefined}
            >
              <span className={path === startPath ? "walk-plus" : undefined}>
                <Icon size={21} aria-hidden />
              </span>
              {label}
            </Link>
          );
        })}
      </nav>
      <TravellerCommandMenu
        open={commandOpen}
        onOpenChange={setCommandOpen}
        sections={[
          {
            label: "Go to",
            items: [
              ...links.map(({ label, path }) => ({
                label,
                to: path,
                icon: icons[path],
              })),
              ...(isAuthenticated
                ? [{ label: "Profile", to: "/profile", icon: UserCircle2 }]
                : []),
            ],
          },
        ]}
        isAuthenticated={isAuthenticated}
        isDark={isDark}
        travelHandle={user?.handle}
        onToggleTheme={toggleMode}
        onSignOut={logout}
      />
    </>
  );
}
