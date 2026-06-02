# Protect My Brain 🧠

A Safari extension that strips the **recommendation machinery** from the sites
that use it to decide what you look at. You can still reach anything you choose
— search, subscriptions/follows, a link someone sends you, a profile or
subreddit you go to on purpose — there's just nothing trying to pull you down a
hole. It runs quietly in the background; there is intentionally **no toolbar
button**.

The principle, everywhere: **keep the "pull" (what you ask for), remove the
"push" (what an algorithm serves you).**

## What it does, per site

**YouTube**
- Home feed → blank.
- Watch-page "Up next" / related sidebar → hidden (playlists still work).
- In-player suggestions → end-screen grid, overlay cards, pause-overlay → removed.
- Autoplay-next → turned off (it's a recommendation in disguise).
- Shorts → every shelf, the nav entries, and the channel Shorts tab → hidden;
  a `/shorts/<id>` link you open is redirected to the normal player.

**X / Twitter**
- Forces the chronological **Following** timeline over algorithmic "For you".
- Trends / "What's happening" → hidden.
- "Who to follow" → hidden.
- Explore nav entry → hidden (search stays — that's a control you drive).

**Reddit**
- Home recommendation feed → blank (go to a subreddit and it works normally).
- Suggested/trending communities and "because you've shown interest" carousels → hidden.

**Instagram**
- Home feed → hidden.
- Explore and the stories tray → hidden.
- Reels → shortcut hidden, and `/reels/` (the tab) or any `/reel/<code>/` link
  is redirected to the IG home so the swipe feed never loads.
- **DMs and direct profile visits are left fully intact.**

**Facebook**
- News feed → hidden (posts are matched by their `aria-posinset` feed marker).
- Watch and the stories tray → hidden.
- Reels → shortcut hidden, and any `/reel/` URL is redirected to the Facebook
  home so the swipe feed never loads.
- Messages, notifications, groups, and your profile are left intact.

**TikTok**
- The home page *is* the algorithmic **For You** feed, so — like forcing X's
  "Following" tab — `/` and `/foryou` are redirected to the **Following** feed
  (the videos from accounts you chose); the For You nav entry is hidden and the
  feed is blanked for the instant before the redirect.
- Explore and LIVE → nav entries hidden, and `/explore` / `/live` redirected to
  Following too.
- "Suggested accounts" / Discover rail → hidden.
- The **Following** and **Friends** feeds, profiles, individual videos, a
  creator's own live, search, and DMs are all left intact.

Search and your subscriptions/follows are left intact on every site — those are
things *you* asked for.

> **Selector durability:** YouTube and Reddit expose stable, semantic markup,
> so those rules are sturdy. X/Twitter, Instagram, Facebook, and TikTok ship
> obfuscated class names, so the rules anchor on the few stable hooks they leave
> (`data-testid`, `aria-label`, `href`, and on TikTok the `data-e2e` attributes
> it uses for its own testing). When one of those sites reshuffles its DOM, the
> corresponding rule in `content.css` may need a touch-up.

## How the toggles work

Every removable thing has a setting (default: **on / protected**). Settings live
in `browser.storage.local` under a single `settings` object; `content.js` reads
them at `document_start`, stamps opt-out tokens onto `<html data-pmb-off="...">`,
and `content.css` deactivates any rule whose token is present. Because the
default is "protected," there's no flicker — turning something *off* only ever
reveals it slightly late, never flashes content you wanted gone. Changes apply
live, no reload.

With **no settings UI present, everything is simply on** — which is the intended
baseline.

## Project layout

- `extension/` — the actual web extension (edit these to change behavior):
  - `manifest.json` — sites, permissions; intentionally declares no toolbar action
  - `content.css` — all the hiding rules, gated per-feature and labeled by site
  - `content.js` — settings loading, page-context tagging, and the JS-only
    behaviors (Shorts redirect, autoplay-off, force-Following, and the TikTok
    For-You/Explore/LIVE → Following redirect)
- `universal/Protect My Brain/` — the Xcode project that wraps the extension for
  Safari on **macOS and iOS** (Apple requires extensions to ship inside an app).
  Its `Shared (Extension)/Resources/` files are symlinks back to `extension/`, so
  editing `extension/` is all you ever need to do.

## How to turn it on

1. Open the project in Xcode, pick the **macOS** (or **iOS**) scheme, and press
   **Run** (▶). On first build, set the **Signing team** to your own Apple ID
   under each target's *Signing & Capabilities* tab.
   ```
   open "universal/Protect My Brain/Protect My Brain.xcodeproj"
   ```
2. Safari → **Settings → Extensions**, tick **Protect My Brain**, and grant it
   access to the listed sites (choose **Always Allow on Every Website** if you'd
   rather not be asked per-site).
3. Because this is a local unsigned build, first enable Safari's **Develop menu**
   (Settings → Advanced → "Show features for web developers"), then
   **Develop → Allow Unsigned Extensions**. (You may need to re-allow after a
   Safari restart — a dev-build limitation, not a bug.)
4. Open any of the supported sites. Done.

## Tweaking

If a rule hides too much (or too little), edit `extension/content.css` — each
block is commented and gated by a `data-pmb-off~="<feature>"` token. The Xcode
project's resources are symlinks to `extension/`, so just rebuild from Xcode to
pick up your changes (no copy step). On iOS, Safari only refreshes a content
script when the app's **build number changes** — bump it if an edit doesn't seem
to take.
