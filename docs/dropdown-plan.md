# Plan: one dropdown design everywhere

Written 12 December 2026. The reference is a notification-style menu: a pill button with an
icon, a label and a chevron, opening a dark panel of rows with an icon, a label and a check on
the chosen row.

## The design

**Trigger (a pill)**

```
 ┌──────────────────────────────┐
 │  ⌂  Premier League        ⌄  │   fully rounded, raised fill, no border
 └──────────────────────────────┘
```

- `rounded-full`, `bg-raised`, hover `bg-hover`, open `bg-hover`. No border.
- A leading icon: the chosen option's icon, so the button shows the current choice the way
  the reference's bell does. With no icon the label starts at the left edge.
- Label `text-body font-semibold text-ink`, then a chevron that turns when the menu is open.
- Height: 44px on touch screens, 36px from `sm` up.

**Menu (a panel)**

```
 ┌──────────────────────────────┐
 │▓ ⌂  All                     ▓│  ← hovered or keyboard row: full-width fill
 │  ⌂  Personalized             │
 │  ⌂  None                  ✓  │  ← chosen row: check on the right
 │  ⌂  Unsubscribe              │
 └──────────────────────────────┘
```

- `rounded-xl`, `bg-raised`, a thin `border-line`, a deep shadow, 8px of padding above and
  below and none at the sides, so the hover fill runs edge to edge.
- Rows: 20px icon, 16px gap, label `text-body`, optional description under it in `text-meta
  text-ink-4`, check on the right for the chosen row. 44px tall on touch screens.
- Hover and keyboard focus: `bg-hover`. Disabled rows: dimmed, skipped by the keyboard (as now).
- Keyboard, portal, flipping above the trigger when there is no room: unchanged.

## Where it applies

| Dropdown | File | Icons |
|---|---|---|
| League filter | `IndexView.tsx` | The league's country flag; "Top 5 leagues" a trophy |
| Club filter | `IndexView.tsx` | The club crest; "All clubs" a shield |
| Chart picker (title) | `ScatterPlot.tsx` | One glyph per chart. The trigger stays a heading, with the pill's hover |
| VS competition | `VsView.tsx` | Layers (all), trophy (league), star (Champions League) |
| VS player picker | `VsView.tsx` | The pill trigger and the same panel and rows; the search box stays at the top |

"Full stats" on the profile is a fold-out section, not a dropdown, so it stays as it is.

## Phases

1. **The shared menu.** Restyle `SelectMenu.tsx` (trigger and panel) and add an optional
   `icon` to `SelectOption`. Every select dropdown changes at once; call sites without icons
   still work.
2. **Icons at every call site.** League flags and club crests in the leaderboard filters, chart
   glyphs, competition glyphs on VS.
3. **The VS player picker.** Same pill and panel, with the player's crest as each row's icon.
4. **Styleguide and checks.** A Dropdowns section on `/styleguide`, a browser check at phone and
   desktop widths with the keyboard, and the design added to `design-system.md`.
