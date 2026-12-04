# Inline video and one-time comment editing Preview

Home and Profile videos that hand off to Shorts omit their inline progress bar,
transport controls and central play prompt. The existing prepared player,
playback position, autoplay, audio and gesture callbacks are retained. Inline-only
surfaces retain their controls; Shorts keeps its timeline and controls.

Authors can edit a comment or nested reply once through its existing options menu.
The dialog preserves sticker tokens as visual stickers, limits text to 500
characters, and disables saving unchanged text. Successful edits replace the
visible comment in place and show Edited; Delete stays available afterward.
The saved navigation trail also retains the edit count.

`20261204210030_enable_one_time_comment_edits` is live. Its public RPC runs with
the caller's RLS for the comment, parent and root. A private, narrowly scoped
writer checks ownership and locks the row before consuming the existing edit
count. No owner table UPDATE policy is added. Identical retries return the saved
state without consuming a second edit. Anonymous calls, other authors, root
posts, Room messages, unavailable threads and second changes are rejected.

Validation:

- Preview Debug build, instrumentation build and 337 unit tests passed.
- Three offline device UI tests cover edit eligibility, Edited/Delete state,
  other-author menus and changed-text confirmation.
- Read-only Samsung handoff probes verify no inline controls, retained Shorts
  controls, the same player, resumed position and zero descriptor refetches on
  Home and My Profile.
- The actual migration runs in disposable PostgreSQL (PGlite), covering the first
  edit, retries, second changes, authorization, timestamps, direct PATCH rejection
  and RLS-hidden roots. Fixtures explicitly reject a non-empty app database.
- A rolled-back production smoke check used unchanged text only: body, edit count
  and timestamps stayed intact. The public RPC is security invoker, authenticated
  only; security advisor findings did not increase.
- No public posts, reactions, messages or changed comments were sent for QA.

Play Store publication remains a separate step after the owner reviews Preview.
