"use client";

// Add, replace or remove a profile picture: your own (My account) or, for an
// admin at aal2, someone else's. The photo is decoded upright and scaled down,
// cropped in AvatarCropDialog, re-encoded to 512 × 512 (which drops EXIF and
// GPS), uploaded to a signed path, then saved through the setter actions.
import { useRouter } from "next/navigation";
import { type ChangeEvent, useEffect, useId, useRef, useState } from "react";
import {
  beginAdminAvatarUpload,
  beginOwnAvatarUpload,
  removeAdminAvatar,
  removeOwnAvatar,
  saveAdminAvatar,
  saveOwnAvatar,
} from "@/lib/portal/avatars/actions";
import { AVATAR_COPY } from "@/lib/portal/avatars/copy";
import { type CropBox, initialCrop } from "@/lib/portal/avatars/crop";
import { INPUT_TYPES, MAX_INPUT_BYTES, decodeForCrop, encodeAvatar } from "@/lib/portal/avatars/encode";
import { AVATAR_BUCKET } from "@/lib/portal/avatars/paths";
import { createPortalBrowserClient } from "@/lib/portal/supabase/browser";
import { Alert, Button, buttonClass } from "../ui";
import { InitialsCircle } from "../Avatar";
import { AvatarCropDialog } from "./AvatarCropDialog";
import { previewPhoto } from "./preview-photo";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";
import { useViewAs } from "../view-as/ViewAsContext";

export type AvatarTarget =
  | { mode: "own" }
  /** `consent`: show the "only with their OK" line. Off when an admin edits their own picture, which shows the My account policy line instead. Defaults to true. */
  | { mode: "admin"; profileId: string; name: string; consent?: boolean };
export type AvatarEditorProps = AvatarTarget & {
  /** Your name, for the initials shown when there's no picture (own mode; admin mode uses the target's name). */
  name?: string;
  /** A signed link to the current picture, or null. */
  current: string | null;
  /**
   * A picture is stored (avatar_path is set), whether or not its link signed
   * or loads. Drives Remove, so a broken picture can still be cleared.
   * Defaults to `current !== null`.
   */
  hasPicture?: boolean;
  /** Dev preview only: never calls an action. */
  preview?: boolean;
  /** Dev preview only: open the crop step on a placeholder image. */
  previewCrop?: boolean;
};

const POLICY = "A profile picture is a clear photo of you. No children, no group shots, no logos. Admins can remove a picture that doesn’t fit.";
const FORMATS = "JPEG, PNG or WebP, up to 10 MB.";

function Placeholder() {
  return (
    <svg viewBox="0 0 96 96" aria-hidden="true" className="h-full w-full">
      <rect width="96" height="96" fill="#F5F5F0" />
      <circle cx="48" cy="38" r="16" fill="#7C7D8F" />
      <path d="M18 88c4-18 16-26 30-26s26 8 30 26z" fill="#7C7D8F" />
    </svg>
  );
}

export function AvatarEditor(props: AvatarEditorProps) {
  const { current, preview = false, previewCrop = false } = props;
  const hasPicture = props.hasPicture ?? current !== null;
  const admin = props.mode === "admin" ? props : null;
  const router = useRouter();
  const { readOnly, firstName } = useViewAs();
  const input = useRef<HTMLInputElement>(null);
  const pickButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  // The confirm step swaps the buttons out, so focus moves once they're back.
  const refocus = useRef<"pick" | "remove" | null>(null);
  const [shown, setShown] = useState<string | null>(current);
  const [stored, setStored] = useState(hasPicture);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [box, setBox] = useState<CropBox>({ x: 0, y: 0, size: 1 });
  const [error, setError] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const blobUrl = useRef<string | null>(null);

  // A fresh signed link from the server (after router.refresh) replaces what's shown.
  const [last, setLast] = useState({ current, hasPicture });
  if (current !== last.current || hasPicture !== last.hasPicture) {
    setLast({ current, hasPicture });
    setShown(current);
    setStored(hasPicture);
  }
  // The local preview from a save is done with once the signed link replaces it.
  useEffect(() => {
    if (!blobUrl.current || blobUrl.current === current) return;
    URL.revokeObjectURL(blobUrl.current);
    blobUrl.current = null;
  }, [current]);
  useEffect(() => {
    if (!refocus.current) return;
    (refocus.current === "remove" ? removeButton : pickButton).current?.focus();
    refocus.current = null;
  });
  useEffect(() => {
    if (!preview || !previewCrop) return;
    void previewPhoto().then((placeholder) => {
      if (!placeholder) return;
      setBox(initialCrop(placeholder.width, placeholder.height));
      setBitmap(placeholder);
    });
  }, [preview, previewCrop]);
  useEffect(
    () => () => {
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    },
    [],
  );

  const initialsName = admin ? admin.name : props.name;
  const imgAlt = admin ? `${admin.name}’s profile picture` : "Your profile picture";
  const forName = admin ? <span className="sr-only"> for {admin.name}</span> : null;
  // A picture is stored but its link didn't sign or won't load: say so, so it isn't mistaken for no picture.
  const broken = stored && !shown;
  const noteId = `${useId()}-picture-note`;

  function showBlob(blob: Blob | null) {
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    blobUrl.current = blob ? URL.createObjectURL(blob) : null;
    setShown(blobUrl.current);
  }

  function closeCrop() {
    bitmap?.close();
    setBitmap(null);
    setDialogError(null);
    pickButton.current?.focus();
  }

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (!file) return;
    setError(null);
    setDialogError(null);
    setMessage("");
    if (file.size > MAX_INPUT_BYTES) return setError(AVATAR_COPY.tooBig);
    if (!(INPUT_TYPES as readonly string[]).includes(file.type)) return setError(AVATAR_COPY.unsupported);
    const decoded = await decodeForCrop(file);
    if (!decoded) return setError(AVATAR_COPY.unsupported);
    setBox(initialCrop(decoded.width, decoded.height));
    setBitmap(decoded);
  }

  async function upload(blob: Blob, ext: "webp" | "jpg"): Promise<string | null> {
    const begun = admin ? await beginAdminAvatarUpload(admin.profileId, ext) : await beginOwnAvatarUpload(ext);
    if (!begun.ok) return begun.error;
    const sent = await createPortalBrowserClient()
      .storage.from(AVATAR_BUCKET)
      .uploadToSignedUrl(begun.path, begun.token, blob, { contentType: blob.type });
    if (sent.error) return AVATAR_COPY.uploadFailed;
    const saved = admin ? await saveAdminAvatar(admin.profileId, begun.path) : await saveOwnAvatar(begun.path);
    return saved.ok ? null : saved.error;
  }

  async function save() {
    if (!bitmap || busy || readOnly) return;
    setBusy(true);
    setDialogError(null);
    try {
      const { blob, ext } = await encodeAvatar(bitmap, box);
      const failed = preview ? null : await upload(blob, ext);
      if (failed) return setDialogError(failed);
      showBlob(blob);
      setStored(true);
      setMessage(AVATAR_COPY.saved);
      closeCrop();
      if (!preview) router.refresh();
    } catch {
      setDialogError(AVATAR_COPY.notSaved);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy || readOnly) return;
    setBusy(true);
    setError(null);
    try {
      const out = preview ? { ok: true as const } : admin ? await removeAdminAvatar(admin.profileId) : await removeOwnAvatar();
      if (!out.ok) return setError(out.error);
      showBlob(null);
      setStored(false);
      setConfirming(false);
      setMessage(AVATAR_COPY.removed);
      refocus.current = "pick";
      if (!preview) router.refresh();
    } catch {
      setError(AVATAR_COPY.notRemoved);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-8">
      <div className="h-24 w-24 shrink-0 overflow-hidden rounded-full ring-2 ring-gold/60 sm:w-24">
        {shown ? (
          // A signed or local link, so next/image's loader doesn't apply.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt={imgAlt} width={96} height={96} className="h-full w-full object-cover" onError={() => setShown(null)} />
        ) : initialsName !== undefined ? (
          <InitialsCircle name={initialsName} className="h-full w-full text-3xl" />
        ) : (
          <Placeholder />
        )}
      </div>
      <div className="min-w-0 flex-1">
        {/*
          Always rendered and never display:none, so it is in the accessibility tree before a
          picture fails after load and the text change is announced. Its spacing sits on itself,
          so an empty note takes no room.
        */}
        <p id={noteId} role="status" className="mb-3 max-w-[56ch] text-sm text-subtext empty:mb-0">
          {broken ? (admin ? AVATAR_COPY.brokenAdmin : AVATAR_COPY.brokenOwn) : null}
        </p>
        {admin && admin.consent !== false ? <p className="mb-1 max-w-[56ch] text-sm text-subtext">{AVATAR_COPY.consent(admin.name)}</p> : null}
        <p className="mb-3 max-w-[56ch] text-sm text-subtext">
          {admin && admin.consent !== false ? FORMATS : `${POLICY} ${FORMATS}`}
        </p>
        {error ? (
          <div className="mb-3">
            <Alert>{error}</Alert>
          </div>
        ) : null}
        <input
          ref={input}
          type="file"
          accept={INPUT_TYPES.join(",")}
          aria-label="Choose a photo"
          tabIndex={-1}
          className="sr-only"
          onChange={(e) => void onPick(e)}
        />
        <ReadOnlyNote firstName={firstName} className="mb-3" />
        {confirming ? (
          <div className="mb-3 space-y-3 rounded border border-burgundy/30 bg-burgundy/5 p-3">
            <p className="text-sm font-semibold text-navy">{admin ? `Remove ${admin.name}’s picture?` : "Remove your picture?"}</p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => void remove()} disabled={busy || readOnly}>
                Yes, remove
              </Button>
              <Button
                variant="secondary"
                autoFocus
                onClick={() => {
                  refocus.current = "remove";
                  setConfirming(false);
                }}
              >
                Keep it
              </Button>
            </div>
          </div>
        ) : (
          <div className="mb-3 flex flex-wrap gap-3">
            <button
              ref={pickButton}
              type="button"
              className={buttonClass(stored || shown ? "secondary" : "primary")}
              disabled={busy || readOnly}
              onClick={() => input.current?.click()}
            >
              {stored || shown ? "Replace picture" : "Add a picture"}
              {forName}
            </button>
            {stored || shown ? (
              <button ref={removeButton} type="button" className={buttonClass("secondary")} disabled={busy || readOnly} onClick={() => setConfirming(true)}>
                Remove picture{forName}
              </button>
            ) : null}
          </div>
        )}
        <p role="status" className="text-sm font-semibold text-navy">
          {message}
        </p>
      </div>
      <AvatarCropDialog
        bitmap={bitmap}
        box={box}
        onBox={setBox}
        title={admin ? `Crop ${admin.name}’s picture` : "Crop your picture"}
        error={dialogError}
        busy={busy}
        onSave={() => void save()}
        onClose={closeCrop}
      />
    </div>
  );
}
