/* =========================================================================
   Protect My Brain — the small amount of logic CSS can't do, plus the
   settings plumbing.

   Design:
   - Almost all hiding is done in content.css. Each rule is GATED on the
     <html> element: it stays active *unless* its feature has been opted out.
     So protection is ON by default and survives the async settings read
     with no flicker — turning a feature off can only ever *reveal* content
     slightly late, never flash content you wanted hidden.
   - This file reads the saved settings, writes the opt-out tokens onto
     <html data-pmb-off="...">, tags the current page context onto
     <html data-pmb-ctx="...">, and runs the few behaviors CSS can't express
     (Shorts redirect, autoplay-off, force the X "Following" timeline).
   - It re-applies on every in-app (SPA) navigation and live-updates when you
     change a setting, so nothing needs a reload.

   Robustness note: YouTube and Reddit expose stable, semantic markup, so
   those rules are sturdy. X/Twitter, Instagram, and Facebook ship obfuscated
   class names, so we lean on the few stable hooks they leave behind
   (data-testid, aria-label, href). Expect to touch those selectors when the
   sites reshuffle their DOM.
   ========================================================================= */
(function () {
  "use strict";

  var api =
    typeof browser !== "undefined" && browser.storage
      ? browser
      : typeof chrome !== "undefined" && chrome.storage
      ? chrome
      : null;

  var root = document.documentElement;
  var host = location.hostname;

  // Build stamp. Written onto <html data-pmb-version="..."> so we can confirm,
  // from Safari's Web Inspector, exactly which build is actually running on a
  // page — the reliable way to tell "new code is live" from "Safari cached the
  // old extension". Bump this whenever content.js/content.css change.
  root.setAttribute("data-pmb-version", "1.8");

  function hostIs(suffix) {
    return host === suffix || host.endsWith("." + suffix);
  }
  var onYouTube = hostIs("youtube.com");
  var onX = hostIs("twitter.com") || hostIs("x.com");
  var onReddit = hostIs("reddit.com");
  var onInstagram = hostIs("instagram.com");
  var onFacebook = hostIs("facebook.com");
  var onTikTok = hostIs("tiktok.com");

  /* -----------------------------------------------------------------------
     Settings. true = "protect" (remove the thing). Defaults are all-on so the
     extension is fully protective out of the box and even with no settings UI.
     Keys map 1:1 to the tokens used in content.css (the CSS_FEATURES list),
     except the JS-only behaviors noted below.
     ----------------------------------------------------------------------- */
  var DEFAULTS = {
    // YouTube
    ytHome: true,        // CSS: blank the home feed
    ytRelated: true,     // CSS: hide watch-page "Up next" / related
    ytEndcards: true,    // CSS: hide in-player end-screen & overlay suggestions
    ytShorts: true,      // CSS: hide Shorts everywhere  +  JS: redirect /shorts/<id>
    ytAutoplay: true,    // JS only: turn off "Autoplay next"
    // X / Twitter
    twFollowing: true,   // JS: force the "Following" timeline  +  CSS: collapse the whole home tab bar
    twRecent: true,      // JS only: force the Following feed's chronological "Recent" sort over X's "Popular"
    twTrends: true,      // CSS: hide "What's happening" / Trends
    twWhoToFollow: true, // CSS: hide "Who to follow"
    twExplore: true,     // CSS: hide the Explore nav entry
    // Reddit
    rdHome: true,        // CSS: blank the home recommendation feed (subreddits stay)
    rdSuggested: true,   // CSS: hide suggested/trending communities & carousels
    // Instagram  (DMs and direct profile visits are never touched)
    igFeed: true,        // CSS: hide the home feed
    igExplore: true,     // CSS: hide Explore (nav + page)
    igReels: true,       // CSS: hide Reels (nav + shelves)
    igStories: true,     // CSS: hide the stories tray
    // Facebook
    fbFeed: true,        // CSS: hide the news feed
    fbReels: true,       // CSS: hide Reels
    fbWatch: true,       // CSS: hide Watch
    fbStories: true,     // CSS: hide the stories tray
    // TikTok  (the Following & Friends feeds, profiles, videos, search and DMs
    // are all left intact — those are content you chose)
    tkForYou: true,      // CSS: hide For You nav + blank the home feed  +  JS: redirect "/" & /foryou to /following
    tkExplore: true,     // CSS: hide Explore nav  +  JS: redirect /explore to /following
    tkLive: true,        // CSS: hide LIVE nav  +  JS: redirect /live to /following
    tkSuggested: true    // CSS: hide "Suggested accounts" / Discover sidebar
  };

  // Which keys are expressed purely through CSS (i.e. produce an opt-out
  // token). The rest (ytAutoplay, twFollowing, and the ytShorts *redirect*)
  // are behaviors handled in JS below.
  var CSS_FEATURES = [
    "ytHome", "ytRelated", "ytEndcards", "ytShorts",
    "twFollowing", "twTrends", "twWhoToFollow", "twExplore",
    "rdHome", "rdSuggested",
    "igFeed", "igExplore", "igReels", "igStories",
    "fbFeed", "fbReels", "fbWatch", "fbStories",
    "tkForYou", "tkExplore", "tkLive", "tkSuggested"
  ];

  var settings = Object.assign({}, DEFAULTS);

  // Mirror opted-out CSS features onto <html data-pmb-off="...">. A feature
  // whose value is false (protection turned OFF) is added to the token list,
  // which deactivates its rule in content.css via :not([data-pmb-off~="..."]).
  function applyOptOuts() {
    var off = CSS_FEATURES.filter(function (k) {
      return settings[k] === false;
    });
    root.setAttribute("data-pmb-off", off.join(" "));
  }

  /* -----------------------------------------------------------------------
     Page-context tag. Some feeds (Reddit home, Instagram home, Facebook home)
     don't self-identify their route in the markup, so we stamp the route onto
     <html data-pmb-ctx="..."> and let CSS scope feed-hiding to "home" only —
     that's what keeps subreddits / profiles / direct links fully usable.
     ----------------------------------------------------------------------- */
  function applyContext() {
    var path = location.pathname;
    var ctx = [];
    if (onYouTube) {
      // Desktop scopes the home-feed rule via page-subtype="home"; mobile web
      // (m.youtube.com) lacks that hook, so tag the home route here instead.
      // Likewise the mobile watch page has no page-subtype, so tag /watch and
      // let CSS hide the related list there (desktop uses #related instead).
      if (path === "/") ctx.push("home");
      else if (path === "/watch") ctx.push("watch");
    } else if (onX) {
      // Tag the home timeline so CSS can remove the "For you" tab (the first
      // tab) without also hitting the Posts/Replies/Media tablists on profiles
      // or the Top/Latest tabs in search — they share the ScrollSnap-List markup.
      if (path === "/" || path === "/home") ctx.push("xhome");
    } else if (onReddit) {
      if (path === "/" || /^\/(best|hot|top|new|rising)\/?$/.test(path)) {
        ctx.push("home");
      }
    } else if (onInstagram) {
      if (path === "/") ctx.push("home");
    } else if (onFacebook) {
      if (path === "/" || path === "/home.php") ctx.push("home");
    } else if (onTikTok) {
      // The For You feed lives at "/" and /foryou. (We also redirect those in
      // JS; this tag just blanks the feed for the instant before the redirect.)
      if (path === "/" || /^\/foryou\/?$/.test(path)) ctx.push("home");
    }
    // Only write when it actually changes — applyContext is now also called on
    // every poll tick (see the navigation poller at the bottom) to re-assert the
    // route, and we don't want to churn the attribute 2x/second for nothing.
    var next = ctx.join(" ");
    if (root.getAttribute("data-pmb-ctx") !== next) {
      root.setAttribute("data-pmb-ctx", next);
    }
  }

  /* ----------------------- YouTube behaviors ----------------------------- */
  var SHORTS_RE = /^\/shorts\/([\w-]+)/;
  var SHORTS_FEED_RE = /^\/shorts\/?$/; // the bare Shorts feed (mobile nav tab)

  function redirectShorts() {
    if (!settings.ytShorts) return false;
    var m = location.pathname.match(SHORTS_RE);
    if (m) {
      // A specific short → the normal player. Preserve a timestamp param if
      // present; drop everything else.
      var t = new URLSearchParams(location.search).get("t");
      var dest =
        "https://www.youtube.com/watch?v=" + m[1] + (t ? "&t=" + t : "");
      location.replace(dest);
      return true;
    }
    if (SHORTS_FEED_RE.test(location.pathname)) {
      // The Shorts feed itself (reached via the mobile bottom-nav tab, whose
      // CSS hide we can't always rely on) → bounce to the blanked home page.
      location.replace("https://www.youtube.com/");
      return true;
    }
    return false;
  }

  function disableAutoplay() {
    if (!settings.ytAutoplay) return;
    var toggle = document.querySelector(".ytp-autonav-toggle-button");
    if (toggle && toggle.getAttribute("aria-checked") === "true") {
      toggle.click();
    }
  }

  /* ----------------------- X / Twitter behavior -------------------------- */
  // On the home timeline, X defaults you to the algorithmic "For you" tab.
  // Two halves, each handled by the tool that does it best:
  //   1. SELECTION (here, in JS): click "Following" if it isn't already the
  //      selected tab, so you land on the chronological timeline. X re-asserts
  //      "For you" by flipping aria-selected during hydration, so watchX()
  //      below re-runs this whenever that attribute changes.
  //   2. HIDING THE BAR (in content.css, NOT here): the whole For-you/Following
  //      tab bar is collapsed there (height:0/opacity:0, scoped to the home route
  //      via data-pmb-ctx="xhome"). We collapse rather than display:none it so
  //      this tab stays in the DOM and clickable — it's the menu trigger that
  //      forceRecentSort() needs. (A JS inline style lost X's re-render race;
  //      CSS reapplies to recreated nodes automatically.)
  //
  // Tab lookup is document-wide [role="tab"]; the home-path gate below keeps us
  // off the profile/search tablists. (We do NOT require primaryColumn — mobile
  // web x.com puts the timeline tabs in a <nav>, not that column.)
  function enforceFollowing() {
    if (!settings.twFollowing) return;
    if (location.pathname !== "/" && location.pathname !== "/home") return;
    var following = null;
    var followingSelected = false;
    document.querySelectorAll('[role="tab"]').forEach(function (t) {
      if ((t.textContent || "").trim() === "Following") {
        following = t;
        if (t.getAttribute("aria-selected") === "true") followingSelected = true;
      }
    });
    if (following && !followingSelected) following.click();
  }

  // Keep it enforced. X re-renders the timeline header on scroll, focus, and
  // background refreshes, and can re-add the "For you" tab or re-select it.
  // A debounced observer on the primary column re-applies enforceFollowing
  // whenever that subtree mutates. Set up once per page load.
  var xObserver = null;
  function watchX() {
    if (!onX || xObserver) return;
    var scheduled = false;
    function tick() {
      scheduled = false;
      enforceFollowing();
    }
    xObserver = new MutationObserver(function () {
      if (scheduled) return;
      scheduled = true;
      // Defer to the next frame so we don't fight React mid-render or spin on
      // the mutations our own click / style write produce.
      requestAnimationFrame(tick);
    });
    // (see forceRecentSort below for the second half of the X behavior)
    // documentElement (not body) — at document_start <body> may not exist yet.
    // We must watch attributes too, filtered to aria-selected: X resets you to
    // the "For you" timeline by flipping that attribute (NOT by adding/removing
    // nodes), so a childList-only observer misses the reset and we silently
    // lose the race after the initial retry window ends. Filtering to the one
    // attribute keeps this cheap; the rAF debounce + the !followingSelected
    // guard in enforceFollowing prevent any feedback loop from our own click.
    xObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-selected"]
    });
  }

  // Force the Following feed's chronological "Recent" sort over X's default
  // "Popular" — which sneaks algorithmic ranking back into the Following tab.
  // The sort is a menu opened by clicking the already-selected Following tab
  // (it carries aria-haspopup="menu"); the menu's two items are "Popular" and
  // "Recent". We select "Recent" UNCONDITIONALLY: activating a menuitem always
  // closes the menu, and re-selecting the sort you're already on is a harmless
  // no-op (the value doesn't change, so the feed doesn't reload). An earlier
  // version tried to detect "already Recent" and dismiss the menu with a
  // synthetic Escape key event — but those are isTrusted:false and X ignores
  // them, so the menu got stuck open on every load. Clicking the item is the
  // reliable close (untrusted clicks DO work on X).
  //
  // Runs once per full page load (recentChecked guard), not on every nav/observer
  // tick, since it briefly opens the menu. Driven by a short interval because the
  // tab and then the menu render asynchronously.
  var recentChecked = false;
  var recentTimer = null;
  function forceRecentSort() {
    if (!settings.twRecent || recentChecked) return;
    if (location.pathname !== "/" && location.pathname !== "/home") return;
    if (recentTimer) clearInterval(recentTimer);
    var attempts = 0;
    recentTimer = setInterval(function () {
      if (++attempts > 25) {
        clearInterval(recentTimer);
        recentTimer = null;
        return;
      }
      var tab = null;
      document.querySelectorAll('[role="tab"]').forEach(function (t) {
        if ((t.textContent || "").trim() === "Following") tab = t;
      });
      if (!tab) return; // tabs not rendered yet
      if (tab.getAttribute("aria-selected") !== "true") {
        tab.click(); // make Following active first, so it becomes the trigger
        return;
      }
      var recent = null;
      document.querySelectorAll('[role="menuitem"]').forEach(function (m) {
        if ((m.textContent || "").trim() === "Recent") recent = m;
      });
      if (!recent) {
        // Menu isn't open yet — open it (only the selected tab has the popup).
        if (tab.getAttribute("aria-expanded") !== "true") tab.click();
        return; // let the menu render; re-check next tick
      }
      recent.click(); // select Recent: sets the sort AND closes the menu
      recentChecked = true;
      clearInterval(recentTimer);
      recentTimer = null;
    }, 150);
  }

  /* ----------------------- Facebook behavior ----------------------------- */
  // The Reels swipe feed lives at /reel/ (the tab) and /reel/<id> (a specific
  // reel that still opens the swipe UI). There's no clean single-video view to
  // fall back to, so — like Shorts — we bounce any /reel/ navigation to the
  // (already-blanked) home page rather than let the swipe feed load. Tied to
  // the same fbReels setting that hides the Reels shortcut.
  var FB_REEL_RE = /^\/reel(\/|$)/;

  function redirectReels() {
    if (!settings.fbReels) return false;
    if (FB_REEL_RE.test(location.pathname)) {
      location.replace("https://www.facebook.com/");
      return true;
    }
    return false;
  }

  /* ----------------------- Instagram behavior ---------------------------- */
  // Same hole as Facebook: hiding the Reels shortcut doesn't stop /reels/ (the
  // tab) or /reel/<code>/ (a specific reel) from loading the swipe feed. Bounce
  // both to the IG home. Tied to the igReels setting.
  var IG_REEL_RE = /^\/reels?(\/|$)/;

  function redirectIgReels() {
    if (!settings.igReels) return false;
    if (IG_REEL_RE.test(location.pathname)) {
      location.replace("https://www.instagram.com/");
      return true;
    }
    return false;
  }

  /* ----------------------- TikTok behavior ------------------------------- */
  // TikTok's whole product is the algorithmic "For You" feed: the home page IS
  // that feed, and Explore / LIVE are more of the same discovery push. There's
  // no neutral home to fall back to (unlike YouTube), but TikTok does have a
  // chronological-ish "Following" feed of accounts you chose — the exact analog
  // of the X "Following" timeline. So rather than blanking, we bounce each
  // pushy route to /following, the way we force the Following tab on X.
  //
  // We only ever touch these discovery routes. Profiles (/@user), specific
  // videos (/@user/video/<id>), a creator's own live (/@user/live), the
  // Following & Friends feeds, search and messages are all left alone — those
  // are content you asked for.
  var TK_FORYOU_RE = /^\/(foryou\/?)?$/; // "/" or "/foryou"
  var TK_EXPLORE_RE = /^\/explore(\/|$)/;
  var TK_LIVE_RE = /^\/live(\/|$)/; // the LIVE discovery tab, not /@user/live

  function redirectTikTok() {
    var p = location.pathname;
    var hit =
      (settings.tkForYou && TK_FORYOU_RE.test(p)) ||
      (settings.tkExplore && TK_EXPLORE_RE.test(p)) ||
      (settings.tkLive && TK_LIVE_RE.test(p));
    if (hit) {
      location.replace("https://www.tiktok.com/following");
      return true;
    }
    return false;
  }

  /* --------------------- per-navigation work ----------------------------- */
  function runBehaviors() {
    if (onYouTube) {
      if (redirectShorts()) return; // leaving this page anyway
      retry(disableAutoplay, 5, 800);
    } else if (onX) {
      watchX();
      retry(enforceFollowing, 6, 600);
      forceRecentSort();
    } else if (onFacebook) {
      if (redirectReels()) return; // leaving this page anyway
    } else if (onInstagram) {
      if (redirectIgReels()) return; // leaving this page anyway
    } else if (onTikTok) {
      if (redirectTikTok()) return; // leaving this page anyway
    }
  }

  // Re-try a function a few times after navigation, since these SPAs render
  // their controls asynchronously.
  function retry(fn, times, gap) {
    var n = 0;
    fn();
    var timer = setInterval(function () {
      fn();
      if (++n >= times) clearInterval(timer);
    }, gap);
  }

  function onNavigate() {
    applyContext();
    runBehaviors();
  }

  /* --------------------------- bootstrap --------------------------------- */
  function start() {
    applyOptOuts();
    onNavigate();
  }

  if (api && api.storage && api.storage.local) {
    api.storage.local.get("settings", function (stored) {
      if (stored && stored.settings) {
        settings = Object.assign({}, DEFAULTS, stored.settings);
      }
      start();
    });
    // Live-update when settings change (e.g. from a settings UI), no reload.
    if (api.storage.onChanged) {
      api.storage.onChanged.addListener(function (changes, areaName) {
        if (areaName === "local" && changes.settings) {
          settings = Object.assign({}, DEFAULTS, changes.settings.newValue || {});
          applyOptOuts();
          runBehaviors();
        }
      });
    }
  } else {
    // No extension storage API available — run fully protective with defaults.
    start();
  }

  // SPA navigation: YouTube fires its own event; the others use the History
  // API. Patch pushState/replaceState to emit an event, and also listen to
  // popstate. (document_start guarantees we patch before the app navigates.)
  document.addEventListener("yt-navigate-finish", onNavigate, true);
  window.addEventListener("popstate", onNavigate, true);

  ["pushState", "replaceState"].forEach(function (name) {
    var orig = history[name];
    if (typeof orig === "function") {
      history[name] = function () {
        var ret = orig.apply(this, arguments);
        // Defer so the app's router updates location first.
        setTimeout(onNavigate, 0);
        return ret;
      };
    }
  });

  // Fallback navigation detector. Some apps perform in-app navigations that
  // fire NONE of the events hooked above — notably m.youtube.com, which moves
  // from home to a /watch page without a yt-navigate-finish, a popstate, or a
  // history.pushState we can see. That left the page-context tag stale (stuck
  // at "home" on a watch page), so the watch-scoped rules never activated.
  // Polling location.href catches every navigation regardless of mechanism;
  // it's cheap and only does work when the URL actually changes.
  var lastHref = location.href;
  setInterval(function () {
    // Re-assert the route tag every tick. On X especially, a transient internal
    // redirect during boot can run applyContext on a non-home path and wipe the
    // "xhome" tag; because the URL then sits still (no further nav event), it
    // stayed wiped and the home-only CSS (e.g. the collapsed tab bar) switched
    // back on. Re-deriving ctx from the current path here can't get stuck, and
    // it's cheap + idempotent (applyContext only writes on change).
    applyContext();
    if (location.href !== lastHref) {
      lastHref = location.href;
      onNavigate();
    }
  }, 500);
})();
