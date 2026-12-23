import { TravelStyleEditor, StylePreview } from "@/components/TravelStyle";
import { useTravelStyle } from "@/hooks/useTravelStyle";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { toast } from "sonner";
import {
  AtSign,
  Camera,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Settings,
  Trash2,
  XCircle,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { focusFirstInvalidAfterRender } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import Navbar from "@/components/Navbar";
import { useAuth } from "@/context/UserContext";
import { api } from "@/services/api";
import { avatarSrc, initialsFor } from "@/lib/avatar";
import { cn } from "@/lib/utils";
/** Mirrors the server cap (`AVATAR_MAX_MB`, 2 MB default) for instant feedback. */
const AVATAR_MAX_MB = 2;
const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];

function handleAvailabilityMessage(result: {
  available: boolean;
  reason?: "invalid" | "reserved" | "taken";
}): string {
  if (result.available) return "That handle is available.";
  if (result.reason === "taken") return "That handle is already taken.";
  if (result.reason === "reserved")
    return "That word is reserved. Please choose another.";
  return "Use 3–24 lowercase letters, numbers or underscores.";
}
const Profile = () => {
  const { user, loading, updateProfile, uploadAvatar, removeAvatar } =
    useAuth();

  // Photo
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nameFormRef = useRef<HTMLFormElement | null>(null);
  const identityFormRef = useRef<HTMLFormElement | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Name
  const [name, setName] = useState("");
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  // Public traveler identity (Milestone 8 G2)
  const [handle, setHandle] = useState("");
  const [bio, setBio] = useState("");
  const [identityBusy, setIdentityBusy] = useState(false);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [identityField, setIdentityField] = useState<"handle" | "bio" | null>(
    null,
  );
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [availability, setAvailability] = useState<{
    handle: string;
    available: boolean;
    reason?: "invalid" | "reserved" | "taken";
  } | null>(null);

  const location = useLocation();
  const styleActive = location.hash === "#travel-style";
  const style = useTravelStyle(user?._id).data?.style;
  useEffect(() => {
    window.scrollTo(0, 0);
    if (styleActive)
      document.getElementById("travel-style")?.focus({ preventScroll: true });
  }, [location.key, styleActive]);
  // Keep the field in sync with the session (including after a save).
  useEffect(() => {
    setName(user?.name ?? "");
  }, [user?.name]);

  useEffect(() => {
    setHandle(user?.handle ?? "");
    setBio(user?.bio ?? "");
  }, [user?.handle, user?.bio]);

  // Release the local preview object URL when it changes/unmounts.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const normalizedHandle = handle.trim().replace(/^@+/, "").toLowerCase();
  const savedHandle = (user?.handle ?? "").toLowerCase();
  const handleChanged = normalizedHandle !== savedHandle;
  const bioChanged = bio.trim() !== (user?.bio ?? "").trim();
  const identityChanged = handleChanged || bioChanged;

  // The same normalization the server applies; only a changed handle is checked.
  useEffect(() => {
    if (!normalizedHandle || normalizedHandle === savedHandle) {
      setAvailability(null);
      setAvailabilityBusy(false);
      return;
    }
    let cancelled = false;
    setAvailabilityBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = await api.checkHandleAvailability(normalizedHandle);
        if (!cancelled) setAvailability(result);
      } catch {
        if (!cancelled) setAvailability(null);
      } finally {
        if (!cancelled) setAvailabilityBusy(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [normalizedHandle, savedHandle]);

  const availabilityMessage =
    !normalizedHandle || !handleChanged
      ? null
      : availabilityBusy
        ? "Checking availability…"
        : availability
          ? handleAvailabilityMessage(availability)
          : null;
  const handleAvailable =
    !availabilityBusy && Boolean(availability?.available) && handleChanged;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return <Navigate to="/auth" replace />;

  const label =
    user.name?.trim() || user.label || user.email.split("@")[0] || "Traveler";
  const photo = previewUrl ?? avatarSrc(user.avatarUrl);
  const savedName = user.name ?? "";
  const nameChanged = name.trim() !== savedName.trim();
  const handlePickPhoto = () => fileInputRef.current?.click();

  const handlePhotoSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    // Allow re-picking the same file after a failure.
    event.target.value = "";
    if (!file) return;

    if (!AVATAR_TYPES.includes(file.type)) {
      toast.error("Choose a JPEG, PNG or WebP photo.");
      return;
    }
    if (file.size > AVATAR_MAX_MB * 1024 * 1024) {
      toast.error(`Photos must be smaller than ${AVATAR_MAX_MB} MB.`);
      return;
    }

    const localPreview = URL.createObjectURL(file);
    setPreviewUrl(localPreview);
    setPhotoBusy(true);
    try {
      await uploadAvatar(file);
      toast.success("Profile photo updated.");
    } catch (error) {
      toast.error(
        (error instanceof Error && error.message) ||
          "We could not save that photo. Please try again.",
      );
    } finally {
      setPhotoBusy(false);
      // The effect above revokes the object URL; the stored URL (or initials)
      // takes over as soon as the preview is dropped.
      setPreviewUrl(null);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoBusy(true);
    try {
      await removeAvatar();
      setPreviewUrl(null);
      toast.success("Profile photo removed.");
    } catch (error) {
      toast.error(
        (error instanceof Error && error.message) ||
          "We could not remove that photo. Please try again.",
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSaveName = async (event: React.FormEvent) => {
    event.preventDefault();
    setNameError(null);
    if (name.trim().length > 40) {
      setNameError("Names must be 40 characters or fewer.");
      focusFirstInvalidAfterRender(nameFormRef.current);
      return;
    }
    setNameBusy(true);
    try {
      await updateProfile({ name: name.trim() });
      toast.success(
        name.trim()
          ? "Name saved."
          : "Name cleared — your email name is shown again.",
      );
    } catch (error) {
      setNameError(
        (error instanceof Error && error.message) ||
          "We could not save your name. Please try again.",
      );
    } finally {
      setNameBusy(false);
    }
  };

  const handleSaveIdentity = async (event: React.FormEvent) => {
    event.preventDefault();
    setIdentityError(null);
    setIdentityField(null);

    const failIdentity = (field: "handle" | "bio", message: string) => {
      setIdentityField(field);
      setIdentityError(message);
      focusFirstInvalidAfterRender(identityFormRef.current);
    };

    if (normalizedHandle) {
      if (normalizedHandle.length < 3 || normalizedHandle.length > 24) {
        failIdentity("handle", "Handles must be 3–24 characters.");
        return;
      }
      if (!/^[a-z0-9_]+$/.test(normalizedHandle)) {
        failIdentity(
          "handle",
          "Handles can use lowercase letters, numbers and underscores only.",
        );
        return;
      }
      if (
        availability &&
        !availability.available &&
        availability.handle === normalizedHandle
      ) {
        failIdentity("handle", handleAvailabilityMessage(availability));
        return;
      }
    }
    if (bio.trim().length > 280) {
      failIdentity("bio", "Bios must be 280 characters or fewer.");
      return;
    }

    setIdentityBusy(true);
    try {
      await updateProfile({ handle: normalizedHandle, bio: bio.trim() });
      toast.success(
        normalizedHandle
          ? "Traveller profile saved."
          : "Public handle removed.",
      );
    } catch (error) {
      setIdentityError(
        (error instanceof Error && error.message) ||
          "We could not save your traveler profile. Please try again.",
      );
    } finally {
      setIdentityBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main
        id="main-content"
        tabIndex={-1}
        className="container mx-auto max-w-5xl px-4 pt-24 pb-16"
      >
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-4xl">
            My <em>profile</em>
          </h1>
          <Link
            to="/settings"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline"
          >
            <Settings aria-hidden className="size-4" />
            Account settings
          </Link>
        </header>
        <nav aria-label="Profile sections" className="mt-5 flex gap-6 border-b">
          {[
            { path: "/profile", label: "About me", active: !styleActive },
            {
              path: "/profile#travel-style",
              label: "Travel style",
              active: styleActive,
            },
          ].map(({ path, label, active }) => (
            <Link
              key={path}
              aria-current={active ? "page" : undefined}
              to={path}
              className={cn(
                "border-b-2 py-3 text-sm font-semibold",
                active
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-primary",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="min-w-0">
            <div hidden={styleActive} className="space-y-6">
              <section className="rounded-2xl border border-border/70 bg-card p-5 shadow-xs sm:p-7">
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                    Name and photo
                  </h2>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    Help your fellow travellers recognise you.
                  </p>
                </div>

                <div className="mt-6 grid gap-6 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-8">
                  <div className="flex flex-col items-center gap-3">
                    <Avatar className="h-28 w-28 ring-2 ring-primary/15 sm:h-32 sm:w-32">
                      {photo && <AvatarImage src={photo} alt={label} />}
                      <AvatarFallback className="bg-primary/10 text-2xl font-bold text-primary">
                        {initialsFor(label)}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex w-full flex-col items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handlePickPhoto}
                        disabled={photoBusy}
                        className="h-9 w-full gap-1.5 rounded-full px-3 text-xs font-semibold"
                      >
                        {photoBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Camera className="h-3.5 w-3.5" />
                        )}
                        {user.avatarUrl ? "Change photo" : "Add photo"}
                      </Button>
                      {user.avatarUrl && (
                        <button
                          type="button"
                          onClick={handleRemovePhoto}
                          disabled={photoBusy}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          Remove photo
                        </button>
                      )}
                      <p className="text-center text-xs leading-relaxed text-muted-foreground">
                        JPEG, PNG or WebP, up to {AVATAR_MAX_MB} MB. Without
                        one, your initials are shown.
                      </p>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept={AVATAR_TYPES.join(",")}
                      onChange={handlePhotoSelected}
                      className="hidden"
                      aria-label="Upload a profile photo"
                    />
                  </div>

                  <div className="min-w-0 space-y-5">
                    <form
                      ref={nameFormRef}
                      onSubmit={handleSaveName}
                      className="space-y-2"
                    >
                      <Label
                        htmlFor="display-name"
                        className="text-xs font-semibold"
                      >
                        Display name
                      </Label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          id="display-name"
                          name="name"
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          maxLength={40}
                          placeholder={label}
                          autoComplete="name"
                          aria-invalid={nameError ? true : undefined}
                          aria-describedby={
                            nameError
                              ? "display-name-error"
                              : "display-name-help"
                          }
                          className="h-11 rounded-xl"
                        />
                        <Button
                          type="submit"
                          disabled={nameBusy || !nameChanged}
                          className="h-11 w-full shrink-0 rounded-xl px-5 text-sm font-semibold sm:w-auto"
                        >
                          {nameBusy && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          Save
                        </Button>
                      </div>
                      {nameError ? (
                        <p
                          id="display-name-error"
                          className="text-xs font-semibold text-destructive"
                          role="alert"
                        >
                          {nameError}
                        </p>
                      ) : (
                        <p
                          id="display-name-help"
                          className="text-xs leading-relaxed text-muted-foreground"
                        >
                          If you leave this blank, your email username may
                          appear instead.
                        </p>
                      )}
                    </form>
                  </div>
                </div>
              </section>
              <section className="min-w-0 rounded-2xl border border-border/70 bg-card p-5 shadow-xs sm:p-7">
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                    Public introduction
                  </h2>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    Choose a handle and tell travellers what you enjoy doing
                    together.
                  </p>
                </div>

                <form
                  ref={identityFormRef}
                  onSubmit={handleSaveIdentity}
                  className="mt-6 space-y-5"
                >
                  <div className="space-y-2">
                    <Label
                      htmlFor="traveler-handle"
                      className="text-xs font-semibold"
                    >
                      Your handle
                    </Label>
                    <div className="flex items-center overflow-hidden rounded-xl border border-input bg-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 focus-within:ring-offset-background">
                      <span className="grid h-11 w-9 shrink-0 place-items-center text-muted-foreground">
                        <AtSign className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <Input
                        id="traveler-handle"
                        name="handle"
                        value={handle}
                        onChange={(event) => setHandle(event.target.value)}
                        maxLength={25}
                        placeholder="ada_travels"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={
                          handleAvailable === false ||
                          identityField === "handle"
                            ? true
                            : undefined
                        }
                        aria-describedby={
                          identityField === "handle"
                            ? "traveler-handle-help traveler-identity-error"
                            : "traveler-handle-help"
                        }
                        className="h-11 border-0 bg-transparent px-2 focus-visible:ring-0 focus-visible:ring-offset-0"
                      />
                    </div>

                    {availabilityMessage ? (
                      <p
                        id="traveler-handle-help"
                        role="status"
                        aria-live="polite"
                        className={cn(
                          "flex items-start gap-1.5 text-xs font-semibold leading-relaxed",
                          availabilityBusy
                            ? "text-muted-foreground"
                            : handleAvailable
                              ? "text-foreground"
                              : "text-destructive",
                        )}
                      >
                        {availabilityBusy ? (
                          <Loader2
                            className="mt-px h-3 w-3 shrink-0 animate-spin"
                            aria-hidden="true"
                          />
                        ) : handleAvailable ? (
                          <CheckCircle2
                            className="mt-px h-3 w-3 shrink-0 text-accent-ink"
                            aria-hidden="true"
                          />
                        ) : (
                          <XCircle
                            className="mt-px h-3 w-3 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span>{availabilityMessage}</span>
                      </p>
                    ) : (
                      <p
                        id="traveler-handle-help"
                        className="text-xs leading-relaxed text-muted-foreground"
                      >
                        3–24 lowercase letters, numbers or underscores. This
                        becomes the address of your public page.
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label
                      htmlFor="traveler-bio"
                      className="text-xs font-semibold"
                    >
                      Bio
                    </Label>
                    <Textarea
                      id="traveler-bio"
                      name="bio"
                      value={bio}
                      onChange={(event) => setBio(event.target.value)}
                      maxLength={280}
                      rows={4}
                      placeholder="I like early hikes, small groups and long lunches."
                      aria-invalid={identityField === "bio" ? true : undefined}
                      aria-describedby={
                        identityField === "bio"
                          ? "traveler-bio-count traveler-identity-error"
                          : "traveler-bio-count"
                      }
                      className="min-h-[7rem] resize-none rounded-xl"
                    />
                    <p
                      id="traveler-bio-count"
                      className="text-right text-xs tabular-nums text-muted-foreground"
                    >
                      {bio.length}/280
                    </p>
                  </div>

                  {identityError && (
                    <p
                      id="traveler-identity-error"
                      className="text-xs font-semibold text-destructive"
                      role="alert"
                    >
                      {identityError}
                    </p>
                  )}

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Button
                      type="submit"
                      disabled={identityBusy || !identityChanged}
                      className="h-11 w-full rounded-xl px-5 text-sm font-semibold sm:w-auto"
                    >
                      {identityBusy && (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      )}
                      Save introduction
                    </Button>
                  </div>

                  {/* Visibility is chosen per trip when you publish, so the note
                    describes the real rule instead of a profile-wide switch. */}
                  <p className="rounded-xl border border-border/60 bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                    {user.handle
                      ? "Your public page lists only published, upcoming trips. Unpublish them before removing the handle."
                      : "You need a handle before publishing a trip. Leaving it empty removes it."}
                  </p>
                </form>
              </section>
            </div>
            <section
              hidden={!styleActive}
              className="rounded-2xl border bg-card p-5 sm:p-7"
            >
              <TravelStyleEditor key={user._id} userId={user._id} />
            </section>
          </div>
          <aside className="min-w-0 space-y-4 rounded-2xl border bg-card p-6 lg:sticky lg:top-24">
            <p className="partner-kicker">Saved profile</p>
            <div className="flex items-center gap-3">
              <Avatar className="size-14 shrink-0">
                <AvatarImage src={avatarSrc(user.avatarUrl)} alt="" />
                <AvatarFallback>
                  {initialsFor(user.name || user.handle || "Traveller")}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 break-words">
                <h2 className="font-display text-2xl">
                  {user.name || "Traveller"}
                </h2>
                {user.handle && (
                  <p className="text-sm text-muted-foreground">
                    @{user.handle}
                  </p>
                )}
              </div>
            </div>
            {user.bio && (
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                {user.bio}
              </p>
            )}
            {style && (
              <StylePreview style={style} selected={style.publicFields ?? []} />
            )}
            {user.handle ? (
              <Link
                className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline"
                to={"/travelers/" + encodeURIComponent(user.handle)}
              >
                View public page
                <ExternalLink aria-hidden className="size-4" />
              </Link>
            ) : (
              <p className="text-sm text-muted-foreground">
                Add a handle to create your public page.
              </p>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
};

export default function ProfileRoute() {
  const { hash } = useLocation();
  const { user } = useAuth();
  if (hash === "#account" || hash === "#activity")
    return <Navigate replace to="/settings" />;
  return <Profile key={user?._id} />;
}
